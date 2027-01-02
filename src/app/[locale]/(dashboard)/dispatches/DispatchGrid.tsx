"use client";

import { useState } from "react";
import type { Depot, Dispatch } from "@/generated/prisma/client";
import type {
  DriverOption,
  RouteOption,
  VehicleOption,
} from "@/app/[locale]/(dashboard)/dispatches/options";
import { dispatchStatusColors } from "@/lib/status-colors";
import * as dispatchActions from "@/app/[locale]/(dashboard)/dispatches/actions";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { EditDispatchDialog } from "@/app/[locale]/(dashboard)/dispatches/EditDispatchDialog";
import { DispatchStatusButton } from "@/app/[locale]/(dashboard)/dispatches/DispatchStatusButton";
import { useLocale, useTranslations } from "next-intl";
import { DataGrid, type GridColumn, type DataGridPagination } from "@/components/data-grid";
import { DispatchDetailPanel } from "./DispatchDetailPanel";
import { LiveDispatchUpdates } from "@/components/live-dispatch-updates";
import { formatDateTimeRangeInTimezone } from "@/lib/depot-time";
import type { BusySlot } from "@/lib/dispatch-rules";

type DispatchRow = Dispatch & {
  vehicle?: { plate: string; depot?: { name: string; timezone: string } | null } | null;
  driver?: { fullName: string } | null;
  route?: { name: string } | null;
};

