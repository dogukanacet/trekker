import { DispatchStatus, type Prisma, type Role } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { buildOrderBy } from "@/lib/build-order-by";
import {
  buildPrismaWhereParams,
  type FilterFieldConfig,
  type SearchParamsFromFilters,
} from "@/lib/build-prisma-where";
import { DEFAULT_TIMEZONE } from "@/lib/depot-time";
import { buildZonedDateRange } from "@/lib/zoned-date-range";

export const dispatchFilters = [
  // Only real statuses reach Prisma: a hand-edited URL with an unknown value would otherwise throw.
  { key: "status", field: "status", type: "in", allowed: Object.values(DispatchStatus) },
  // Declared for the URL parameter types (dateFrom, dateTo); the range itself is not built by the
  // generic builder but per depot time zone, in buildDispatchDateWhere below.
  { key: "date", field: "date", type: "dateRange", instant: true },
] as const satisfies FilterFieldConfig[];

const genericDispatchFilters = dispatchFilters.filter((filter) => filter.key !== "date");

export const dispatchSortKeys = {
  status: "status",
  date: "date",
  vehiclePlate: ["vehicle", "plate"],
  driverName: ["driver", "fullName"],
  routeName: ["route", "name"],
  depotId: ["vehicle", "depot", "name"],
} as const;

export type DispatchFilterParams = SearchParamsFromFilters<typeof dispatchFilters>;

type QueryParams = Record<string, string | undefined>;

export type DispatchScope = {
  tenantId: string | undefined;
  role: Role | undefined;
  driverId: string | null | undefined;
};

const MAX_DEPOT_FILTER_IDS = 100;

// The multiselect filter may arrive comma-separated or as repeated parameters; accept both.
function parseIdList(value: string | string[] | undefined): string[] {
  const raw = Array.isArray(value) ? value : value ? [value] : [];
  return raw
    .flatMap((item) => item.split(","))
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, MAX_DEPOT_FILTER_IDS);
}

/**
 * The date-range filter, evaluated on the calendar days of each depot's own time zone, so the days
 * the filter counts are the days the grid shows. Depots sharing a zone share one OR branch.
 * Returns null when the URL carries no usable date; a usable date with no depots matches nothing.
 */
async function buildDispatchDateWhere(
  params: QueryParams,
  tenantId: string | undefined,
): Promise<Prisma.DispatchWhereInput | null> {
  const { dateFrom, dateTo } = params;
  // The zone does not change whether the input is usable, so check that first and skip the query otherwise.
  if (!buildZonedDateRange(dateFrom, dateTo, DEFAULT_TIMEZONE)) return null;

  // Depots are always read for the session's tenant; without a tenant nothing can match.
  const depots = tenantId
    ? await prisma.depot.findMany({
        where: { tenantId },
        select: { id: true, timezone: true },
      })
    : [];

  const idsByZone = new Map<string, string[]>();
  for (const depot of depots) {
    const ids = idsByZone.get(depot.timezone);
    if (ids) ids.push(depot.id);
    else idsByZone.set(depot.timezone, [depot.id]);
  }

  const branches: Prisma.DispatchWhereInput[] = [];
  for (const [timezone, ids] of idsByZone) {
    const range = buildZonedDateRange(dateFrom, dateTo, timezone);
    if (range) branches.push({ vehicle: { depotId: { in: ids } }, date: range });
  }
  return { OR: branches };
}

export async function buildDispatchWhere(
  params: QueryParams,
  scope: DispatchScope,
): Promise<Prisma.DispatchWhereInput> {
  const { vehiclePlate, driverName, routeName } = params;
  const depotIds = parseIdList(params.depotId as string | string[] | undefined);
  const dateWhere = await buildDispatchDateWhere(params, scope.tenantId);

  return {
    vehicle: {
      // The tenant condition always applies; the depot filter only narrows within the tenant.
      depot: {
        tenantId: scope.tenantId,
        ...(depotIds.length > 0 ? { id: { in: depotIds } } : {}),
      },
      ...(vehiclePlate ? { plate: { contains: vehiclePlate, mode: "insensitive" } } : {}),
    },
    ...(driverName ? { driver: { fullName: { contains: driverName, mode: "insensitive" } } } : {}),
    ...(routeName ? { route: { name: { contains: routeName, mode: "insensitive" } } } : {}),
    ...buildPrismaWhereParams(params, genericDispatchFilters),
    ...(dateWhere ? { AND: [dateWhere] } : {}),
    // DRIVER users see only their own dispatches. If there is no linked Driver record, an empty
    // string matches no records (undefined would cause the filter to be ignored and return everything).
    ...(scope.role === "DRIVER" ? { driverId: scope.driverId ?? "" } : {}),
  };
}

// `where` can be passed in by callers that already built it (the page also needs it for the count).
export async function getDispatchRows(
  params: QueryParams,
  scope: DispatchScope,
  page: { skip: number; take: number },
  where?: Prisma.DispatchWhereInput,
) {
  return prisma.dispatch.findMany({
    where: where ?? (await buildDispatchWhere(params, scope)),
    // The depot's name and time zone are shown next to the date (grid and export).
    include: {
      vehicle: { include: { depot: { select: { name: true, timezone: true } } } },
      driver: true,
      route: true,
    },
    orderBy: buildOrderBy(dispatchSortKeys, params.sortBy, params.sortOrder),
    skip: page.skip,
    take: page.take,
  });
}
