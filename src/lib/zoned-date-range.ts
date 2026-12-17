import { getZonedDayStart } from "./depot-time";

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
// Dates outside this window are almost certainly typos or probes, and some would overflow the column.
const MIN_YEAR = 1900;
const MAX_YEAR = 2999;

export type CalendarDay = { year: number; month: number; day: number };
export type ZonedDateRange = { gte?: Date; lt?: Date; lte?: Date };

// A plain "YYYY-MM-DD" that names a real calendar day; anything else is null.
export function parseDateOnly(value: string | undefined): CalendarDay | null {
  if (!value) return null;
  const match = DATE_ONLY.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < MIN_YEAR || year > MAX_YEAR) return null;
  // Rejects days that do not exist, such as 31 February.
  const check = new Date(Date.UTC(year, month - 1, day));
  const isReal =
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day;
  return isReal ? { year, month, day } : null;
}

function parseInstant(value: string | undefined): Date | null {
  if (!value) return null;
  // Date-shaped values were already judged by parseDateOnly; engines disagree on impossible days.
  if (DATE_ONLY.test(value)) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const year = date.getUTCFullYear();
  return year >= MIN_YEAR && year <= MAX_YEAR ? date : null;
}

/**
 * Date-range filter evaluated on the calendar days of one time zone.
 * A plain date from is the start of that day in the zone, a plain date to includes that whole day
 * (an exclusive bound at the start of the next day). A value that already carries a time is used
 * as an exact instant. Unusable values are ignored; null means no usable bound at all.
 */
export function buildZonedDateRange(
  from: string | undefined,
  to: string | undefined,
  timezone: string,
): ZonedDateRange | null {
  const range: ZonedDateRange = {};

  const fromDay = parseDateOnly(from);
  if (fromDay) {
    range.gte = getZonedDayStart(timezone, fromDay.year, fromDay.month, fromDay.day);
  } else {
    const instant = parseInstant(from);
    if (instant) range.gte = instant;
  }

  const toDay = parseDateOnly(to);
  if (toDay) {
    range.lt = getZonedDayStart(timezone, toDay.year, toDay.month, toDay.day + 1);
  } else {
    const instant = parseInstant(to);
    if (instant) range.lte = instant;
  }

  return Object.keys(range).length > 0 ? range : null;
}
