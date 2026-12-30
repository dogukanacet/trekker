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

// UTC instant of a local wall-clock time, given as minutes after 00:00 of the calendar day.
// `day` may overflow (32 = next month). The second pass corrects the guess when a DST change lies
// between the guess and the result. A time that does not exist (skipped by DST) resolves forward.
function localTimeUtc(
  year: number,
  month: number,
  day: number,
  minutes: number,
  timezone: string,
): number {
  const guess = Date.UTC(year, month - 1, day, 0, minutes);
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
  return new Date(localTimeUtc(year, month, day, 0, timezone));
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

// The value format of <input type="datetime-local">, with a four digit year.
const INPUT_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/**
 * Reads a datetime-local value as wall-clock time in the given time zone.
 * Returns null for anything that is not a real date and time (e.g. "2031-02-30T10:00").
 */
export function parseZonedInputValue(value: string, timezone: string): Date | null {
  const match = INPUT_PATTERN.exec(value);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
    number,
  ];
  // Date.UTC rolls overflowing values over, so a round trip reveals impossible ones.
  const check = new Date(Date.UTC(year, month - 1, day, hour, minute));
  if (check.toISOString().slice(0, 16) !== value) return null;
  return new Date(localTimeUtc(year, month, day, hour * 60 + minute, timezone));
}

// The datetime-local value that shows the instant on the wall clock of the time zone.
export function toZonedInputValue(date: Date, timezone: string): string {
  const p = getZonedParts(date.getTime(), timezone);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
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

// "start – end" on the wall clock of the time zone; parts shared by both ends are printed once.
export function formatDateTimeRangeInTimezone(
  start: Date,
  end: Date,
  timezone: string,
  locale: string,
): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  }).formatRange(start, end);
}

export function formatTimeRangeInTimezone(
  start: Date,
  end: Date,
  timezone: string,
  locale: string,
): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
  }).formatRange(start, end);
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
