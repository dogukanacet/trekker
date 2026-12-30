import { parseZonedInputValue, toZonedInputValue } from "./depot-time";

export const DEFAULT_DURATION_MINUTES = 120;
export const MAX_DURATION_HOURS = 48;
const MINUTES_PER_STOP = 15;
const STEP_MINUTES = 15;
const MINUTE_MS = 60_000;

// Driving time plus handling time at each stop, rounded up to a quarter hour.
export function suggestDurationMinutes(driveMinutes: number | null, stopCount: number): number {
  if (driveMinutes === null) return DEFAULT_DURATION_MINUTES;
  const total = driveMinutes + stopCount * MINUTES_PER_STOP;
  return Math.ceil(total / STEP_MINUTES) * STEP_MINUTES;
}

// The next quarter hour, the initial planned start of a new dispatch.
export function nextQuarterHour(now: Date = new Date()): Date {
  const step = STEP_MINUTES * MINUTE_MS;
  return new Date(Math.ceil(now.getTime() / step) * step);
}

// Moves a datetime-local value by real elapsed minutes, so DST changes are respected.
export function addMinutesToInputValue(value: string, minutes: number, timezone: string): string {
  const start = parseZonedInputValue(value, timezone);
  if (!start) return "";
  return toZonedInputValue(new Date(start.getTime() + minutes * MINUTE_MS), timezone);
}

export type ScheduleError = "scheduleRequired" | "scheduleEndBeforeStart" | "scheduleTooLong";

export type ScheduleResult =
  { ok: true; date: Date; plannedEnd: Date } | { ok: false; error: ScheduleError };

/**
 * Turns the two form values (wall-clock time of the depot) into instants.
 * A value that still shows the stored instant keeps that instant, so saving an edit form without
 * touching the times changes nothing (no lost seconds, no jump in a repeated DST hour).
 */
export function parseSchedule(
  input: { start: string; end: string },
  timezone: string,
  current?: { date: Date; plannedEnd: Date },
): ScheduleResult {
  const resolve = (value: string, stored: Date | undefined) =>
    stored && toZonedInputValue(stored, timezone) === value
      ? stored
      : parseZonedInputValue(value, timezone);

  const date = resolve(input.start, current?.date);
  const plannedEnd = resolve(input.end, current?.plannedEnd);
  if (!date || !plannedEnd) return { ok: false, error: "scheduleRequired" };

  const durationMs = plannedEnd.getTime() - date.getTime();
  if (durationMs <= 0) return { ok: false, error: "scheduleEndBeforeStart" };
  if (durationMs > MAX_DURATION_HOURS * 60 * MINUTE_MS) {
    return { ok: false, error: "scheduleTooLong" };
  }
  return { ok: true, date, plannedEnd };
}
