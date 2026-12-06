import { describe, expect, it } from "vitest";
import { canReceive, type StoredDispatchEvent } from "./dispatch-events";

const event = (driverId: string, prevDriverId = ""): StoredDispatchEvent => ({
  id: "1-0",
  payload: { type: "status", dispatchId: "d1", status: "IN_PROGRESS" },
  driverId,
  prevDriverId,
});

describe("canReceive", () => {
  it("delivers every event to non-driver roles", () => {
    expect(canReceive(event("drv-a"), "DISPATCHER", null)).toBe(true);
    expect(canReceive(event("drv-a"), "ADMIN", undefined)).toBe(true);
  });

  it("delivers a driver only their own events", () => {
    expect(canReceive(event("drv-a"), "DRIVER", "drv-a")).toBe(true);
    expect(canReceive(event("drv-a"), "DRIVER", "drv-b")).toBe(false);
  });

  it("also delivers to the previous driver after a reassignment", () => {
    expect(canReceive(event("drv-b", "drv-a"), "DRIVER", "drv-a")).toBe(true);
  });

  it("drops events for a driver without a linked Driver record", () => {
    expect(canReceive(event("drv-a"), "DRIVER", null)).toBe(false);
    expect(canReceive(event(""), "DRIVER", "")).toBe(false);
  });
});
