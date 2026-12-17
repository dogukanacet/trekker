import type { Prisma } from "@/generated/prisma/client";

export const DEFAULT_TIMEZONE = "Europe/Istanbul";

// IANA names only (Area/Location, UTC, Etc/GMT+3); offsets like "+03:00" are rejected on purpose.
const TIMEZONE_PATTERN = /^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+){0,2}$/;

export function isValidTimezone(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 64 || !TIMEZONE_PATTERN.test(value)) {
    return false;
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function getFormatter(timezone: string) {
  let formatter = formatters.get(timezone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    formatters.set(timezone, formatter);
  }
  return formatter;
}

// Wall-clock fields of an instant as seen in the given time zone.
function getZonedParts(utcMs: number, timezone: string) {
  const parts = getFormatter(timezone).formatToParts(new Date(utcMs));
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return {
    year: read("year"),
    month: read("month"),
    day: read("day"),
    hour: read("hour") % 24,
    minute: read("minute"),
    second: read("second"),
  };
}

// Offset of the time zone from UTC at the given instant, in milliseconds.
function offsetMs(utcMs: number, timezone: string): number {
  const p = getZonedParts(utcMs, timezone);
  const asIfUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asIfUtc - Math.floor(utcMs / 1000) * 1000;
}

// UTC instant of 00:00 local time on the given calendar day. `day` may overflow (32 = next month).
// The second pass corrects the guess when a DST change lies between the guess and the result.
// A midnight that does not exist (a few zones skip 00:00 on DST days) resolves to the next valid instant.
function localMidnightUtc(year: number, month: number, day: number, timezone: string): number {
  const guess = Date.UTC(year, month - 1, day);
  const first = offsetMs(guess, timezone);
  const candidate = guess - first;
  const second = offsetMs(candidate, timezone);
  return first === second ? candidate : guess - second;
}

/**
 * The UTC instant at which the given calendar day starts in the time zone. `month` is 1-12 and
 * `day` may overflow (32 = the first of the next month), so "the day after" is simply day + 1.
 */
export function getZonedDayStart(timezone: string, year: number, month: number, day: number): Date {
  return new Date(localMidnightUtc(year, month, day, timezone));
}

/**
 * Start (inclusive) and end (exclusive) of a local calendar day in the given time zone.
 * `dayOffset` shifts the day (1 = tomorrow). The range is 23 or 25 hours long on DST change days.
 */
export function getDayRange(
  timezone: string,
  now: Date = new Date(),
  dayOffset = 0,
): { start: Date; end: Date } {
  const { year, month, day } = getZonedParts(now.getTime(), timezone);
  return {
    start: getZonedDayStart(timezone, year, month, day + dayOffset),
    end: getZonedDayStart(timezone, year, month, day + dayOffset + 1),
  };
}

export function formatDateInTimezone(date: Date, timezone: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

// Date, time and a short zone name (e.g. "GMT+3") on the wall clock of the given time zone.
// The hour cycle (12/24h) follows the locale; the zone name makes the time unambiguous for the reader.
export function formatDateTimeInTimezone(date: Date, timezone: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(date);
}

export type DepotZone = { id: string; timezone: string };
export type DispatchDayRange = "today" | "upcoming";

/**
 * Prisma filter for dispatches whose date falls on "today" (or after today) in the time zone of
 * the depot their vehicle belongs to. Depots sharing a zone share one branch of the OR.
 * With no depots the OR is empty, which matches nothing (fails closed).
 */
export function buildDispatchDayFilter(
  depots: DepotZone[],
  range: DispatchDayRange,
  now: Date = new Date(),
): Prisma.DispatchWhereInput {
  const idsByZone = new Map<string, string[]>();
  for (const depot of depots) {
    const ids = idsByZone.get(depot.timezone);
    if (ids) ids.push(depot.id);
    else idsByZone.set(depot.timezone, [depot.id]);
  }

  return {
    OR: [...idsByZone].map(([timezone, ids]) => {
      const { start, end } = getDayRange(timezone, now);
      return {
        vehicle: { depotId: { in: ids } },
        date: range === "today" ? { gte: start, lt: end } : { gte: end },
      };
    }),
  };
}
