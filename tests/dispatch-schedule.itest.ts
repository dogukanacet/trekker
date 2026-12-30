import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { DispatchStatus, Role } from "@/generated/prisma/client";
import type { Action, Resource } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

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
// New York differs from both UTC and the tenant's other defaults, so a wrong zone shows up.
const ZONE = "America/New_York";

let tenantId: string;
let ids: { vehicleId: string; driverId: string; routeId: string };

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};

const onlyDispatch = () =>
  prisma.dispatch.findFirstOrThrow({ where: { vehicleId: ids.vehicleId } });

beforeAll(async () => {
  const tenant = await prisma.tenant.create({ data: { name: `itest-schedule-${RUN}` } });
  tenantId = tenant.id;
  const depot = await prisma.depot.create({
    data: { name: `schedule-${RUN}`, tenantId, timezone: ZONE },
  });
  const admin = await prisma.user.create({
    data: {
      email: `schedule-${RUN}@itest.local`.toLowerCase(),
      passwordHash: "x",
      role: "ADMIN",
      tenantId,
    },
  });
  const [vehicle, driver, route] = await Promise.all([
    prisma.vehicle.create({ data: { tenantId, depotId: depot.id, plate: `SC-${RUN}` } }),
    prisma.driver.create({
      data: { depotId: depot.id, fullName: `sc ${RUN}`, licenseUntil: new Date("2032-01-01") },
    }),
    prisma.route.create({ data: { depotId: depot.id, name: `route ${RUN}` } }),
  ]);
  ids = { vehicleId: vehicle.id, driverId: driver.id, routeId: route.id };
  session.actor = {
    tenantId,
    role: "ADMIN",
    userId: admin.id,
    email: admin.email,
    driverId: null,
  };
});

afterAll(async () => {
  await prisma.auditLog.deleteMany({ where: { tenantId } });
  await prisma.dispatch.deleteMany({ where: { vehicle: { tenantId } } });
  await prisma.vehicle.deleteMany({ where: { tenantId } });
  await prisma.driver.deleteMany({ where: { depot: { tenantId } } });
  await prisma.route.deleteMany({ where: { depot: { tenantId } } });
  await prisma.user.deleteMany({ where: { tenantId } });
  await prisma.depot.deleteMany({ where: { tenantId } });
  await prisma.tenant.deleteMany({ where: { id: tenantId } });
  await prisma.$disconnect();
});

describe("planned start and end", () => {
  it("rejects an end before the start and writes nothing", async () => {
    const result = await dispatches.createDispatch(
      PREV,
      form({ ...ids, start: "2031-01-02T11:00", end: "2031-01-02T09:00" }),
    );

    expect(result.error).toBe("scheduleEndBeforeStart");
    expect(await prisma.dispatch.count({ where: { vehicleId: ids.vehicleId } })).toBe(0);
  });

  it("reads the form times on the clock of the vehicle's depot", async () => {
    const result = await dispatches.createDispatch(
      PREV,
      form({ ...ids, start: "2031-01-02T09:00", end: "2031-01-02T11:30" }),
    );

    expect(result.success).toBe(true);
    const dispatch = await onlyDispatch();
    expect(dispatch.date.toISOString()).toBe("2031-01-02T14:00:00.000Z");
    expect(dispatch.plannedEnd.toISOString()).toBe("2031-01-02T16:30:00.000Z");
  });

  it("moves a dispatch and logs the old and new time", async () => {
    const { id } = await onlyDispatch();

    const result = await dispatches.updateDispatch(
      id,
      PREV,
      form({ ...ids, status: "PLANNED", start: "2031-01-03T09:00", end: "2031-01-03T11:30" }),
    );

    expect(result.success).toBe(true);
    expect((await onlyDispatch()).date.toISOString()).toBe("2031-01-03T14:00:00.000Z");
    const entry = await prisma.auditLog.findFirstOrThrow({
      where: { resourceId: id, action: "UPDATE" },
    });
    expect(entry.changes).toMatchObject({
      start: { from: `2031-01-02 09:00 (${ZONE})`, to: `2031-01-03 09:00 (${ZONE})` },
    });
  });
});
