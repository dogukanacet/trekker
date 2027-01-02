"use client";

import type {
  DriverOption,
  RouteOption,
  VehicleOption,
} from "@/app/[locale]/(dashboard)/dispatches/options";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useTranslations } from "next-intl";
import { parseZonedInputValue } from "@/lib/depot-time";
import {
  driverDocumentProblem,
  findBusySlot,
  lastDayOf,
  vehicleDocumentProblem,
  type BusySlot,
  type TimeWindow,
} from "@/lib/dispatch-rules";

type Choice = { id: string; label: string; reason: string | null };

function AssignmentSelect({
  name,
  label,
  placeholder,
  choices,
  value,
  onChange,
}: {
  name: string;
  label: string;
  placeholder: string;
  choices: Choice[];
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const selected = choices.find((choice) => choice.id === value);
  // Available options first; the rest stay visible with the reason they cannot be picked.
  const sorted = [...choices].sort((a, b) => Number(!!a.reason) - Number(!!b.reason));

  return (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      <Select name={name} required value={value} onValueChange={onChange}>
        <SelectTrigger id={name} className="w-full">
          <SelectValue>{() => selected?.label ?? placeholder}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {sorted.map((choice) => (
            <SelectItem key={choice.id} value={choice.id} disabled={!!choice.reason}>
              {choice.label}
              {choice.reason && <span className="text-muted-foreground">· {choice.reason}</span>}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {/* A choice can become invalid after it was made, e.g. when the time changes. */}
      {selected?.reason && <p className="text-xs text-destructive">{selected.reason}</p>}
    </div>
  );
}

export function AssignmentFields({
  vehicleList,
  driverList,
  routeList,
  busySlots,
  start,
  end,
  zone,
  excludeId,
  vehicleId,
  driverId,
  routeId,
  onVehicleChange,
  onDriverChange,
  onRouteChange,
}: {
  vehicleList: VehicleOption[];
  driverList: DriverOption[];
  routeList: RouteOption[];
  busySlots: BusySlot[];
  // Form values of the planned time, and the zone to read them in before a vehicle is chosen.
  start: string;
  end: string;
  zone: string;
  // The dispatch being edited does not block itself.
  excludeId?: string;
  vehicleId: string | null;
  driverId: string | null;
  routeId: string | null;
  onVehicleChange: (value: string | null) => void;
  onDriverChange: (value: string | null) => void;
  onRouteChange: (value: string | null) => void;
}) {
  const t = useTranslations("Dispatches");

  const windowIn = (timezone: string): TimeWindow | null => {
    const date = parseZonedInputValue(start, timezone);
    const plannedEnd = parseZonedInputValue(end, timezone);
    return date && plannedEnd && date < plannedEnd ? { date, plannedEnd } : null;
  };

  const depotId = vehicleList.find((v) => v.id === vehicleId)?.depotId;
  const window = windowIn(zone);
  const otherDepot = (id: string) =>
    depotId !== undefined && depotId !== id ? t("unavailable.otherDepot") : null;

  const vehicleReason = (vehicle: VehicleOption) => {
    const own = windowIn(vehicle.depot.timezone);
    if (!own) return null;
    const problem = vehicleDocumentProblem(
      vehicle,
      lastDayOf(own.plannedEnd, vehicle.depot.timezone),
    );
    if (problem) return t(`unavailable.${problem.code}`);
    return findBusySlot(busySlots, { vehicleId: vehicle.id }, own, excludeId)
      ? t("unavailable.busy")
      : null;
  };

  const driverReason = (driver: DriverOption) => {
    const depotReason = otherDepot(driver.depotId);
    if (depotReason || !window) return depotReason;
    const problem = driverDocumentProblem(driver, lastDayOf(window.plannedEnd, zone));
    if (problem) return t(`unavailable.${problem.code}`);
    return findBusySlot(busySlots, { driverId: driver.id }, window, excludeId)
      ? t("unavailable.busy")
      : null;
  };

  return (
    <>
      <AssignmentSelect
        name="vehicleId"
        label={t("vehicle")}
        placeholder={t("selectVehicle")}
        value={vehicleId}
        onChange={onVehicleChange}
        choices={vehicleList.map((vehicle) => ({
          id: vehicle.id,
          label: `${vehicle.plate} — ${vehicle.model ?? "—"}`,
          reason: vehicleReason(vehicle),
        }))}
      />
      <AssignmentSelect
        name="driverId"
        label={t("driver")}
        placeholder={t("selectDriver")}
        value={driverId}
        onChange={onDriverChange}
        choices={driverList.map((driver) => ({
          id: driver.id,
          label: driver.fullName,
          reason: driverReason(driver),
        }))}
      />
      <AssignmentSelect
        name="routeId"
        label={t("route")}
        placeholder={t("selectRoute")}
        value={routeId}
        onChange={onRouteChange}
        choices={routeList.map((route) => ({
          id: route.id,
          label: route.name,
          reason: otherDepot(route.depotId),
        }))}
      />
    </>
  );
}
