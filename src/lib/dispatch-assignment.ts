import type { Prisma } from "@/generated/prisma/client";
import {
  ACTIVE_STATUSES,
  driverDocumentProblem,
  findBusySlot,
  lastDayOf,
  vehicleDocumentProblem,
  type DocumentProblem,
  type TimeWindow,
} from "./dispatch-rules";
import { formatCalendarDate } from "./calendar-date";
import { formatDateTimeRangeInTimezone } from "./depot-time";

export type Assignment = {
  vehicle: {
    id: string;
    depotId: string;
    plate: string;
    insuranceUntil: Date | null;
    inspectionUntil: Date | null;
  };
  driver: { id: string; depotId: string; fullName: string; licenseUntil: Date };
  route: { depotId: string };
};

export type AssignmentProblem =
  | { code: "depotMismatch" }
  | { code: "vehicleBusy" | "driverBusy"; name: string; window: TimeWindow }
  | (DocumentProblem & { name: string });

export function findDocumentProblem(
  { vehicle, driver }: Pick<Assignment, "vehicle" | "driver">,
  lastDay: Date,
): AssignmentProblem | null {
  const license = driverDocumentProblem(driver, lastDay);
  if (license) return { ...license, name: driver.fullName };
  const document = vehicleDocumentProblem(vehicle, lastDay);
  return document ? { ...document, name: vehicle.plate } : null;
}

/**
 * Checks every assignment rule. Must run in the same transaction as the write: the advisory locks
 * make two dispatchers booking the same vehicle or driver wait for each other, so both cannot pass
 * the overlap check. The locks are released when the transaction ends.
 */
export async function findAssignmentProblem(
  tx: Prisma.TransactionClient,
  assignment: Assignment,
  window: TimeWindow,
  timezone: string,
  excludeId?: string,
): Promise<AssignmentProblem | null> {
  const { vehicle, driver, route } = assignment;
  if (vehicle.depotId !== driver.depotId || vehicle.depotId !== route.depotId) {
    return { code: "depotMismatch" };
  }

  const documentProblem = findDocumentProblem(assignment, lastDayOf(window.plannedEnd, timezone));
  if (documentProblem) return documentProblem;

  // Always locked in the same order, so two transactions cannot deadlock.
  for (const key of [`vehicle:${vehicle.id}`, `driver:${driver.id}`].sort()) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
  }

  const slots = await tx.dispatch.findMany({
    where: {
      status: { in: [...ACTIVE_STATUSES] },
      OR: [{ vehicleId: vehicle.id }, { driverId: driver.id }],
      date: { lt: window.plannedEnd },
      plannedEnd: { gt: window.date },
    },
    select: { id: true, vehicleId: true, driverId: true, date: true, plannedEnd: true },
    orderBy: { date: "asc" },
  });

  const vehicleSlot = findBusySlot(slots, { vehicleId: vehicle.id }, window, excludeId);
  if (vehicleSlot) return { code: "vehicleBusy", name: vehicle.plate, window: vehicleSlot };
  const driverSlot = findBusySlot(slots, { driverId: driver.id }, window, excludeId);
  if (driverSlot) return { code: "driverBusy", name: driver.fullName, window: driverSlot };
  return null;
}

// Parameters of the matching "Errors.<code>" message.
export function assignmentProblemParams(
  problem: AssignmentProblem,
  timezone: string,
  locale: string,
): Record<string, string> {
  if (problem.code === "depotMismatch") return {};
  if ("window" in problem) {
    const { date, plannedEnd } = problem.window;
    return {
      name: problem.name,
      time: formatDateTimeRangeInTimezone(date, plannedEnd, timezone, locale),
    };
  }
  return { name: problem.name, date: formatCalendarDate(problem.until, locale) };
}
