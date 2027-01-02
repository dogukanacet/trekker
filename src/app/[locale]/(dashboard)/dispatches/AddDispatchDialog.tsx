"use client";

import { useActionState, useEffect, useState } from "react";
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
  DialogTrigger,
} from "@/components/ui/dialog";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { toZonedInputValue } from "@/lib/depot-time";
import {
  addMinutesToInputValue,
  DEFAULT_DURATION_MINUTES,
  nextQuarterHour,
} from "@/lib/dispatch-schedule";
import { useBrowserTimezone } from "@/lib/use-browser-timezone";
import type { BusySlot } from "@/lib/dispatch-rules";

// Prefilled values, e.g. from the planning board cell that was clicked.
export type NewDispatchDefaults = {
  vehicleId?: string;
  driverId?: string;
  start?: string;
  // Zone the prefilled start is meant in, until a vehicle is chosen.
  timezone?: string;
};

type Options = {
  vehicleList: VehicleOption[];
  driverList: DriverOption[];
  routeList: RouteOption[];
  busySlots: BusySlot[];
};

export function AddDispatchDialog(options: Options) {
  const [open, setOpen] = useState(false);
  const t = useTranslations("Dispatches");

  return (
    <NewDispatchDialog {...options} open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button />}>
        <Plus className="h-4 w-4" />
        {t("add")}
      </DialogTrigger>
    </NewDispatchDialog>
  );
}

export function NewDispatchDialog({
  open,
  onOpenChange,
  defaults,
  children,
  ...options
}: Options & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaults?: NewDispatchDefaults;
  children?: React.ReactNode;
}) {
  const t = useTranslations("Dispatches");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {children}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("new")}</DialogTitle>
        </DialogHeader>
        {/* Mounted per opening, so fields and the action result start fresh every time. */}
        <AddDispatchForm {...options} defaults={defaults} onAdded={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function AddDispatchForm({
  vehicleList,
  driverList,
  routeList,
  busySlots,
  defaults,
  onAdded,
}: Options & { defaults?: NewDispatchDefaults; onAdded: () => void }) {
  const t = useTranslations("Dispatches");
  const common = useTranslations("Common");
  const [actionState, formAction, isPending] = useActionState(dispatchActions.createDispatch, {
    error: null,
    success: false,
  });

  // Controlled values: React resets uncontrolled form fields after an action, also on errors.
  const [vehicleId, setVehicleId] = useState<string | null>(defaults?.vehicleId ?? null);
  const [driverId, setDriverId] = useState<string | null>(defaults?.driverId ?? null);
  const [routeId, setRouteId] = useState<string | null>(null);
  // null = not edited by the user yet, so the suggestion applies.
  const [startInput, setStartInput] = useState<string | null>(defaults?.start ?? null);
  const [endInput, setEndInput] = useState<string | null>(null);
  const [openedAt] = useState(() => nextQuarterHour());
  const browserTimezone = useBrowserTimezone();

  const timezone = vehicleList.find((v) => v.id === vehicleId)?.depot.timezone;
  const zone = timezone ?? defaults?.timezone ?? browserTimezone ?? "UTC";
  const duration =
    routeList.find((r) => r.id === routeId)?.suggestedMinutes ?? DEFAULT_DURATION_MINUTES;
  const start = startInput ?? toZonedInputValue(openedAt, zone);
  const end = endInput ?? addMinutesToInputValue(start, duration, zone);

  useEffect(() => {
    if (actionState.success) {
      toast.success(t("added"));
      onAdded();
    }
  }, [actionState.success]);

  return (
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
        zone={zone}
        vehicleId={vehicleId}
        driverId={driverId}
        routeId={routeId}
        onVehicleChange={setVehicleId}
        onDriverChange={setDriverId}
        onRouteChange={setRouteId}
      />
      {actionState.error && <p className="text-sm text-destructive">{actionState.error}</p>}
      <DialogFooter>
        <Button type="submit" disabled={isPending}>
          {common("add")}
        </Button>
      </DialogFooter>
    </form>
  );
}
