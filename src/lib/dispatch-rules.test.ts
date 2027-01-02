import { describe, expect, it } from "vitest";
import {
  driverDocumentProblem,
  findBusySlot,
  lastDayOf,
  overlaps,
  vehicleDocumentProblem,
} from "./dispatch-rules";

const at = (value: string) => new Date(value);
const window = (from: string, to: string) => ({
  date: at(`2031-01-02T${from}:00Z`),
  plannedEnd: at(`2031-01-02T${to}:00Z`),
});

describe("overlaps", () => {
  it("is true for partial and contained ranges", () => {
    expect(overlaps(window("09:00", "11:00"), window("10:00", "12:00"))).toBe(true);
    expect(overlaps(window("09:00", "12:00"), window("10:00", "11:00"))).toBe(true);
  });

  it("is false for back to back ranges", () => {
    expect(overlaps(window("09:00", "11:00"), window("11:00", "12:00"))).toBe(false);
  });
});

describe("findBusySlot", () => {
  const slots = [{ id: "d1", vehicleId: "v1", driverId: "r1", ...window("09:00", "11:00") }];

  it("finds the vehicle or driver that is taken", () => {
    expect(findBusySlot(slots, { vehicleId: "v1" }, window("10:00", "12:00"))?.id).toBe("d1");
    expect(findBusySlot(slots, { driverId: "r1" }, window("10:00", "12:00"))?.id).toBe("d1");
    expect(findBusySlot(slots, { vehicleId: "v2" }, window("10:00", "12:00"))).toBeUndefined();
  });

  it("ignores the dispatch being edited", () => {
    expect(
      findBusySlot(slots, { vehicleId: "v1" }, window("10:00", "12:00"), "d1"),
    ).toBeUndefined();
  });
});

describe("documents", () => {
  const day = at("2031-01-02T00:00:00Z");

  it("are valid through their until day", () => {
    expect(driverDocumentProblem({ licenseUntil: day }, day)).toBeNull();
    expect(driverDocumentProblem({ licenseUntil: at("2031-01-01T00:00:00Z") }, day)?.code).toBe(
      "licenseExpired",
    );
  });

  it("do not block when no date was entered", () => {
    expect(vehicleDocumentProblem({ insuranceUntil: null, inspectionUntil: null }, day)).toBeNull();
  });

  it("report an expired inspection", () => {
    const vehicle = { insuranceUntil: null, inspectionUntil: at("2030-12-31T00:00:00Z") };
    expect(vehicleDocumentProblem(vehicle, day)?.code).toBe("inspectionExpired");
  });

  it("are checked against the depot day the dispatch ends on", () => {
    // 22:00 UTC is already January 3rd in Istanbul; local midnight still belongs to January 2nd.
    expect(lastDayOf(at("2031-01-02T22:00:00Z"), "Europe/Istanbul").toISOString()).toBe(
      "2031-01-03T00:00:00.000Z",
    );
    expect(lastDayOf(at("2031-01-02T21:00:00Z"), "Europe/Istanbul").toISOString()).toBe(
      "2031-01-02T00:00:00.000Z",
    );
  });
});