const DispatchGrid = ({
  dispatches,
  vehicleList,
  driverList,
  routeList,
  busySlots,
  depotList,
  pagination,
  canManage,
  canChangeStatus,
}: {
  dispatches: DispatchRow[];
  vehicleList: VehicleOption[];
  driverList: DriverOption[];
  routeList: RouteOption[];
  busySlots: BusySlot[];
  depotList: Depot[];
  pagination: DataGridPagination;
  canManage: boolean;
  canChangeStatus: boolean;
}) => {
  const t = useTranslations("Dispatches");
  const common = useTranslations("Common");
  const locale = useLocale();
  const [editingRow, setEditingRow] = useState<DispatchRow | null>(null);
  const [rowToDelete, setRowToDelete] = useState<DispatchRow | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleConfirmDelete = async () => {
    if (!rowToDelete) return;
    setIsDeleting(true);
    const result = await dispatchActions.deleteDispatch(rowToDelete.id, {
      error: null,
      success: false,
    });
    setIsDeleting(false);

    if (result.success) {
      toast.success(t("deleted"));
      setRowToDelete(null);
    }
  };

  const statusOptions = [
    { value: "PLANNED", label: t("planned") },
    { value: "IN_PROGRESS", label: t("inProgress") },
    { value: "COMPLETED", label: t("completed") },
    { value: "CANCELLED", label: t("cancelled") },
  ];

  // Planned start and end with a short zone name (e.g. "GMT+3") on the wall clock of the dispatch's
  // depot, not of the viewer's browser. Rows from the export endpoint carry dates as ISO strings.
  const formatDispatchDateTime = (row: DispatchRow) => {
    if (!row.date) return common("notAvailable");
    const date = new Date(row.date);
    const timezone = row.vehicle?.depot?.timezone;
    return timezone
      ? formatDateTimeRangeInTimezone(date, new Date(row.plannedEnd), timezone, locale)
      : date.toLocaleString();
  };

  // The tooltip shows the full time zone name (e.g. "Europe/Istanbul").
  const renderDispatchDateTime = (row: DispatchRow) => {
    const text = formatDispatchDateTime(row);
    const timezone = row.vehicle?.depot?.timezone;
    return timezone ? <span title={timezone}>{text}</span> : text;
  };

  // One actions column: managers get edit/delete, anyone allowed to change status gets the advance button.
  const actionColumns: GridColumn<DispatchRow>[] =
    canManage || canChangeStatus
      ? [
          {
            colId: "actions",
            header: common("actions"),
            // Fixed width, wider when the edit/delete icons sit next to the status button.
            width: canManage ? 210 : 130,
            render: (row) => (
              <div className="flex items-center justify-end gap-1 h-full">
                {canChangeStatus && (
                  <DispatchStatusButton
                    dispatchId={row.id}
                    status={row.status}
                    date={row.date}
                    timezone={row.vehicle?.depot?.timezone}
                    // Managers may start a dispatch before its planned day, like the server allows.
                    canStartEarly={canManage}
                  />
                )}
                {canManage && (
                  <>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`${common("edit")} ${row.vehicle?.plate ?? ""}`.trim()}
                      onClick={() => setEditingRow(row)}
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`${common("delete")} ${row.vehicle?.plate ?? ""}`.trim()}
                      onClick={() => setRowToDelete(row)}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" />
                    </Button>
                  </>
                )}
              </div>
            ),
          },
        ]
      : [];

  const columns: GridColumn<DispatchRow>[] = [
    {
      colId: "vehiclePlate",
      header: t("vehicle"),
      value: (row) => row.vehicle?.plate ?? common("notAvailable"),
      filter: "text",
      filterParams: {
        placeholder: t("vehicle"),
        applyLabel: common("apply"),
        clearLabel: common("clear"),
      },
    },
    {
      colId: "driverName",
      header: t("driver"),
      value: (row) => row.driver?.fullName ?? common("notAvailable"),
      filter: "text",
      filterParams: {
        placeholder: t("driver"),
        applyLabel: common("apply"),
        clearLabel: common("clear"),
      },
    },
    {
      colId: "routeName",
      header: t("route"),
      value: (row) => row.route?.name ?? common("notAvailable"),
      filter: "text",
      filterParams: {
        placeholder: t("route"),
        applyLabel: common("apply"),
        clearLabel: common("clear"),
      },
    },
    {
      // Same column id as on the routes page, so the filter uses the existing depotId parameter.
      colId: "depotId",
      header: t("depot"),
      value: (row) => row.vehicle?.depot?.name ?? common("notAvailable"),
      // Roles that cannot read depots get no depot options, so they get no depot filter either.
      ...(depotList.length > 0
        ? {
            filter: "multiselect" as const,
            filterParams: {
              options: depotList.map((d) => ({ value: d.id, label: d.name })),
              applyLabel: common("apply"),
              clearLabel: common("clear"),
            },
          }
        : {}),
    },
    {
      colId: "status",
      header: t("status"),
      value: (row) => row.status,
      exportValue: (row) => statusOptions.find((o) => o.value === row.status)?.label,
      filter: "multiselect",
      filterParams: {
        options: statusOptions,
        applyLabel: common("apply"),
        clearLabel: common("clear"),
      },
      render: (row) => (
        <span
          className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${dispatchStatusColors[row.status]}`}
        >
          {statusOptions.find((o) => o.value === row.status)?.label}
        </span>
      ),
    },
    {
      colId: "date",
      header: t("date"),
      value: (row) => row.date,
      // Wide enough for a same-day range ("12/16/2026, 10:45 AM – 12:30 PM GMT+3").
      minWidth: 310,
      // Same text in the export as on screen.
      exportValue: formatDispatchDateTime,
      filter: "dateRange",
      filterParams: {
        fromLabel: common("startDate"),
        toLabel: common("endDate"),
        applyLabel: common("apply"),
        clearLabel: common("clear"),
      },
      render: renderDispatchDateTime,
    },
    ...actionColumns,
  ];
  return (
    <>
      <LiveDispatchUpdates />
      <DataGrid<DispatchRow>
        rowData={dispatches}
        columns={columns}
        getRowKey={(row) => row.id}
        renderDetail={(row) => (
          <DispatchDetailPanel dispatchId={row.id} timezone={row.vehicle?.depot?.timezone} />
        )}
        singleExpand
        pagination={pagination}
        exportOptions={{ resource: "dispatches", title: t("title") }}
      />

      {editingRow && (
        <EditDispatchDialog
          key={editingRow.id}
          dispatch={editingRow}
          open={editingRow !== null}
          onOpenChange={(open) => !open && setEditingRow(null)}
          vehicleList={vehicleList}
          driverList={driverList}
          routeList={routeList}
          busySlots={busySlots}
        />
      )}

      <AlertDialog
        open={rowToDelete !== null}
        onOpenChange={(open) => !open && setRowToDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteDescription")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{common("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDelete}
              disabled={isDeleting}
              className="bg-destructive"
            >
              {isDeleting ? common("deleting") : common("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

export default DispatchGrid;
