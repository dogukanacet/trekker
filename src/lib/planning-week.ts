import { getCalendarToday } from "./calendar-date";
import { getDayRange } from "./depot-time";
import { lastDayOf, type TimeWindow } from "./dispatch-rules";

// The planning board works on calendar days of one depot. A day is a "YYYY-MM-DD" key, which sorts
// and compares as a string; arithmetic happens in UTC, where every day has 24 hours.

const DAY_MS = 24 * 60 * 60 * 1000;

export const toDayKey = (day: Date): string => day.toISOString().slice(0, 10);

export const dayFromKey = (key: string): Date => new Date(`${key}T00:00:00Z`);

export const addDays = (key: string, days: number): string =>
  toDayKey(new Date(dayFromKey(key).getTime() + days * DAY_MS));

export const mondayOf = (key: string): string =>
  addDays(key, -((dayFromKey(key).getUTCDay() + 6) % 7));

export const todayKey = (timezone: string, now: Date = new Date()): string =>
  toDayKey(getCalendarToday(timezone, now));

// The Monday of the requested week; anything that is not a sensible date means the current week.
export function parseWeekParam(
  value: string | undefined,
  timezone: string,
  now: Date = new Date(),
): string {
  const isDay =
    !!value &&
    /^(19|2\d)\d{2}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(dayFromKey(value).getTime()) &&
    toDayKey(dayFromKey(value)) === value;
  return mondayOf(isDay ? value : todayKey(timezone, now));
}

export const weekDays = (monday: string): string[] =>
  Array.from({ length: 7 }, (_, index) => addDays(monday, index));

// Instants from Monday 00:00 to the following Monday 00:00 on the depot's clock.
export function weekRange(monday: string, timezone: string): { gte: Date; lt: Date } {
  return {
    gte: getDayRange(timezone, dayFromKey(monday)).start,
    lt: getDayRange(timezone, dayFromKey(addDays(monday, 7))).start,
  };
}

// Every day of the week the dispatch touches; ending exactly at midnight does not count as that day.
export function daysOfDispatch(window: TimeWindow, days: string[], timezone: string): string[] {
  const first = todayKey(timezone, window.date);
  const last = toDayKey(lastDayOf(window.plannedEnd, timezone));
  return days.filter((day) => day >= first && day <= last);
}
