"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { DispatchStatus } from "@/generated/prisma/client";
import { authorize } from "@/lib/authorize";
import { hasPermission } from "@/lib/permissions";
import { NEXT_DISPATCH_STATUS } from "@/lib/dispatch-status";
import { getStartWindow } from "@/lib/dispatch-start";
import { MAX_DURATION_HOURS, parseSchedule } from "@/lib/dispatch-schedule";
import { toZonedInputValue } from "@/lib/depot-time";
import { isActiveStatus, lastDayOf } from "@/lib/dispatch-rules";
import {
  assignmentProblemParams,
  findAssignmentProblem,
  findDocumentProblem,
  type AssignmentProblem,
} from "@/lib/dispatch-assignment";
import { diffRecords } from "@/lib/audit/diff";
import { writeAudit } from "@/lib/audit/write";
import { publishDispatchEvent } from "@/lib/realtime/dispatch-events";

const dispatchCreateSchema = z.object({
  routeId: z.string().min(1, "Route ID is required"),
  driverId: z.string().min(1, "Driver ID is required"),
  vehicleId: z.string().min(1, "Vehicle ID is required"),
  // Wall-clock times of the depot (datetime-local values), validated by parseSchedule.
  start: z.string(),
  end: z.string(),
});

const dispatchUpdateSchema = dispatchCreateSchema.extend({
  status: z.nativeEnum(DispatchStatus),
});

// Dispatches have no name of their own, so the log label is route + plate.
const dispatchLabel = (routeName: string, plate: string) => `${routeName} · ${plate}`;

// Audit values are read by people, so times are written on the depot's wall clock with its zone.
const auditTime = (value: Date, timezone: string) =>
  `${toZonedInputValue(value, timezone).replace("T", " ")} (${timezone})`;

const withZone = { depot: { select: { timezone: true } } };

// Documents must still be valid when the work happens: today for a late start, otherwise the planned end.
const startDay = (plannedEnd: Date, timezone: string) =>
  lastDayOf(new Date(Math.max(plannedEnd.getTime(), Date.now())), timezone);

const readField = (data: FormData, name: string) => {
  const value = data.get(name);
  return typeof value === "string" ? value : "";
};

export const createDispatch = async (
  prevState: { error: string | null; success: boolean },
  data: FormData,
) => {
  const checkAuth = await authorize("dispatches", "create");
  if (!checkAuth.ok) return { error: checkAuth.error, success: false };
  const { t, tenantId, userId, email } = checkAuth;

  const routeId = data.get("routeId") as string;
  const driverId = data.get("driverId") as string;
  const vehicleId = data.get("vehicleId") as string;

  const validationResult = dispatchCreateSchema.safeParse({
    routeId,
    vehicleId,
    driverId,
    start: readField(data, "start"),
    end: readField(data, "end"),
  });

  if (!validationResult.success) {
    const errorMessages = validationResult.error.issues.map((err) => err.message).join(", ");
    return { error: t("validationFailed", { message: errorMessages }), success: false };
  }

  const [vehicle, driver, route] = await Promise.all([
    prisma.vehicle.findFirst({
      where: { id: validationResult.data.vehicleId, depot: { tenantId } },
      include: withZone,
    }),
    prisma.driver.findFirst({
      where: { id: validationResult.data.driverId, depot: { tenantId } },
    }),
    prisma.route.findFirst({
      where: { id: validationResult.data.routeId, depot: { tenantId } },
    }),
  ]);

  if (!vehicle || !driver || !route) {
    return {
      error: t("resourceNotFound"),
      success: false,
    };
  }

  // A dispatch is planned on the clock of its vehicle's depot.
  const timezone = vehicle.depot.timezone;
  const schedule = parseSchedule(validationResult.data, timezone);
  if (!schedule.ok) {
    return { error: t(schedule.error, { hours: MAX_DURATION_HOURS }), success: false };
  }

  const outcome = await prisma.$transaction(async (tx) => {
    const problem = await findAssignmentProblem(tx, { vehicle, driver, route }, schedule, timezone);
    if (problem) return { problem };

    const dispatch = await tx.dispatch.create({
      data: {
        routeId: validationResult.data.routeId,
        vehicleId: validationResult.data.vehicleId,
        driverId: validationResult.data.driverId,
        date: schedule.date,
        plannedEnd: schedule.plannedEnd,
      },
    });

    // Dispatches are always created with PLANNED status (the schema's @default) —
    // create the first history entry here with that status as well.
    await tx.dispatchStatusHistory.create({
      data: { dispatchId: dispatch.id, status: dispatch.status },
    });

    await writeAudit(tx, {
      tenantId,
      actor: { id: userId, email },
      action: "CREATE",
      resource: "dispatches",
      resourceId: dispatch.id,
      resourceLabel: dispatchLabel(route.name, vehicle.plate),
      changes: diffRecords(
        {},
        {
          status: dispatch.status,
          route: route.name,
          vehicle: vehicle.plate,
          driver: driver.fullName,
          start: auditTime(schedule.date, timezone),
          end: auditTime(schedule.plannedEnd, timezone),
        },
      ),
    });
    return { dispatch };
  });

  if (outcome.problem) {
    const params = assignmentProblemParams(outcome.problem, timezone, await getLocale());
    return { error: t(outcome.problem.code, params), success: false };
  }
  const created = outcome.dispatch;

  await publishDispatchEvent(tenantId, {
    type: "created",
    dispatchId: created.id,
    status: created.status,
    driverId: created.driverId,
  });

  const locale = await getLocale();
  revalidatePath(`/${locale}/dispatches`);
  revalidatePath(`/${locale}/planning`);

  return { error: null, success: true };
};

