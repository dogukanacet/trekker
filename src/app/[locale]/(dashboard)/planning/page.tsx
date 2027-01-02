import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/permissions";
import { typography } from "@/lib/constants";
import { formatTimeRangeInTimezone } from "@/lib/depot-time";
import { dayFromKey, parseWeekParam, todayKey, weekDays, weekRange } from "@/lib/planning-week";
import { getDispatchDialogData } from "@/app/[locale]/(dashboard)/dispatches/dialog-data";
import { PlanningBoard } from "@/app/[locale]/(dashboard)/planning/PlanningBoard";

const PlanningPage = async ({
  searchParams,
}: {
  searchParams: Promise<{ depot?: string; week?: string; view?: string }>;
}) => {
  const session = await auth();
  const tenantId = session?.user?.tenantId;
  if (!tenantId) return null;
  // Planning is for people who can change dispatches; drivers have their own dashboard.
  if (!hasPermission(session.user.role, "dispatches", "update")) {
    redirect(`/${await getLocale()}`);
  }

  const params = await searchParams;
  const t = await getTranslations("Planning");
  const depotList = await prisma.depot.findMany({
    where: { tenantId },
    select: { id: true, name: true, timezone: true },
    orderBy: { name: "asc" },
  });
  // Only an id from this list is used, so a foreign id in the URL just shows the first depot.
  const depot = depotList.find((item) => item.id === params.depot) ?? depotList[0];

  const header = (
    <div>
      <h1 className={typography.pageTitle}>{t("title")}</h1>
      <p className={typography.secondary}>{t("subtitle")}</p>
    </div>
  );
  if (!depot) {
    return (
      <div className="space-y-6">
        {header}
        <p className={typography.secondary}>{t("noDepot")}</p>
      </div>
    );
  }

  const week = parseWeekParam(params.week, depot.timezone);
  const range = weekRange(week, depot.timezone);

  const [dialogData, dispatches] = await Promise.all([
    getDispatchDialogData(tenantId),
    prisma.dispatch.findMany({
      where: {
        vehicle: { depotId: depot.id, depot: { tenantId } },
        status: { not: "CANCELLED" },
        date: { lt: range.lt },
        plannedEnd: { gt: range.gte },
      },
      include: {
        vehicle: { select: { plate: true } },
        driver: { select: { fullName: true } },
        route: { select: { name: true } },
      },
      orderBy: { date: "asc" },
    }),
  ]);

  // Formatted here and passed as text: Node and the browser can format the same instant slightly
  // differently, which would fail hydration.
  const locale = await getLocale();
  const dayFormat = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
  });

  return (
    <div className="space-y-6">
      {header}
      <PlanningBoard
        {...dialogData}
        dispatches={dispatches.map((dispatch) => ({
          ...dispatch,
          timeLabel: formatTimeRangeInTimezone(
            dispatch.date,
            dispatch.plannedEnd,
            depot.timezone,
            locale,
          ),
        }))}
        depotList={depotList}
        depot={depot}
        week={week}
        days={weekDays(week).map((key) => ({ key, label: dayFormat.format(dayFromKey(key)) }))}
        today={todayKey(depot.timezone)}
        view={params.view === "vehicle" ? "vehicle" : "driver"}
      />
    </div>
  );
};

export default PlanningPage;
