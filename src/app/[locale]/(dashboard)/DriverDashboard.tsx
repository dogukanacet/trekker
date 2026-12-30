import { prisma } from "@/lib/prisma";
import { Link } from "@/i18n/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { typography } from "@/lib/constants";
import { dispatchStatusColors } from "@/lib/status-colors";
import { ClipboardList, ShieldAlert } from "lucide-react";
import type { DispatchStatus } from "@/generated/prisma/client";
import type { RoleViewProps } from "@/lib/role-views";
import { DispatchStatusButton } from "@/app/[locale]/(dashboard)/dispatches/DispatchStatusButton";
import { LiveDispatchUpdates } from "@/components/live-dispatch-updates";
import { dispatchDayWhere } from "@/lib/dispatch-day";
import {
  DEFAULT_TIMEZONE,
  formatDateTimeRangeInTimezone,
  formatTimeRangeInTimezone,
} from "@/lib/depot-time";
import { daysBetweenCalendarDates, getCalendarToday } from "@/lib/calendar-date";

const RENEWAL_WINDOW_DAYS = 30;

export async function DriverDashboard({ session }: RoleViewProps) {
  const driverId = session?.user?.driverId ?? null;
  const tenantId = session?.user?.tenantId;
  const locale = await getLocale();
  const t = await getTranslations("Dashboard");
  const dt = await getTranslations("Dispatches");

  if (!driverId || !tenantId) {
    return (
      <div className="space-y-6">
        <h1 className={typography.pageTitle}>{t("title")}</h1>
        <Card>
          <CardContent className="pt-6">
            <p className={typography.secondary}>{t("noDriverLinked")}</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const statusLabels: Record<DispatchStatus, string> = {
    PLANNED: dt("planned"),
    IN_PROGRESS: dt("inProgress"),
    COMPLETED: dt("completed"),
    CANCELLED: dt("cancelled"),
  };

  // "Today" and "upcoming" are evaluated in the time zone of each dispatch's depot.
  const depotZone = { select: { timezone: true } };
  const [driver, todaysDispatches, upcomingDispatches] = await Promise.all([
    prisma.driver.findUnique({ where: { id: driverId }, include: { depot: depotZone } }),
    prisma.dispatch.findMany({
      where: { AND: [await dispatchDayWhere(tenantId, "today"), { driverId }] },
      include: { vehicle: { include: { depot: depotZone } }, route: true },
      orderBy: { date: "asc" },
    }),
    prisma.dispatch.findMany({
      where: { AND: [await dispatchDayWhere(tenantId, "upcoming"), { driverId }] },
      include: { vehicle: { include: { depot: depotZone } }, route: true },
      orderBy: { date: "asc" },
      take: 5,
    }),
  ]);

  // The licence expiry is a calendar day (stored as UTC midnight); "today" is the driver's depot day.
  const licenseDaysLeft = driver?.licenseUntil
    ? daysBetweenCalendarDates(
        driver.licenseUntil,
        getCalendarToday(driver.depot.timezone ?? DEFAULT_TIMEZONE),
      )
    : null;
  const licenseNeedsRenewal =
    licenseDaysLeft !== null && licenseDaysLeft >= 0 && licenseDaysLeft <= RENEWAL_WINDOW_DAYS;

  return (
    <div className="space-y-6">
      <LiveDispatchUpdates />
      <div>
        <h1 className={typography.pageTitle}>
          {t("welcomeDriver", { name: driver?.fullName ?? "" })}
        </h1>
        <p className={typography.secondary}>{t("subtitle")}</p>
      </div>

      {licenseNeedsRenewal && licenseDaysLeft !== null && (
        <Card className="border-destructive/40">
          <CardContent className="pt-6 flex items-center gap-3">
            <ShieldAlert className="h-5 w-5 text-destructive" />
            <p className="text-sm">{t("licenseExpiresIn", { days: licenseDaysLeft })}</p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className={typography.sectionTitle}>{t("todaysDispatchesTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          {todaysDispatches.length === 0 ? (
            <p className={typography.secondary}>{t("noDispatchesToday")}</p>
          ) : (
            <ul className="divide-y">
              {todaysDispatches.map((dispatch) => (
                <li key={dispatch.id} className="flex items-center justify-between py-2">
                  <div className="flex items-center gap-2">
                    <ClipboardList className="h-4 w-4 text-muted-foreground" />
                    <div>
                      <p className="text-sm font-medium">{dispatch.route?.name}</p>
                      <p className={typography.secondary}>
                        {formatTimeRangeInTimezone(
                          dispatch.date,
                          dispatch.plannedEnd,
                          dispatch.vehicle.depot.timezone,
                          locale,
                        )}{" "}
                        · {dispatch.vehicle.plate}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${dispatchStatusColors[dispatch.status]}`}
                    >
                      {statusLabels[dispatch.status]}
                    </span>
                    <DispatchStatusButton dispatchId={dispatch.id} status={dispatch.status} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className={typography.sectionTitle}>{t("upcomingDispatchesTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          {upcomingDispatches.length === 0 ? (
            <p className={typography.secondary}>{t("noUpcomingDispatches")}</p>
          ) : (
            <ul className="divide-y">
              {upcomingDispatches.map((dispatch) => (
                <li key={dispatch.id} className="flex items-center justify-between py-2">
                  <div className="flex items-center gap-2">
                    <ClipboardList className="h-4 w-4 text-muted-foreground" />
                    <div>
                      <p className="text-sm font-medium">{dispatch.route?.name}</p>
                      <p className={typography.secondary}>
                        {dispatch.vehicle.plate} —{" "}
                        {formatDateTimeRangeInTimezone(
                          dispatch.date,
                          dispatch.plannedEnd,
                          dispatch.vehicle.depot.timezone,
                          locale,
                        )}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${dispatchStatusColors[dispatch.status]}`}
                  >
                    {statusLabels[dispatch.status]}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <div className="text-right">
        <Link href="/dispatches" className="text-sm text-primary hover:underline">
          {t("viewAllDispatches")}
        </Link>
      </div>
    </div>
  );
}
