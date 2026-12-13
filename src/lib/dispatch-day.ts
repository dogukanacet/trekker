import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { buildDispatchDayFilter, type DispatchDayRange } from "@/lib/depot-time";

/**
 * Tenant-scoped dispatch filter for "today" or "after today", evaluated per depot time zone.
 * The tenant comes from the session; depots are always read with that tenant id.
 */
export async function dispatchDayWhere(
  tenantId: string,
  range: DispatchDayRange,
  now: Date = new Date(),
): Promise<Prisma.DispatchWhereInput> {
  const depots = await prisma.depot.findMany({
    where: { tenantId },
    select: { id: true, timezone: true },
  });

  return {
    AND: [{ vehicle: { depot: { tenantId } } }, buildDispatchDayFilter(depots, range, now)],
  };
}
