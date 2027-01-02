import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { DispatchStatus, Role } from "@/generated/prisma/client";
import type { Action, Resource } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { DEMO_COUNTS, seedTenantData } from "@/lib/demo/seed-tenant-data";

type Actor = {
  tenantId: string;
  role: Role;
  userId: string;
  email: string;
  driverId: string | null;
};

const session = vi.hoisted(() => ({ actor: null as Actor | null }));

vi.mock("@/lib/authorize", async () => {
  const { hasPermission } = await import("@/lib/permissions");
  return {
    // Mirrors the real authorize(): same permission matrix, identity comes from the test.
    authorize: async (resource: Resource, action: Action) => {
      const actor = session.actor;
      if (!actor) return { ok: false as const, error: "unauthenticated" };
      if (!hasPermission(actor.role, resource, action)) {
        return { ok: false as const, error: "forbidden" };
      }
      return { ok: true as const, t: (key: string) => key, ...actor };
    },
  };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("next-intl/server", () => ({
  getLocale: async () => "tr",
  getTranslations: async () => (key: string) => key,
}));

import * as dispatches from "@/app/[locale]/(dashboard)/dispatches/actions";

const RUN = Date.now().toString(36).toUpperCase();
const PREV = { error: null, success: false };

const tenantIds: string[] = [];
let tenantId: string;
let depotId: string;
let otherDepotId: string;
let routeId: string;
let otherRouteId: string;
let sequence = 0;

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};

// Every test books its own vehicle and driver, so tests cannot block each other.
async function makePair(options: { licenseUntil?: string; insuranceUntil?: string } = {}) {
  sequence += 1;
  const [vehicle, driver] = await Promise.all([
    prisma.vehicle.create({
      data: {
        tenantId,
        depotId,
        plate: `RU-${RUN}-${sequence}`,
        insuranceUntil: options.insuranceUntil ? new Date(options.insuranceUntil) : null,
      },
    }),
    prisma.driver.create({
      data: {
        depotId,
        fullName: `rules ${RUN} ${sequence}`,
        licenseUntil: new Date(options.licenseUntil ?? "2035-01-01"),
      },
    }),
  ]);
  return { vehicleId: vehicle.id, driverId: driver.id };
}

type Pair = { vehicleId: string; driverId: string };

const book = (pair: Pair, from = "09:00", to = "11:00", route = routeId) =>
  dispatches.createDispatch(
    PREV,
    form({ ...pair, routeId: route, start: `2031-01-02T${from}`, end: `2031-01-02T${to}` }),
  );

const countFor = (pair: Pair) => prisma.dispatch.count({ where: { vehicleId: pair.vehicleId } });

beforeAll(async () => {
  const tenant = await prisma.tenant.create({ data: { name: `itest-rules-${RUN}` } });
  tenantId = tenant.id;
  tenantIds.push(tenantId);
  depotId = (await prisma.depot.create({ data: { name: `rules-${RUN}`, tenantId } })).id;
  otherDepotId = (await prisma.depot.create({ data: { name: `rules2-${RUN}`, tenantId } })).id;
  routeId = (await prisma.route.create({ data: { depotId, name: `route ${RUN}` } })).id;
  otherRouteId = (
    await prisma.route.create({ data: { depotId: otherDepotId, name: `other ${RUN}` } })
  ).id;
  const admin = await prisma.user.create({
    data: {
      email: `rules-${RUN}@itest.local`.toLowerCase(),
      passwordHash: "x",
      role: "ADMIN",
      tenantId,
    },
  });
  session.actor = { tenantId, role: "ADMIN", userId: admin.id, email: admin.email, driverId: null };
});

afterAll(async () => {
  for (const id of tenantIds) {
    await prisma.auditLog.deleteMany({ where: { tenantId: id } });
    await prisma.dispatch.deleteMany({ where: { vehicle: { tenantId: id } } });
    await prisma.vehicle.deleteMany({ where: { tenantId: id } });
    await prisma.driver.deleteMany({ where: { depot: { tenantId: id } } });
    await prisma.route.deleteMany({ where: { depot: { tenantId: id } } });
    await prisma.user.deleteMany({ where: { tenantId: id } });
    await prisma.depot.deleteMany({ where: { tenantId: id } });
    await prisma.tenant.deleteMany({ where: { id } });
  }
  await prisma.$disconnect();
});

describe("assignment rules", () => {
  it("rejects a route of another depot", async () => {
    const pair = await makePair();

    const result = await book(pair, "09:00", "11:00", otherRouteId);

    expect(result.error).toBe("depotMismatch");
    expect(await countFor(pair)).toBe(0);
  });

  it("rejects an expired license and an expired insurance", async () => {
    const noLicense = await makePair({ licenseUntil: "2031-01-01" });
    const noInsurance = await makePair({ insuranceUntil: "2031-01-01" });

    expect((await book(noLicense)).error).toBe("licenseExpired");
    expect((await book(noInsurance)).error).toBe("insuranceExpired");
  });

  it("rejects a taken vehicle or driver but allows back to back dispatches", async () => {
    const first = await makePair();
    const second = await makePair();
    expect((await book(first)).success).toBe(true);

    const vehicleTaken = await book({ ...second, vehicleId: first.vehicleId }, "10:00", "12:00");
    const driverTaken = await book({ ...second, driverId: first.driverId }, "10:00", "12:00");
    const after = await book(first, "11:00", "12:00");

    expect(vehicleTaken.error).toBe("vehicleBusy");
    expect(driverTaken.error).toBe("driverBusy");
    expect(after.success).toBe(true);
  });

  it("lets only one of two simultaneous bookings through", async () => {
    const pair = await makePair();

    const results = await Promise.all([book(pair), book(pair)]);

    expect(results.filter((result) => result.success)).toHaveLength(1);
    expect(await countFor(pair)).toBe(1);
  });

  it("frees the slot when cancelled and checks again on reactivation", async () => {
    const pair = await makePair();
    await book(pair);
    const first = await prisma.dispatch.findFirstOrThrow({ where: { vehicleId: pair.vehicleId } });
    const save = (status: string) =>
      dispatches.updateDispatch(
        first.id,
        PREV,
        form({ ...pair, routeId, status, start: "2031-01-02T09:00", end: "2031-01-02T11:00" }),
      );

    expect((await save("CANCELLED")).success).toBe(true);
    expect((await book(pair)).success).toBe(true);
    expect((await save("PLANNED")).error).toBe("vehicleBusy");
  });

  it("does not start a dispatch whose document expired after planning", async () => {
    const pair = await makePair();
    const dispatch = await prisma.dispatch.create({ data: { ...pair, routeId } });
    await prisma.driver.update({
      where: { id: pair.driverId },
      data: { licenseUntil: new Date("2020-01-01") },
    });

    const result = await dispatches.advanceDispatchStatus(dispatch.id, "PLANNED", PREV);

    expect(result.error).toBe("licenseExpired");
  });
});

describe("demo data", () => {
  it("has no overlapping bookings and nothing running before its start", async () => {
    const tenant = await prisma.tenant.create({ data: { name: `itest-rules-seed-${RUN}` } });
    tenantIds.push(tenant.id);
    await prisma.$transaction((tx) => seedTenantData(tx, tenant.id, DEMO_COUNTS), {
      timeout: 20_000,
    });

    const live = await prisma.dispatch.findMany({
      where: { vehicle: { tenantId: tenant.id }, status: { not: "CANCELLED" } },
      include: { vehicle: true, driver: true },
    });
    for (const a of live) {
      for (const b of live) {
        if (a.id === b.id || (a.vehicleId !== b.vehicleId && a.driverId !== b.driverId)) continue;
        expect(a.date < b.plannedEnd && a.plannedEnd > b.date).toBe(false);
      }
      if (a.status !== "PLANNED") expect(a.date.getTime()).toBeLessThanOrEqual(Date.now());
      if (a.status !== "COMPLETED") {
        expect(a.driver.licenseUntil >= new Date(new Date().toISOString().slice(0, 10))).toBe(true);
      }
    }
  });
});
