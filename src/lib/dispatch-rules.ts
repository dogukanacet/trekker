import { getCalendarToday } from "./calendar-date";

// Assignment rules of a dispatch. Pure and shared: the server enforces them, the dialogs use the
// same functions to disable options, so the two cannot drift apart.

// Only planned and running dispatches occupy a driver and a vehicle.
export const ACTIVE_STATUSES = ["PLANNED", "IN_PROGRESS"] as const;

export const isActiveStatus = (status: string): boolean =>
  (ACTIVE_STATUSES as readonly string[]).includes(status);

export type TimeWindow = { date: Date; plannedEnd: Date };

export type BusySlot = TimeWindow & { id: string; vehicleId: string; driverId: string };

// Half open ranges: a dispatch may start exactly when the previous one ends.
export const overlaps = (a: TimeWindow, b: TimeWindow): boolean =>
  a.date < b.plannedEnd && a.plannedEnd > b.date;

export type VehicleDocuments = { insuranceUntil: Date | null; inspectionUntil: Date | null };
export type DriverDocuments = { licenseUntil: Date };

export type DocumentProblem =
  | { code: "licenseExpired"; until: Date }
  | { code: "insuranceExpired"; until: Date }
  | { code: "inspectionExpired"; until: Date };

// The last calendar day (in the depot's zone) the dispatch touches; ending at 00:00 does not count.
export const lastDayOf = (plannedEnd: Date, timezone: string): Date =>
  getCalendarToday(timezone, new Date(plannedEnd.getTime() - 1));

// Documents are valid through their "until" day. A date that was never entered does not block.
const isExpired = (until: Date | null, day: Date): until is Date =>
  until !== null && until.getTime() < day.getTime();

export function driverDocumentProblem(
  driver: DriverDocuments,
  lastDay: Date,
): DocumentProblem | null {
  return isExpired(driver.licenseUntil, lastDay)
    ? { code: "licenseExpired", until: driver.licenseUntil }
    : null;
}

export function vehicleDocumentProblem(
  vehicle: VehicleDocuments,
  lastDay: Date,
): DocumentProblem | null {
  if (isExpired(vehicle.insuranceUntil, lastDay)) {
    return { code: "insuranceExpired", until: vehicle.insuranceUntil };
  }
  if (isExpired(vehicle.inspectionUntil, lastDay)) {
    return { code: "inspectionExpired", until: vehicle.inspectionUntil };
  }
  return null;
}

// The first other dispatch that holds the vehicle or driver during the window.
export function findBusySlot<T extends BusySlot>(
  slots: T[],
  resource: { vehicleId: string } | { driverId: string },
  window: TimeWindow,
  excludeId?: string,
): T | undefined {
  return slots.find(
    (slot) =>
      slot.id !== excludeId &&
      ("vehicleId" in resource
        ? slot.vehicleId === resource.vehicleId
        : slot.driverId === resource.driverId) &&
      overlaps(slot, window),
  );
}
