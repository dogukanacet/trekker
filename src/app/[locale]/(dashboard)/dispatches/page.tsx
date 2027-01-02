import { prisma } from "@/lib/prisma";
import DispatchGrid from "@/app/[locale]/(dashboard)/dispatches/DispatchGrid";
import { auth } from "@/lib/auth";
import { typography } from "@/lib/constants";
import { AddDispatchDialog } from "@/app/[locale]/(dashboard)/dispatches/AddDispatchDialog";
import { getTranslations } from "next-intl/server";
import { parsePagination } from "@/lib/pagination";
import { hasPermission } from "@/lib/permissions";
import {
  buildDispatchWhere,
  getDispatchRows,
  type DispatchFilterParams,
} from "@/app/[locale]/(dashboard)/dispatches/query";
import type { Driver, Depot } from "@/generated/prisma/client";
import { calculateRouteSummary } from "@/lib/route-distance";
import { suggestDurationMinutes } from "@/lib/dispatch-schedule";
import { ACTIVE_STATUSES, type BusySlot } from "@/lib/dispatch-rules";
import type { RouteOption, VehicleOption } from "@/app/[locale]/(dashboard)/dispatches/options";

const DispatchesPage = async ({
  searchParams,
}: {
  searchParams: Promise<
    DispatchFilterParams & {
      depotId?: string;
      vehiclePlate?: string;
      driverName?: string;
      routeName?: string;
      sortBy?: string;
      sortOrder?: string;
      page?: string;
      pageSize?: string;
    }
  >;
}) => {
  const session = await auth();
  const tenantId = session?.user?.tenantId;
  // An undefined tenantId would silently drop the tenant filter in the queries below.
  if (!tenantId) return null;

  const role = session?.user?.role;
  const scope = { tenantId, role, driverId: session?.user?.driverId };
  const canManage = hasPermission(role, "dispatches", "update");
  const canChangeStatus = hasPermission(role, "dispatches", "changeStatus");
  // The depot filter lists the tenant's depots, so only roles that may read depots get it.
  const canReadDepots = hasPermission(role, "depots", "read");

  const params = (await searchParams) as Record<string, string | undefined>;

  const { page, pageSize, skip, take } = parsePagination({
    page: params.page,
    pageSize: params.pageSize,
  });

  // Built once: the date filter reads the tenant's depots, and rows and count must use the same filter.
  const where = await buildDispatchWhere(params, scope);

  // Recently ended ones are included so that entering a slightly past time still shows conflicts.
  // The server checks every booking again, whatever the dialogs show.
  const busySince = new Date(Date.now() - 48 * 60 * 60 * 1000);

  const [vehicleList, driverList, routeList, depotList, dispatchList, totalCount, busySlots] =
    await Promise.all([
      canManage
        ? prisma.vehicle.findMany({
            where: { depot: { tenantId } },
            include: { depot: { select: { timezone: true } } },
          })
        : Promise.resolve<VehicleOption[]>([]),
      canManage
        ? prisma.driver.findMany({ where: { depot: { tenantId } } })
        : Promise.resolve<Driver[]>([]),
      canManage
        ? prisma.route.findMany({
            where: { depot: { tenantId } },
            include: { stops: { orderBy: { order: "asc" }, select: { lat: true, lng: true } } },
          })
        : Promise.resolve([]),
      canReadDepots
        ? prisma.depot.findMany({ where: { tenantId }, orderBy: { name: "asc" } })
        : Promise.resolve<Depot[]>([]),
      getDispatchRows(params, scope, { skip, take }, where),
      prisma.dispatch.count({ where }),
      canManage
        ? prisma.dispatch.findMany({
            where: {
              vehicle: { depot: { tenantId } },
              status: { in: [...ACTIVE_STATUSES] },
              plannedEnd: { gte: busySince },
            },
            select: { id: true, vehicleId: true, driverId: true, date: true, plannedEnd: true },
          })
        : Promise.resolve<BusySlot[]>([]),
    ]);
  const t = await getTranslations("Dispatches");

  // The dialogs only need each route's suggested duration, not its stops.
  const routeOptions: RouteOption[] = routeList.map(({ stops, ...route }) => ({
    ...route,
    suggestedMinutes: suggestDurationMinutes(
      calculateRouteSummary(stops)?.estimatedDurationMinutes ?? null,
      stops.length,
    ),
  }));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className={typography.pageTitle}>{t("title")}</h1>
          <p className={typography.secondary}>{t("subtitle")}</p>
        </div>
        {canManage && (
          <AddDispatchDialog
            vehicleList={vehicleList}
            driverList={driverList}
            routeList={routeOptions}
            busySlots={busySlots}
          />
        )}
      </div>

      <DispatchGrid
        vehicleList={vehicleList}
        driverList={driverList}
        routeList={routeOptions}
        busySlots={busySlots}
        depotList={depotList}
        dispatches={dispatchList}
        pagination={{ page, pageSize, totalCount }}
        canManage={canManage}
        canChangeStatus={canChangeStatus}
      />
    </div>
  );
};

export default DispatchesPage;
