import { prisma } from "@/lib/prisma";
import { Link } from "@/i18n/navigation";
import { getTranslations } from "next-intl/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Truck, Users, Route as RouteIcon, ClipboardList } from "lucide-react";
import { typography } from "@/lib/constants";
import { RenewalRow } from "@/app/[locale]/(dashboard)/RenewalRow";
import type { RoleViewProps } from "@/lib/role-views";
import type { Vehicle, Driver } from "@/generated/prisma/client";
import { TodaysDispatchesCard } from "@/app/[locale]/(dashboard)/TodaysDispatchesCard";
import { dispatchDayWhere } from "@/lib/dispatch-day";
import { daysBetweenCalendarDates, getCalendarToday } from "@/lib/calendar-date";
import { DEFAULT_TIMEZONE } from "@/lib/depot-time";

const RENEWAL_WINDOW_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

type RenewalEntry =
  | {
      kind: "vehicle";
      id: string;
      vehicle: Vehicle;
      renewalType: "insurance" | "inspection";
      date: Date;
      daysLeft: number;
    }
  | { kind: "driver"; id: string; driver: Driver; date: Date; daysLeft: number };

export async function AdminDashboard({ session }: RoleViewProps) {
  const t = await getTranslations("Dashboard");
  const tenantId = session?.user?.tenantId;
  // An undefined tenantId would silently drop the tenant filter in Prisma and count every tenant.
  if (!tenantId) return null;

  const vehicleCount = await prisma.vehicle.count({ where: { depot: { tenantId } } });
  const driverCount = await prisma.driver.count({ where: { depot: { tenantId } } });
  const routeCount = await prisma.route.count({ where: { depot: { tenantId } } });

  // "Today" for dispatches is evaluated in each depot's time zone.
  const dispatchCount = await prisma.dispatch.count({
    where: await dispatchDayWhere(tenantId, "today"),
  });

  // Renewal dates are calendar days stored as UTC midnight. The queries fetch a window that is one day
  // wider on both sides (depot days differ from the UTC day by less than that); the exact window
  // is applied below, per depot, against that depot's calendar day.
  const now = new Date();
  const utcToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const queryStart = new Date(utcToday.getTime() - DAY_MS);
  const queryEnd = new Date(utcToday.getTime() + (RENEWAL_WINDOW_DAYS + 1) * DAY_MS);

  const [vehiclesWithExpiry, driversWithExpiry, depotList] = await Promise.all([
    prisma.vehicle.findMany({
      where: {
        depot: { tenantId },
        OR: [
          { insuranceUntil: { gte: queryStart, lte: queryEnd } },
          { inspectionUntil: { gte: queryStart, lte: queryEnd } },
        ],
      },
    }),
    prisma.driver.findMany({
      where: {
        depot: { tenantId },
        licenseUntil: { gte: queryStart, lte: queryEnd },
      },
    }),
    prisma.depot.findMany({ where: { tenantId } }),
  ]);

  const todayByDepot = new Map(
    depotList.map((depot) => [depot.id, getCalendarToday(depot.timezone, now)]),
  );
  const fallbackToday = getCalendarToday(DEFAULT_TIMEZONE, now);
  const daysLeftFor = (depotId: string, date: Date) =>
    daysBetweenCalendarDates(date, todayByDepot.get(depotId) ?? fallbackToday);
  const isInWindow = (daysLeft: number) => daysLeft >= 0 && daysLeft <= RENEWAL_WINDOW_DAYS;

  const renewals: RenewalEntry[] = [];
  for (const vehicle of vehiclesWithExpiry) {
    const candidates = [
      { renewalType: "insurance" as const, date: vehicle.insuranceUntil },
      { renewalType: "inspection" as const, date: vehicle.inspectionUntil },
    ];
    for (const { renewalType, date } of candidates) {
      if (!date) continue;
      const daysLeft = daysLeftFor(vehicle.depotId, date);
      if (!isInWindow(daysLeft)) continue;
      renewals.push({
        kind: "vehicle",
        id: `${vehicle.id}-${renewalType}`,
        vehicle,
        renewalType,
        date,
        daysLeft,
      });
    }
  }
  for (const driver of driversWithExpiry) {
    const daysLeft = daysLeftFor(driver.depotId, driver.licenseUntil);
    if (!isInWindow(daysLeft)) continue;
    renewals.push({
      kind: "driver",
      id: `${driver.id}-license`,
      driver,
      date: driver.licenseUntil,
      daysLeft,
    });
  }
  renewals.sort((a, b) => a.daysLeft - b.daysLeft || a.date.getTime() - b.date.getTime());

  const cards = [
    { label: t("vehicles"), count: vehicleCount, href: "/vehicles", icon: Truck },
    { label: t("drivers"), count: driverCount, href: "/drivers", icon: Users },
    { label: t("routes"), count: routeCount, href: "/routes", icon: RouteIcon },
    {
      label: t("todaysDispatches"),
      count: dispatchCount,
      href: "/dispatches",
      icon: ClipboardList,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className={typography.pageTitle}>{t("title")}</h1>
        <p className={typography.secondary}>{t("subtitle")}</p>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Link key={card.href} href={card.href}>
              <Card className="transition hover:shadow-md hover:border-primary/30">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className={typography.secondary}>{card.label}</CardTitle>
                  <Icon className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold">{card.count}</p>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>
      <TodaysDispatchesCard tenantId={tenantId} />
      <Card>
        <CardHeader>
          <CardTitle className={typography.sectionTitle}>{t("upcomingRenewals")}</CardTitle>
        </CardHeader>
        <CardContent>
          {renewals.length === 0 ? (
            <p className={typography.secondary}>{t("noUpcomingRenewals")}</p>
          ) : (
            <ul className="divide-y">
              {renewals
                .slice(0, 10)
                .map((item) =>
                  item.kind === "vehicle" ? (
                    <RenewalRow
                      key={item.id}
                      kind="vehicle"
                      vehicle={item.vehicle}
                      depotList={depotList}
                      renewalType={item.renewalType}
                      date={item.date}
                      daysLeft={item.daysLeft}
                    />
                  ) : (
                    <RenewalRow
                      key={item.id}
                      kind="driver"
                      driver={item.driver}
                      depotList={depotList}
                      date={item.date}
                      daysLeft={item.daysLeft}
                    />
                  ),
                )}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
