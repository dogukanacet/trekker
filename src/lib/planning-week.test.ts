import { describe, expect, it } from "vitest";
import { daysOfDispatch, mondayOf, parseWeekParam, weekDays, weekRange } from "./planning-week";

const ZONE = "Europe/Istanbul";
const now = new Date("2031-01-01T22:30:00Z"); // Thursday 01:30 in Istanbul

describe("week selection", () => {
  it("starts on Monday, also for a Sunday", () => {
    expect(mondayOf("2031-01-05")).toBe("2030-12-30");
    expect(mondayOf("2030-12-30")).toBe("2030-12-30");
  });

  it("falls back to the depot's current week for bad input", () => {
    for (const value of [undefined, "", "soon", "2031-02-30", "0001-01-01"]) {
      expect(parseWeekParam(value, ZONE, now), String(value)).toBe("2030-12-30");
    }
    expect(parseWeekParam("2031-03-12", ZONE, now)).toBe("2031-03-10");
  });

  it("lists seven days across a year boundary", () => {
    expect(weekDays("2030-12-30").at(-1)).toBe("2031-01-05");
  });

  it("covers the depot's week, including a DST change", () => {
    // Berlin loses an hour on Sunday 2031-03-30.
    const { gte, lt } = weekRange("2031-03-24", "Europe/Berlin");
    expect((lt.getTime() - gte.getTime()) / 3_600_000).toBe(167);
  });
});

describe("daysOfDispatch", () => {
  const days = weekDays("2030-12-30");
  const window = (from: string, to: string) => ({ date: new Date(from), plannedEnd: new Date(to) });

  it("uses the depot's calendar day", () => {
    // 22:00 UTC on Tuesday is already Wednesday in Istanbul.
    const result = daysOfDispatch(
      window("2030-12-31T22:00:00Z", "2030-12-31T23:00:00Z"),
      days,
      ZONE,
    );
    expect(result).toEqual(["2031-01-01"]);
  });

  it("spans midnight but not a dispatch ending exactly there", () => {
    expect(
      daysOfDispatch(window("2030-12-31T19:00:00Z", "2031-01-01T01:00:00Z"), days, ZONE),
    ).toEqual(["2030-12-31", "2031-01-01"]);
    expect(
      daysOfDispatch(window("2030-12-31T19:00:00Z", "2030-12-31T21:00:00Z"), days, ZONE),
    ).toEqual(["2030-12-31"]);
  });
});
