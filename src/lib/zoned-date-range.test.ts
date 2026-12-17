import { describe, expect, it } from "vitest";
import { buildZonedDateRange, parseDateOnly } from "./zoned-date-range";

describe("parseDateOnly", () => {
  it("accepts real calendar days", () => {
    expect(parseDateOnly("2031-01-02")).toEqual({ year: 2031, month: 1, day: 2 });
    expect(parseDateOnly("2032-02-29")).toEqual({ year: 2032, month: 2, day: 29 });
  });

  it("rejects everything else", () => {
    for (const value of [
      "",
      undefined,
      "garbage",
      "2031-13-01",
      "2031-02-30",
      "2031-02-29",
      "0001-01-01",
      "9999-12-31",
      "2031-01-02T10:00:00Z",
    ]) {
      expect(parseDateOnly(value)).toBeNull();
    }
  });
});

describe("buildZonedDateRange", () => {
  it("reads a single plain day as that day in the zone", () => {
    expect(buildZonedDateRange("2031-01-02", "2031-01-02", "Europe/Istanbul")).toEqual({
      gte: new Date("2031-01-01T21:00:00.000Z"),
      lt: new Date("2031-01-02T21:00:00.000Z"),
    });
    expect(buildZonedDateRange("2031-01-02", "2031-01-02", "America/New_York")).toEqual({
      gte: new Date("2031-01-02T05:00:00.000Z"),
      lt: new Date("2031-01-03T05:00:00.000Z"),
    });
  });

  it("includes the whole end day, also across a month end", () => {
    expect(buildZonedDateRange("2031-01-30", "2031-01-31", "Europe/Istanbul")).toEqual({
      gte: new Date("2031-01-29T21:00:00.000Z"),
      lt: new Date("2031-01-31T21:00:00.000Z"),
    });
  });

  it("follows DST: the day the clocks go forward is 23 hours long", () => {
    expect(buildZonedDateRange("2031-03-30", "2031-03-30", "Europe/Berlin")).toEqual({
      gte: new Date("2031-03-29T23:00:00.000Z"),
      lt: new Date("2031-03-30T22:00:00.000Z"),
    });
  });

  it("supports an open start or an open end", () => {
    expect(buildZonedDateRange("2031-01-02", undefined, "Europe/Istanbul")).toEqual({
      gte: new Date("2031-01-01T21:00:00.000Z"),
    });
    expect(buildZonedDateRange(undefined, "2031-01-02", "Europe/Istanbul")).toEqual({
      lt: new Date("2031-01-02T21:00:00.000Z"),
    });
  });

  it("uses values that already carry a time as exact instants", () => {
    expect(
      buildZonedDateRange(
        "2031-01-01T10:00:00.000Z",
        "2031-01-02T10:00:00.000Z",
        "Europe/Istanbul",
      ),
    ).toEqual({
      gte: new Date("2031-01-01T10:00:00.000Z"),
      lte: new Date("2031-01-02T10:00:00.000Z"),
    });
  });

  it("can mix a plain day with an instant", () => {
    expect(
      buildZonedDateRange("2031-01-02", "2031-01-05T10:00:00.000Z", "Europe/Istanbul"),
    ).toEqual({
      gte: new Date("2031-01-01T21:00:00.000Z"),
      lte: new Date("2031-01-05T10:00:00.000Z"),
    });
  });

  it("ignores unusable values and returns null when nothing is left", () => {
    expect(buildZonedDateRange("garbage", "2031-13-45", "Europe/Istanbul")).toBeNull();
    expect(buildZonedDateRange("2031-02-30", "0001-01-01", "Europe/Istanbul")).toBeNull();
    expect(buildZonedDateRange(undefined, undefined, "Europe/Istanbul")).toBeNull();
    expect(buildZonedDateRange("garbage", "2031-01-02", "Europe/Istanbul")).toEqual({
      lt: new Date("2031-01-02T21:00:00.000Z"),
    });
  });
});