export const updateDispatch = async (
  dispatchId: string,
  prevState: { error: string | null; success: boolean },
  data: FormData,
) => {
  const checkAuth = await authorize("dispatches", "update");
  if (!checkAuth.ok) return { error: checkAuth.error, success: false };
  const { t, tenantId, userId, email } = checkAuth;

  const routeId = data.get("routeId") as string;
  const driverId = data.get("driverId") as string;
  const vehicleId = data.get("vehicleId") as string;
  const status = data.get("status") as string;

  const validationResult = dispatchUpdateSchema.safeParse({
    routeId,
    driverId,
    vehicleId,
    status,
    start: readField(data, "start"),
    end: readField(data, "end"),
  });

  if (!validationResult.success) {
    const errorMessages = validationResult.error.issues.map((err) => err.message).join(", ");
    return { error: t("validationFailed", { message: errorMessages }), success: false };
  }

  const [vehicle, driver, route, currentDispatch] = await Promise.all([
    prisma.vehicle.findFirst({
      where: { id: validationResult.data.vehicleId, depot: { tenantId } },
      include: withZone,
    }),
    prisma.driver.findFirst({
      where: { id: validationResult.data.driverId, depot: { tenantId } },
    }),
    prisma.route.findFirst({
      where: { id: validationResult.data.routeId, depot: { tenantId } },
    }),
    prisma.dispatch.findFirst({
      where: { id: dispatchId, vehicle: { depot: { tenantId } } },
      include: {
        route: { select: { name: true } },
        vehicle: { select: { plate: true, ...withZone } },
        driver: { select: { fullName: true } },
      },
    }),
  ]);

  if (!vehicle || !driver || !route || !currentDispatch) {
    return {
      error: t("resourceNotFound"),
      success: false,
    };
  }

  const timezone = vehicle.depot.timezone;
  const schedule = parseSchedule(validationResult.data, timezone, currentDispatch);
  if (!schedule.ok) {
    return { error: t(schedule.error, { hours: MAX_DURATION_HOURS }), success: false };
  }
  const previousTimezone = currentDispatch.vehicle.depot.timezone;

  const statusChanged = currentDispatch.status !== validationResult.data.status;

  const changes = diffRecords(
    {
      status: currentDispatch.status,
      route: currentDispatch.route.name,
      vehicle: currentDispatch.vehicle.plate,
      driver: currentDispatch.driver.fullName,
      start: auditTime(currentDispatch.date, previousTimezone),
      end: auditTime(currentDispatch.plannedEnd, previousTimezone),
    },
    {
      status: validationResult.data.status,
      route: route.name,
      vehicle: vehicle.plate,
      driver: driver.fullName,
      start: auditTime(schedule.date, timezone),
      end: auditTime(schedule.plannedEnd, timezone),
    },
  );
  // A save that only moved the status is logged as STATUS_CHANGE, anything else as UPDATE.
  const onlyStatus = changes !== null && Object.keys(changes).length === 1 && "status" in changes;

  // The rules apply when the assignment or time of a live dispatch changes, or it becomes live again.
  // Untouched or closed dispatches can always be saved, so older data can still be cancelled.
  const nextStatus = validationResult.data.status;
  const assignmentChanged =
    currentDispatch.vehicleId !== vehicle.id ||
    currentDispatch.driverId !== driver.id ||
    currentDispatch.routeId !== route.id ||
    currentDispatch.date.getTime() !== schedule.date.getTime() ||
    currentDispatch.plannedEnd.getTime() !== schedule.plannedEnd.getTime();
  const mustCheckAssignment =
    isActiveStatus(nextStatus) && (assignmentChanged || !isActiveStatus(currentDispatch.status));
  const starting = nextStatus === "IN_PROGRESS" && currentDispatch.status !== "IN_PROGRESS";

  const problem = await prisma.$transaction(async (tx): Promise<AssignmentProblem | null> => {
    const found =
      (mustCheckAssignment
        ? await findAssignmentProblem(
            tx,
            { vehicle, driver, route },
            schedule,
            timezone,
            dispatchId,
          )
        : null) ??
      (starting
        ? findDocumentProblem({ vehicle, driver }, startDay(schedule.plannedEnd, timezone))
        : null);
    if (found) return found;

    await tx.dispatch.update({
      where: { id: dispatchId },
      data: {
        routeId: validationResult.data.routeId,
        driverId: validationResult.data.driverId,
        vehicleId: validationResult.data.vehicleId,
        status: validationResult.data.status,
        date: schedule.date,
        plannedEnd: schedule.plannedEnd,
      },
    });

    if (statusChanged) {
      await tx.dispatchStatusHistory.create({
        data: { dispatchId, status: validationResult.data.status },
      });
    }

    await writeAudit(tx, {
      tenantId,
      actor: { id: userId, email },
      action: onlyStatus ? "STATUS_CHANGE" : "UPDATE",
      resource: "dispatches",
      resourceId: dispatchId,
      resourceLabel: dispatchLabel(route.name, vehicle.plate),
      changes,
    });
    return null;
  });

  if (problem) {
    const params = assignmentProblemParams(problem, timezone, await getLocale());
    return { error: t(problem.code, params), success: false };
  }

  await publishDispatchEvent(tenantId, {
    type: statusChanged ? "status" : "updated",
    dispatchId,
    status: validationResult.data.status,
    driverId: validationResult.data.driverId,
    prevDriverId: currentDispatch.driverId,
  });

  const locale = await getLocale();
  revalidatePath(`/${locale}/dispatches`);
  revalidatePath(`/${locale}/planning`);

  return { error: null, success: true };
};

