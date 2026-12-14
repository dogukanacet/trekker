const MS_PER_DAY = 24 * 60 * 60 * 1000;

// Calendar dates (insurance, inspection and licence expiry) carry no time of day. They are stored as
// UTC midnight, so they must be formatted in UTC: the viewer's zone would show the previous day west of UTC.
export function formatCalendarDate(value: Date | string, locale?: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

// Value for <input type="date">: the stored day as YYYY-MM-DD, in UTC like the formatter above.
export function toDateInputValue(value: Date | string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

// The calendar day of an instant in the given time zone, as a UTC-midnight Date,
// so it can be compared directly with stored calendar dates.
export function getCalendarToday(timezone: string, now: Date = new Date()): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return new Date(Date.UTC(read("year"), read("month") - 1, read("day")));
}

// Whole calendar days from `today` (see getCalendarToday) to a stored calendar date; negative when past.
export function daysBetweenCalendarDates(target: Date | string, today: Date): number {
  return Math.round((new Date(target).getTime() - today.getTime()) / MS_PER_DAY);
}
