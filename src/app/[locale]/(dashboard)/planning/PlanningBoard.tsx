"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import type { Dispatch, DispatchStatus } from "@/generated/prisma/client";
import { Link, useRouter } from "@/i18n/navigation";
import { LiveDispatchUpdates } from "@/components/live-dispatch-updates";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { driverDocumentProblem, vehicleDocumentProblem } from "@/lib/dispatch-rules";
import { addDays, dayFromKey, daysOfDispatch } from "@/lib/planning-week";
import {
  NewDispatchDialog,
  type NewDispatchDefaults,
} from "@/app/[locale]/(dashboard)/dispatches/AddDispatchDialog";
import { EditDispatchDialog } from "@/app/[locale]/(dashboard)/dispatches/EditDispatchDialog";
import type { DispatchDialogData } from "@/app/[locale]/(dashboard)/dispatches/dialog-data";

type View = "driver" | "vehicle";

export type BoardDispatch = Dispatch & {
  vehicle: { plate: string };
  driver: { fullName: string };
  route: { name: string };
  // Planned time on the depot's clock, formatted by the server.
  timeLabel: string;
};

// Dark enough on light and light enough on dark backgrounds for small text.
const STATUS_STYLES: Record<DispatchStatus, string> = {
  PLANNED: "border-blue-600/40 bg-blue-600/10 text-blue-700 dark:text-blue-300",
  IN_PROGRESS: "border-amber-600/40 bg-amber-600/10 text-amber-800 dark:text-amber-300",
  COMPLETED: "border-emerald-600/40 bg-emerald-600/10 text-emerald-800 dark:text-emerald-300",
  CANCELLED: "border-border bg-muted text-muted-foreground",
};
const STATUS_KEYS = {
  PLANNED: "planned",
  IN_PROGRESS: "inProgress",
  COMPLETED: "completed",
  CANCELLED: "cancelled",
} as const;
const LEGEND = ["PLANNED", "IN_PROGRESS", "COMPLETED"] as const;

// Where a new dispatch starts on a future day.
const DEFAULT_START_TIME = "09:00";

