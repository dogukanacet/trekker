import { describe, expect, it } from "vitest";
import {
  buildDispatchDayFilter,
  formatDateTimeInTimezone,
  getDayRange,
  getZonedDayStart,
  isValidTimezone,
} from "./depot-time";

const iso = (date: Date) => date.toISOString();

describe("getDayRange", () => {
  it("uses the local day, not the UTC day, just after local midnight", () => {
    // 01:30 on Dec 9 in Istanbul is still Dec 8 in UTC.
    const { start, end } = getDayRange("Europe/Istanbul", new Date("2026-12-08T22:30:00Z"));
    expect(iso(start)).toBe("2026-12-08T21:00:00.000Z");
    expect(iso(end)).toBe("2026-12-09T21:00:00.000Z");
  });

  it("stays on the previous local day until local midnight", () => {
    const { start, end } = getDayRange("Europe/Istanbul", new Date("2026-12-08T20:59:00Z"));
    expect(iso(start)).toBe("2026-12-07T21:00:00.000Z");
    expect(iso(end)).toBe("2026-12-08T21:00:00.000Z");
  });

  it("supports a day offset", () => {
    const { start, end } = getDayRange("Europe/Istanbul", new Date("2026-12-09T12:00:00Z"), 1);
    expect(iso(start)).toBe("2026-12-09T21:00:00.000Z");
    expect(iso(end)).toBe("2026-12-10T21:00:00.000Z");
  });

  it("handles half-hour offsets", () => {
    const { start } = getDayRange("Asia/Kolkata", new Date("2026-12-09T12:00:00Z"));
    expect(iso(start)).toBe("2026-12-08T18:30:00.000Z");
  });

  it("is 23 hours long when clocks go forward", () => {
    const { start, end } = getDayRange("Europe/Berlin", new Date("2026-03-29T12:00:00Z"));
    expect(iso(start)).toBe("2026-03-28T23:00:00.000Z");
    expect(iso(end)).toBe("2026-03-29T22:00:00.000Z");
  });

  it("is 25 hours long when clocks go back", () => {
    const { start, end } = getDayRange("Europe/Berlin", new Date("2026-10-25T12:00:00Z"));
    expect(iso(start)).toBe("2026-10-24T22:00:00.000Z");
    expect(iso(end)).toBe("2026-10-25T23:00:00.000Z");
  });
});

describe("getZonedDayStart", () => {
  it("returns the instant a named calendar day starts in the zone", () => {
    expect(iso(getZonedDayStart("Europe/Istanbul", 2031, 1, 2))).toBe("2031-01-01T21:00:00.000Z");
    expect(iso(getZonedDayStart("America/New_York", 2031, 1, 2))).toBe("2031-01-02T05:00:00.000Z");
  });

  it("lets the day overflow into the next month", () => {
    // Day 32 of January is 1 February.
    expect(iso(getZonedDayStart("Europe/Istanbul", 2031, 1, 32))).toBe("2031-01-31T21:00:00.000Z");
  });

  it("follows DST: the last Sunday of March 2031 starts at 23:00 UTC and the next day at 22:00 UTC", () => {
    expect(iso(getZonedDayStart("Europe/Berlin", 2031, 3, 30))).toBe("2031-03-29T23:00:00.000Z");
    expect(iso(getZonedDayStart("Europe/Berlin", 2031, 3, 31))).toBe("2031-03-30T22:00:00.000Z");
  });
});

describe("formatDateTimeInTimezone", () => {
  // 22:30 UTC on Dec 8 is already 01:30 on Dec 9 in Istanbul (UTC+3).
  const instant = new Date("2026-12-08T22:30:00Z");

  it("shows the wall-clock date and time of the given zone", () => {
    const istanbul = formatDateTimeInTimezone(instant, "Europe/Istanbul", "en-GB");
    expect(istanbul).toContain("09/12/2026");
    expect(istanbul).toContain("01:30");

    const utc = formatDateTimeInTimezone(instant, "UTC", "en-GB");
    expect(utc).toContain("08/12/2026");
    expect(utc).toContain("22:30");
  });

  it("differs between depots in different zones for the same instant", () => {
    expect(formatDateTimeInTimezone(instant, "America/New_York", "en-GB")).toContain("17:30");
  });

  it("appends a short zone name so the time is unambiguous", () => {
    expect(formatDateTimeInTimezone(instant, "Europe/Istanbul", "en-GB")).toMatch(/(GMT|UTC)\+3/);
    expect(formatDateTimeInTimezone(instant, "Europe/Istanbul", "tr")).toMatch(/(GMT|UTC)\+3/);
  });
});

describe("isValidTimezone", () => {
  it("accepts IANA names", () => {
    for (const zone of ["Europe/Istanbul", "UTC", "America/Argentina/Buenos_Aires", "Etc/GMT+3"]) {
      expect(isValidTimezone(zone)).toBe(true);
    }
  });

  it("rejects everything else", () => {
    for (const value of ["", "Mars/Base", "+03:00", "Europe/Istanbul; DROP", null, undefined, 3]) {
      expect(isValidTimezone(value)).toBe(false);
    }
  });
});

describe("buildDispatchDayFilter", () => {
  const now = new Date("2026-12-09T12:00:00Z");
  const depots = [
    { id: "a", timezone: "Europe/Istanbul" },
    { id: "b", timezone: "Europe/Istanbul" },
    { id: "c", timezone: "Europe/Berlin" },
  ];

  it("groups depots by time zone into one branch each", () => {
    expect(buildDispatchDayFilter(depots, "today", now)).toEqual({
      OR: [
        {
          vehicle: { depotId: { in: ["a", "b"] } },
          date: {
            gte: new Date("2026-12-08T21:00:00Z"),
            lt: new Date("2026-12-09T21:00:00Z"),
          },
        },
        {
          vehicle: { depotId: { in: ["c"] } },
          date: {
            gte: new Date("2026-12-08T23:00:00Z"),
            lt: new Date("2026-12-09T23:00:00Z"),
          },
        },
      ],
    });
  });

  it("selects everything after today for the upcoming range", () => {
    expect(buildDispatchDayFilter([depots[0]!], "upcoming", now)).toEqual({
      OR: [
        {
          vehicle: { depotId: { in: ["a"] } },
          date: { gte: new Date("2026-12-09T21:00:00Z") },
        },
      ],
    });
  });

  it("matches nothing when the tenant has no depots", () => {
    expect(buildDispatchDayFilter([], "today", now)).toEqual({ OR: [] });
  });
});