export const deleteDispatch = async (
  dispatchId: string,
  prevState: { error: string | null; success: boolean },
) => {
  const checkAuth = await authorize("dispatches", "delete");
  if (!checkAuth.ok) return { error: checkAuth.error, success: false };
  const { t, tenantId, userId, email } = checkAuth;

  const before = await prisma.dispatch.findFirst({
    where: { id: dispatchId, vehicle: { depot: { tenantId } } },
    include: {
      route: { select: { name: true } },
      vehicle: { select: { plate: true } },
      driver: { select: { fullName: true } },
    },
  });
  if (!before) {
    return { error: t("dispatchNotFound"), success: false };
  }

  await prisma.$transaction(async (tx) => {
    await tx.dispatch.delete({ where: { id: dispatchId } });

    await writeAudit(tx, {
      tenantId,
      actor: { id: userId, email },
      action: "DELETE",
      resource: "dispatches",
      resourceId: dispatchId,
      resourceLabel: dispatchLabel(before.route.name, before.vehicle.plate),
      changes: diffRecords(
        {
          status: before.status,
          route: before.route.name,
          vehicle: before.vehicle.plate,
          driver: before.driver.fullName,
        },
        {},
      ),
    });
  });

  await publishDispatchEvent(tenantId, {
    type: "deleted",
    dispatchId,
    driverId: before.driverId,
  });

  const locale = await getLocale();
  revalidatePath(`/${locale}/dispatches`);
  revalidatePath(`/${locale}/planning`);

  return { error: null, success: true };
};

export async function getDispatchDetail(dispatchId: string) {
  const checkAuth = await authorize("dispatches", "read");
  if (!checkAuth.ok) return { error: checkAuth.error, dispatch: null, history: [] };
  const { t, tenantId, role, driverId } = checkAuth;

  const dispatch = await prisma.dispatch.findFirst({
    where: {
      id: dispatchId,
      vehicle: { depot: { tenantId } },
      ...(role === "DRIVER" ? { driverId: driverId ?? "" } : {}),
    },
  });

  if (!dispatch) {
    return { error: t("dispatchNotFound"), dispatch: null, history: [] };
  }

  const history = await prisma.dispatchStatusHistory.findMany({
    where: { dispatchId },
    orderBy: { changedAt: "asc" },
  });

  return { error: null, dispatch, history };
}

