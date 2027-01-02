import { prisma } from "@/lib/prisma";
import { calculateRouteSummary } from "@/lib/route-distance";
import { suggestDurationMinutes } from "@/lib/dispatch-schedule";
import { ACTIVE_STATUSES } from "@/lib/dispatch-rules";

// Everything the add and edit dialogs need, shared by the dispatches list and the planning board.
export async function getDispatchDialogData(tenantId: string) {
  // Recently ended ones are included so that entering a slightly past time still shows conflicts.
  // The server checks every booking again, whatever the dialogs show.
  const busySince = new Date(Date.now() - 48 * 60 * 60 * 1000);

  const [vehicleList, driverList, routes, busySlots] = await Promise.all([
    prisma.vehicle.findMany({
      where: { depot: { tenantId } },
      include: { depot: { select: { timezone: true } } },
      orderBy: { plate: "asc" },
    }),
    prisma.driver.findMany({ where: { depot: { tenantId } }, orderBy: { fullName: "asc" } }),
    prisma.route.findMany({
      where: { depot: { tenantId } },
      include: { stops: { orderBy: { order: "asc" }, select: { lat: true, lng: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.dispatch.findMany({
      where: {
        vehicle: { depot: { tenantId } },
        status: { in: [...ACTIVE_STATUSES] },
        plannedEnd: { gte: busySince },
      },
      select: { id: true, vehicleId: true, driverId: true, date: true, plannedEnd: true },
    }),
  ]);

  // The dialogs only need each route's suggested duration, not its stops.
  const routeList = routes.map(({ stops, ...route }) => ({
    ...route,
    suggestedMinutes: suggestDurationMinutes(
      calculateRouteSummary(stops)?.estimatedDurationMinutes ?? null,
      stops.length,
    ),
  }));

  return { vehicleList, driverList, routeList, busySlots };
}

export type DispatchDialogData = Awaited<ReturnType<typeof getDispatchDialogData>>;
