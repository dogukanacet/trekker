"use client";

import { useActionState, useEffect, useState } from "react";
import type { Dispatch, DispatchStatus } from "@/generated/prisma/client";
import * as dispatchActions from "@/app/[locale]/(dashboard)/dispatches/actions";
import { AssignmentFields } from "@/app/[locale]/(dashboard)/dispatches/AssignmentFields";
import { ScheduleFields } from "@/app/[locale]/(dashboard)/dispatches/ScheduleFields";
import type {
  DriverOption,
  RouteOption,
  VehicleOption,
} from "@/app/[locale]/(dashboard)/dispatches/options";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { DEFAULT_TIMEZONE, toZonedInputValue } from "@/lib/depot-time";
import { addMinutesToInputValue } from "@/lib/dispatch-schedule";
import type { BusySlot } from "@/lib/dispatch-rules";

type DispatchRow = Dispatch & {
  vehicle?: { plate: string } | null;
  driver?: { fullName: string } | null;
  route?: { name: string } | null;
};

export function EditDispatchDialog({
  dispatch,
  open,
  onOpenChange,
  vehicleList,
  driverList,
  routeList,
  busySlots,
}: {
  dispatch: DispatchRow;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vehicleList: VehicleOption[];
  driverList: DriverOption[];
  routeList: RouteOption[];
  busySlots: BusySlot[];
}) {
  const t = useTranslations("Dispatches");
  const common = useTranslations("Common");
  const statusOptions: { value: DispatchStatus; label: string }[] = [
    { value: "PLANNED", label: t("planned") },
    { value: "IN_PROGRESS", label: t("inProgress") },
    { value: "COMPLETED", label: t("completed") },
    { value: "CANCELLED", label: t("cancelled") },
  ];
  const [actionState, formAction, isPending] = useActionState(
    dispatchActions.updateDispatch.bind(null, dispatch.id),
    { error: null, success: false },
  );

  // Controlled values: React resets uncontrolled form fields after an action, also on errors.
  const [vehicleId, setVehicleId] = useState<string | null>(dispatch.vehicleId);
  const [driverId, setDriverId] = useState<string | null>(dispatch.driverId);
  const [routeId, setRouteId] = useState<string | null>(dispatch.routeId);
  const [status, setStatus] = useState<DispatchStatus | null>(dispatch.status);

  const timezone = vehicleList.find((v) => v.id === vehicleId)?.depot.timezone ?? DEFAULT_TIMEZONE;
  const storedStart = new Date(dispatch.date);
  const storedEnd = new Date(dispatch.plannedEnd);

  // null = not edited by the user. The end then follows the start, keeping the stored duration,
  // or the suggestion of a newly chosen route.
  const [startInput, setStartInput] = useState<string | null>(null);
  const [endInput, setEndInput] = useState<string | null>(null);
  const start = startInput ?? toZonedInputValue(storedStart, timezone);
  const duration =
    routeId === dispatch.routeId
      ? (storedEnd.getTime() - storedStart.getTime()) / 60_000
      : (routeList.find((r) => r.id === routeId)?.suggestedMinutes ?? 0);
  const end = endInput ?? addMinutesToInputValue(start, duration, timezone);

  useEffect(() => {
    if (actionState.success) {
      toast.success(t("updated"));
      onOpenChange(false);
    }
  }, [actionState.success]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("edit")}</DialogTitle>
        </DialogHeader>
        <form action={formAction} className="space-y-4">
          <ScheduleFields
            timezone={timezone}
            start={start}
            end={end}
            onStartChange={setStartInput}
            onEndChange={setEndInput}
          />
          <AssignmentFields
            vehicleList={vehicleList}
            driverList={driverList}
            routeList={routeList}
            busySlots={busySlots}
            start={start}
            end={end}
            zone={timezone}
            excludeId={dispatch.id}
            vehicleId={vehicleId}
            driverId={driverId}
            routeId={routeId}
            onVehicleChange={setVehicleId}
            onDriverChange={setDriverId}
            onRouteChange={setRouteId}
          />
          <div className="space-y-2">
            <Label htmlFor="status">{t("status")}</Label>
            <Select name="status" value={status} onValueChange={setStatus}>
              <SelectTrigger id="status">
                <SelectValue>
                  {(value: DispatchStatus) =>
                    statusOptions.find((option) => option.value === value)?.label
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {statusOptions.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {actionState.error && <p className="text-sm text-destructive">{actionState.error}</p>}
          <DialogFooter>
            <Button type="submit" disabled={isPending}>
              {isPending ? common("updating") : common("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
