import { DispatchStatus, type Prisma, type Role } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { buildOrderBy } from "@/lib/build-order-by";
import {
  buildPrismaWhereParams,
  type FilterFieldConfig,
  type SearchParamsFromFilters,
} from "@/lib/build-prisma-where";

export const dispatchFilters = [
  // Only real statuses reach Prisma: a hand-edited URL with an unknown value would otherwise throw.
  { key: "status", field: "status", type: "in", allowed: Object.values(DispatchStatus) },
  // The dispatch date is a timestamp, so a plain end date includes that whole day.
  { key: "date", field: "date", type: "dateRange", instant: true },
] as const satisfies FilterFieldConfig[];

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

export function buildDispatchWhere(
  params: QueryParams,
  scope: DispatchScope,
): Prisma.DispatchWhereInput {
  const { vehiclePlate, driverName, routeName } = params;
  const depotIds = parseIdList(params.depotId as string | string[] | undefined);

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
    ...buildPrismaWhereParams(params, dispatchFilters),
    // DRIVER users see only their own dispatches. If there is no linked Driver record, an empty
    // string matches no records (undefined would cause the filter to be ignored and return everything).
    ...(scope.role === "DRIVER" ? { driverId: scope.driverId ?? "" } : {}),
  };
}

export function getDispatchRows(
  params: QueryParams,
  scope: DispatchScope,
  page: { skip: number; take: number },
) {
  return prisma.dispatch.findMany({
    where: buildDispatchWhere(params, scope),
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