export function PlanningBoard({
  vehicleList,
  driverList,
  routeList,
  busySlots,
  dispatches,
  depotList,
  depot,
  week,
  days,
  today,
  view,
}: DispatchDialogData & {
  dispatches: BoardDispatch[];
  depotList: { id: string; name: string }[];
  depot: { id: string; name: string; timezone: string };
  week: string;
  days: { key: string; label: string }[];
  today: string;
  view: View;
}) {
  const t = useTranslations("Planning");
  const dt = useTranslations("Dispatches");
  const router = useRouter();
  const [editing, setEditing] = useState<BoardDispatch | null>(null);
  const [newDefaults, setNewDefaults] = useState<NewDispatchDefaults | null>(null);

  // Vehicle, driver and route must share a depot, so a new dispatch only offers this depot's.
  const depotVehicles = vehicleList.filter((vehicle) => vehicle.depotId === depot.id);
  const depotDrivers = driverList.filter((driver) => driver.depotId === depot.id);
  const depotRoutes = routeList.filter((route) => route.depotId === depot.id);

  const rowIdOf = (dispatch: BoardDispatch) =>
    view === "driver" ? dispatch.driverId : dispatch.vehicleId;
  const booked = new Set(dispatches.map(rowIdOf));
  // Older data may pair a vehicle with another depot's driver; such a driver still gets a row.
  const rows =
    view === "driver"
      ? driverList
          .filter((driver) => driver.depotId === depot.id || booked.has(driver.id))
          .map((driver) => ({
            id: driver.id,
            name: driver.fullName,
            problem: (day: string) => driverDocumentProblem(driver, dayFromKey(day)),
          }))
      : depotVehicles.map((vehicle) => ({
          id: vehicle.id,
          name: vehicle.plate,
          problem: (day: string) => vehicleDocumentProblem(vehicle, dayFromKey(day)),
        }));

  const cells = new Map<string, BoardDispatch[]>();
  for (const dispatch of dispatches) {
    const dayKeys = days.map((day) => day.key);
    for (const day of daysOfDispatch(dispatch, dayKeys, depot.timezone)) {
      const key = `${rowIdOf(dispatch)}|${day}`;
      cells.set(key, [...(cells.get(key) ?? []), dispatch]);
    }
  }

  const href = (changes: { depot?: string; week?: string; view?: View }) => ({
    pathname: "/planning",
    query: { depot: depot.id, week, view, ...changes },
  });

  const openNew = (rowId: string, day: string) =>
    setNewDefaults({
      ...(view === "driver" ? { driverId: rowId } : { vehicleId: rowId }),
      // Today keeps the dialog's own suggestion (the next quarter hour).
      start: day === today ? undefined : `${day}T${DEFAULT_START_TIME}`,
      timezone: depot.timezone,
    });

  const linkButton = buttonVariants({ variant: "outline", size: "sm" });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm">
          {t("depot")}
          <select
            className="h-8 rounded-lg border bg-background px-2 text-sm"
            value={depot.id}
            onChange={(event) => router.push(href({ depot: event.target.value }))}
          >
            {depotList.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>

        <div className="flex gap-1" role="group" aria-label={t("groupBy")}>
          {(["driver", "vehicle"] as const).map((option) => (
            <Link
              key={option}
              href={href({ view: option })}
              aria-current={view === option ? "true" : undefined}
              className={buttonVariants({
                variant: view === option ? "default" : "outline",
                size: "sm",
              })}
            >
              {option === "driver" ? t("byDriver") : t("byVehicle")}
            </Link>
          ))}
        </div>

        <div className="ml-auto flex items-center gap-1">
          <Link href={href({ week: addDays(week, -7) })} className={linkButton}>
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">{t("previousWeek")}</span>
          </Link>
          <Link
            href={{ pathname: "/planning", query: { depot: depot.id, view } }}
            className={linkButton}
          >
            {t("thisWeek")}
          </Link>
          <Link href={href({ week: addDays(week, 7) })} className={linkButton}>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">{t("nextWeek")}</span>
          </Link>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {LEGEND.map((status) => (
          <span key={status} className={cn("rounded border px-1.5 py-0.5", STATUS_STYLES[status])}>
            {dt(STATUS_KEYS[status])}
          </span>
        ))}
        <span>{dt("timezoneHint", { timezone: depot.timezone })}</span>
      </div>

      {/* Focusable, so keyboard users can scroll the board sideways on narrow screens. */}
      <div
        role="region"
        aria-label={t("title")}
        tabIndex={0}
        className="overflow-x-auto rounded-lg border"
      >
        <table className="w-full min-w-[56rem] table-fixed border-collapse text-sm">
          <thead>
            <tr className="border-b bg-muted/50">
              <th scope="col" className="w-40 p-2 text-left font-medium">
                {view === "driver" ? dt("driver") : dt("vehicle")}
              </th>
              {days.map(({ key: day, label }) => (
                <th
                  key={day}
                  scope="col"
                  aria-current={day === today ? "date" : undefined}
                  className={cn("p-2 text-left font-medium", day === today && "bg-primary/10")}
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b last:border-b-0">
                <th scope="row" className="p-2 text-left align-top font-medium">
                  {row.name}
                </th>
                {days.map(({ key: day, label }) => {
                  const problem = row.problem(day);
                  const canAdd = day >= today && !problem;
                  return (
                    <td
                      key={day}
                      className={cn(
                        "group border-l p-1 align-top",
                        day === today && "bg-primary/5",
                        problem && "bg-muted/60",
                      )}
                    >
                      <div className="flex min-h-12 flex-col gap-1">
                        {(cells.get(`${row.id}|${day}`) ?? []).map((dispatch) => {
                          const other =
                            view === "driver" ? dispatch.vehicle.plate : dispatch.driver.fullName;
                          return (
                            <button
                              key={dispatch.id}
                              type="button"
                              onClick={() => setEditing(dispatch)}
                              title={`${dispatch.timeLabel} · ${dispatch.route.name} · ${other}`}
                              className={cn(
                                "w-full rounded-md border px-1.5 py-1 text-left text-xs hover:brightness-95",
                                STATUS_STYLES[dispatch.status],
                              )}
                            >
                              <span className="block font-medium">{dispatch.timeLabel}</span>
                              <span className="block truncate">{dispatch.route.name}</span>
                              <span className="block truncate">{other}</span>
                              {/* Status is not conveyed by colour alone. */}
                              <span className="sr-only">{dt(STATUS_KEYS[dispatch.status])}</span>
                            </button>
                          );
                        })}
                        {problem && day >= today && (
                          <p className="px-1 text-xs text-muted-foreground">
                            {dt(`unavailable.${problem.code}`)}
                          </p>
                        )}
                        {canAdd && (
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={t("addFor", { name: row.name, date: label })}
                            onClick={() => openNew(row.id, day)}
                            // Quiet until the cell is hovered or the button has keyboard focus.
                            className="mt-auto h-6 w-full opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                          >
                            <Plus className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        )}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={8} className="p-4 text-center text-muted-foreground">
                  {t("empty")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <NewDispatchDialog
        open={newDefaults !== null}
        onOpenChange={(open) => !open && setNewDefaults(null)}
        defaults={newDefaults ?? undefined}
        vehicleList={depotVehicles}
        driverList={depotDrivers}
        routeList={depotRoutes}
        busySlots={busySlots}
      />
      {editing && (
        <EditDispatchDialog
          key={editing.id}
          dispatch={editing}
          open
          onOpenChange={(open) => !open && setEditing(null)}
          vehicleList={vehicleList}
          driverList={driverList}
          routeList={routeList}
          busySlots={busySlots}
        />
      )}
      <LiveDispatchUpdates />
    </div>
  );
}
