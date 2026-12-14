import { describe, expect, it } from "vitest";
import {
  daysBetweenCalendarDates,
  formatCalendarDate,
  getCalendarToday,
  toDateInputValue,
} from "./calendar-date";

// What the date input value "2031-01-01" becomes on the server.
const stored = new Date("2031-01-01T00:00:00.000Z");

describe("formatCalendarDate", () => {
  it("shows the stored day, whatever the viewer's time zone", () => {
    expect(formatCalendarDate(stored, "en-GB")).toBe("01/01/2031");
    expect(formatCalendarDate(stored, "tr")).toBe("01.01.2031");
  });

  it("accepts the ISO strings that arrive from JSON", () => {
    expect(formatCalendarDate("2031-01-01T00:00:00.000Z", "en-GB")).toBe("01/01/2031");
  });

  it("returns the input unchanged when it is not a date", () => {
    expect(formatCalendarDate("not a date", "en-GB")).toBe("not a date");
  });

  it("documents the bug it replaces: a viewer west of UTC would see the previous day", () => {
    const inNewYork = new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York" });
    expect(inNewYork.format(stored)).toBe("31/12/2030");
  });
});

describe("toDateInputValue", () => {
  it("round-trips the value of a date input", () => {
    expect(toDateInputValue(new Date("2031-01-01"))).toBe("2031-01-01");
    expect(toDateInputValue("2031-01-01T00:00:00.000Z")).toBe("2031-01-01");
  });

  it("is empty for missing or invalid values", () => {
    expect(toDateInputValue(null)).toBe("");
    expect(toDateInputValue(undefined)).toBe("");
    expect(toDateInputValue("nope")).toBe("");
  });
});

describe("getCalendarToday", () => {
  // 23:30 UTC on Dec 14 is already Dec 15 in Istanbul but still Dec 14 in Los Angeles.
  const instant = new Date("2026-12-14T23:30:00Z");

  it("returns the local calendar day of the zone as UTC midnight", () => {
    expect(getCalendarToday("Europe/Istanbul", instant).toISOString()).toBe(
      "2026-12-15T00:00:00.000Z",
    );
    expect(getCalendarToday("America/Los_Angeles", instant).toISOString()).toBe(
      "2026-12-14T00:00:00.000Z",
    );
  });
});

describe("daysBetweenCalendarDates", () => {
  const today = new Date("2026-12-14T00:00:00.000Z");

  it("counts whole calendar days", () => {
    expect(daysBetweenCalendarDates(new Date("2026-12-14T00:00:00.000Z"), today)).toBe(0);
    expect(daysBetweenCalendarDates("2027-01-13T00:00:00.000Z", today)).toBe(30);
    expect(daysBetweenCalendarDates("2026-12-13T00:00:00.000Z", today)).toBe(-1);
  });

  it("depends on the depot's day, not on the server's", () => {
    // A licence that ends on Dec 15: expires today in Istanbul, tomorrow in Los Angeles.
    const instant = new Date("2026-12-14T23:30:00Z");
    const licence = "2026-12-15T00:00:00.000Z";
    expect(daysBetweenCalendarDates(licence, getCalendarToday("Europe/Istanbul", instant))).toBe(0);
    expect(
      daysBetweenCalendarDates(licence, getCalendarToday("America/Los_Angeles", instant)),
    ).toBe(1);
  });
});
