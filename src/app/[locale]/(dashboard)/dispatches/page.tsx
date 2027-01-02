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
import type { Depot } from "@/generated/prisma/client";
import {
  getDispatchDialogData,
  type DispatchDialogData,
} from "@/app/[locale]/(dashboard)/dispatches/dialog-data";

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

  const noDialogData: DispatchDialogData = {
    vehicleList: [],
    driverList: [],
    routeList: [],
    busySlots: [],
  };

  const [dialogData, depotList, dispatchList, totalCount] = await Promise.all([
    canManage ? getDispatchDialogData(tenantId) : noDialogData,
    canReadDepots
      ? prisma.depot.findMany({ where: { tenantId }, orderBy: { name: "asc" } })
      : Promise.resolve<Depot[]>([]),
    getDispatchRows(params, scope, { skip, take }, where),
    prisma.dispatch.count({ where }),
  ]);
  const { vehicleList, driverList, routeList, busySlots } = dialogData;
  const t = await getTranslations("Dispatches");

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
            routeList={routeList}
            busySlots={busySlots}
          />
        )}
      </div>

      <DispatchGrid
        vehicleList={vehicleList}
        driverList={driverList}
        routeList={routeList}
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
