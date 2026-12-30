import { describe, expect, it } from "vitest";
import { getStartWindow } from "./dispatch-start";

const iso = (date: Date) => date.toISOString();

describe("getStartWindow", () => {
  // 10:00 UTC on 2 Jan 2031 is 13:00 on 2 Jan in Istanbul, so the dispatch day starts at 21:00 UTC on 1 Jan.
  const dispatchDate = new Date("2031-01-02T10:00:00Z");

  it("opens at the start of the dispatch's day in the depot's zone", () => {
    expect(iso(getStartWindow(dispatchDate, "Europe/Istanbul").availableFrom)).toBe(
      "2031-01-01T21:00:00.000Z",
    );
  });

  it("is closed until that moment and open from it on", () => {
    const before = getStartWindow(
      dispatchDate,
      "Europe/Istanbul",
      new Date("2031-01-01T20:59:59Z"),
    );
    const exactly = getStartWindow(
      dispatchDate,
      "Europe/Istanbul",
      new Date("2031-01-01T21:00:00Z"),
    );
    const later = getStartWindow(dispatchDate, "Europe/Istanbul", new Date("2031-01-02T08:00:00Z"));
    expect(before.allowed).toBe(false);
    expect(exactly.allowed).toBe(true);
    expect(later.allowed).toBe(true);
  });

  it("allows a late start: days after the planned one are always open", () => {
    expect(
      getStartWindow(dispatchDate, "Europe/Istanbul", new Date("2031-02-15T12:00:00Z")).allowed,
    ).toBe(true);
  });

  it("depends on the depot's zone, not on UTC", () => {
    // The same instant is 05:00 on 2 Jan in New York, so the day starts at 05:00 UTC on 2 Jan.
    const newYork = getStartWindow(
      dispatchDate,
      "America/New_York",
      new Date("2031-01-02T04:59:00Z"),
    );
    expect(iso(newYork.availableFrom)).toBe("2031-01-02T05:00:00.000Z");
    expect(newYork.allowed).toBe(false);
    // ...while Istanbul's depot has been open for hours at that moment.
    expect(
      getStartWindow(dispatchDate, "Europe/Istanbul", new Date("2031-01-02T04:59:00Z")).allowed,
    ).toBe(true);
  });

  it("treats the last minute of a local day as part of that day", () => {
    // 23:59 on 2 Jan in Istanbul is 20:59 UTC.
    const late = new Date("2031-01-02T20:59:00Z");
    expect(iso(getStartWindow(late, "Europe/Istanbul").availableFrom)).toBe(
      "2031-01-01T21:00:00.000Z",
    );
  });

  it("follows DST: the day the clocks go forward in Berlin starts at 23:00 UTC the evening before", () => {
    const dstDay = new Date("2031-03-30T10:00:00Z");
    expect(iso(getStartWindow(dstDay, "Europe/Berlin").availableFrom)).toBe(
      "2031-03-29T23:00:00.000Z",
    );
  });
});
