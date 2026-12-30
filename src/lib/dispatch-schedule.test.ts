import { describe, expect, it } from "vitest";
import {
  formatDateTimeRangeInTimezone,
  parseZonedInputValue,
  toZonedInputValue,
} from "./depot-time";
import {
  addMinutesToInputValue,
  nextQuarterHour,
  parseSchedule,
  suggestDurationMinutes,
} from "./dispatch-schedule";

const ZONE = "Europe/Istanbul";

describe("datetime-local values", () => {
  it("are read as wall-clock time of the depot", () => {
    expect(parseZonedInputValue("2031-01-02T09:30", ZONE)?.toISOString()).toBe(
      "2031-01-02T06:30:00.000Z",
    );
    expect(parseZonedInputValue("2031-01-02T09:30", "America/New_York")?.toISOString()).toBe(
      "2031-01-02T14:30:00.000Z",
    );
  });

  it("survive a round trip", () => {
    const value = "2031-07-15T23:45";
    const instant = parseZonedInputValue(value, "Europe/Berlin");
    expect(instant && toZonedInputValue(instant, "Europe/Berlin")).toBe(value);
  });

  it("reject impossible and malformed values", () => {
    for (const value of ["", "2031-02-30T10:00", "2031-01-02T24:00", "2031-01-02", "soon"]) {
      expect(parseZonedInputValue(value, ZONE), value).toBeNull();
    }
  });

  it("move a time skipped by DST forward", () => {
    // Berlin jumps from 02:00 to 03:00 on 2031-03-30.
    const instant = parseZonedInputValue("2031-03-30T02:30", "Europe/Berlin");
    expect(instant && toZonedInputValue(instant, "Europe/Berlin")).toBe("2031-03-30T03:30");
  });

  it("add real elapsed time across a DST change", () => {
    expect(addMinutesToInputValue("2031-03-30T01:00", 120, "Europe/Berlin")).toBe(
      "2031-03-30T04:00",
    );
  });
});

describe("parseSchedule", () => {
  const schedule = (start: string, end: string) => parseSchedule({ start, end }, ZONE);

  it("accepts an end after the start", () => {
    expect(schedule("2031-01-02T09:00", "2031-01-02T11:00").ok).toBe(true);
  });

  it("requires both values", () => {
    expect(schedule("2031-01-02T09:00", "")).toEqual({ ok: false, error: "scheduleRequired" });
  });

  it("rejects an end that is not after the start", () => {
    expect(schedule("2031-01-02T09:00", "2031-01-02T09:00")).toEqual({
      ok: false,
      error: "scheduleEndBeforeStart",
    });
  });

  it("rejects a dispatch longer than 48 hours", () => {
    expect(schedule("2031-01-02T09:00", "2031-01-04T09:01")).toEqual({
      ok: false,
      error: "scheduleTooLong",
    });
  });

  it("keeps the stored instants when the form values are unchanged", () => {
    const current = {
      date: new Date("2031-01-02T06:00:42.123Z"),
      plannedEnd: new Date("2031-01-02T08:00:42.123Z"),
    };
    const result = parseSchedule(
      { start: "2031-01-02T09:00", end: "2031-01-02T11:00" },
      ZONE,
      current,
    );
    expect(result).toEqual({ ok: true, ...current });
  });
});

describe("suggestions", () => {
  it("add stop handling time and round up to a quarter hour", () => {
    expect(suggestDurationMinutes(50, 3)).toBe(105);
    expect(suggestDurationMinutes(null, 1)).toBe(120);
  });

  it("start at the next quarter hour", () => {
    expect(nextQuarterHour(new Date("2031-01-02T09:01:00Z")).toISOString()).toBe(
      "2031-01-02T09:15:00.000Z",
    );
  });

  it("prints a same-day range with the date once", () => {
    const text = formatDateTimeRangeInTimezone(
      new Date("2031-01-02T06:00:00Z"),
      new Date("2031-01-02T08:00:00Z"),
      ZONE,
      "en",
    );
    expect(text.match(/01\/02\/2031/g)).toHaveLength(1);
  });
});