export const advanceDispatchStatus = async (
  dispatchId: string,
  expectedStatus: DispatchStatus,
  prevState: { error: string | null; success: boolean },
) => {
  const checkAuth = await authorize("dispatches", "changeStatus");
  if (!checkAuth.ok) return { error: checkAuth.error, success: false };
  const { t, tenantId, userId, email, role, driverId } = checkAuth;

  // The client only reports the status it saw; the target status is always derived on the server.
  const parsedStatus = z.nativeEnum(DispatchStatus).safeParse(expectedStatus);
  const nextStatus = parsedStatus.success ? NEXT_DISPATCH_STATUS[parsedStatus.data] : undefined;
  if (!parsedStatus.success || !nextStatus) {
    return { error: t("invalidStatusTransition"), success: false };
  }

  // Whoever may edit a dispatch can already set any status through the edit form, so a "not before
  // the planned day" rule would protect nothing for them. It binds the people who can only advance.
  const mayStartEarly = hasPermission(role, "dispatches", "update");

  const outcome = await prisma.$transaction(async (tx) => {
    // Tenant- and driver-scoped read first: it also supplies the date and time zone for the start rule.
    const current = await tx.dispatch.findFirst({
      where: {
        id: dispatchId,
        status: parsedStatus.data,
        vehicle: { depot: { tenantId } },
        // An empty string never matches, so a driver without a linked Driver record finds nothing.
        ...(role === "DRIVER" ? { driverId: driverId ?? "" } : {}),
      },
      select: {
        date: true,
        plannedEnd: true,
        driver: true,
        vehicle: { include: { depot: { select: { timezone: true } } } },
      },
    });
    if (!current) return { kind: "conflict" as const };

    if (
      parsedStatus.data === "PLANNED" &&
      !mayStartEarly &&
      !getStartWindow(current.date, current.vehicle.depot.timezone).allowed
    ) {
      return { kind: "tooEarly" as const };
    }

    const timezone = current.vehicle.depot.timezone;
    if (parsedStatus.data === "PLANNED") {
      const problem = findDocumentProblem(current, startDay(current.plannedEnd, timezone));
      if (problem) return { kind: "blocked" as const, problem, timezone };
    }

    // Compare-and-swap: only updates if the dispatch still has the status the user saw and the date
    // the rule was checked against, and still belongs to this tenant and (for drivers) to the driver.
    const result = await tx.dispatch.updateMany({
      where: {
        id: dispatchId,
        status: parsedStatus.data,
        date: current.date,
        vehicle: { depot: { tenantId } },
        ...(role === "DRIVER" ? { driverId: driverId ?? "" } : {}),
      },
      data: { status: nextStatus },
    });
    if (result.count === 0) return { kind: "conflict" as const };

    await tx.dispatchStatusHistory.create({ data: { dispatchId, status: nextStatus } });
    const info = await tx.dispatch.findUnique({
      where: { id: dispatchId },
      select: {
        driverId: true,
        route: { select: { name: true } },
        vehicle: { select: { plate: true } },
      },
    });

    await writeAudit(tx, {
      tenantId,
      actor: { id: userId, email },
      action: "STATUS_CHANGE",
      resource: "dispatches",
      resourceId: dispatchId,
      resourceLabel: info ? dispatchLabel(info.route.name, info.vehicle.plate) : undefined,
      changes: { status: { from: parsedStatus.data, to: nextStatus } },
    });
    return { kind: "updated" as const, driverId: info?.driverId ?? "" };
  });

  if (outcome.kind === "blocked") {
    const { problem, timezone } = outcome;
    const params = assignmentProblemParams(problem, timezone, await getLocale());
    return { error: t(problem.code, params), success: false };
  }
  if (outcome.kind === "tooEarly") {
    return { error: t("dispatchTooEarly"), success: false };
  }
  if (outcome.kind === "conflict") {
    return { error: t("dispatchStatusConflict"), success: false };
  }

  await publishDispatchEvent(tenantId, {
    type: "status",
    dispatchId,
    status: nextStatus,
    driverId: outcome.driverId,
  });

  const locale = await getLocale();
  revalidatePath(`/${locale}/dispatches`);
  revalidatePath(`/${locale}/planning`);
  revalidatePath(`/${locale}`);

  return { error: null, success: true };
};
