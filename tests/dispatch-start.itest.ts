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
const DAY_MS = 24 * 60 * 60 * 1000;

let tenantId: string;
let vehicleId: string;
let driverId: string;
let routeId: string;
let actors: { driver: Actor; dispatcher: Actor; admin: Actor };

const daysFromNow = (days: number) => new Date(Date.now() + days * DAY_MS);

const makeDispatch = (status: DispatchStatus, date: Date) =>
  prisma.dispatch.create({ data: { vehicleId, driverId, routeId, status, date } });

const reload = (id: string) => prisma.dispatch.findUniqueOrThrow({ where: { id } });

beforeAll(async () => {
  const tenant = await prisma.tenant.create({ data: { name: `itest-start-${RUN}` } });
  tenantId = tenant.id;
  // The depot keeps the schema default time zone (Europe/Istanbul).
  const depot = await prisma.depot.create({ data: { name: `start-${RUN}`, tenantId } });
  const makeUser = (suffix: string, role: Role) =>
    prisma.user.create({
      data: {
        email: `${suffix}-${RUN}@itest.local`.toLowerCase(),
        passwordHash: "x",
        role,
        tenantId,
      },
    });
  const [admin, dispatcher, driverUser] = await Promise.all([
    makeUser("admin", "ADMIN"),
    makeUser("dispatcher", "DISPATCHER"),
    makeUser("driver", "DRIVER"),
  ]);
  const driver = await prisma.driver.create({
    data: {
      depotId: depot.id,
      fullName: `start ${RUN}`,
      licenseUntil: new Date("2031-01-01"),
      userId: driverUser.id,
    },
  });
  driverId = driver.id;
  vehicleId = (
    await prisma.vehicle.create({ data: { tenantId, depotId: depot.id, plate: `ST-${RUN}` } })
  ).id;
  routeId = (await prisma.route.create({ data: { depotId: depot.id, name: `route ${RUN}` } })).id;

  const actorOf = (
    user: { id: string; email: string },
    role: Role,
    linkedDriver: string | null,
  ) => ({
    tenantId,
    role,
    userId: user.id,
    email: user.email,
    driverId: linkedDriver,
  });
  actors = {
    driver: actorOf(driverUser, "DRIVER", driver.id),
    dispatcher: actorOf(dispatcher, "DISPATCHER", null),
    admin: actorOf(admin, "ADMIN", null),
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

describe("starting a dispatch before its planned day", () => {
  it("a DRIVER cannot start a dispatch planned for a later day", async () => {
    const future = await makeDispatch("PLANNED", daysFromNow(2));
    session.actor = actors.driver;

    const result = await dispatches.advanceDispatchStatus(future.id, "PLANNED", PREV);

    expect(result.error).toBe("dispatchTooEarly");
    expect((await reload(future.id)).status).toBe("PLANNED");
    expect(await prisma.dispatchStatusHistory.count({ where: { dispatchId: future.id } })).toBe(0);
  });

  it("a DRIVER can start today's dispatch", async () => {
    const today = await makeDispatch("PLANNED", new Date());
    session.actor = actors.driver;

    const result = await dispatches.advanceDispatchStatus(today.id, "PLANNED", PREV);

    expect(result.success).toBe(true);
    expect((await reload(today.id)).status).toBe("IN_PROGRESS");
  });

  it("a DRIVER can still start a dispatch of an earlier day (late start)", async () => {
    const past = await makeDispatch("PLANNED", daysFromNow(-2));
    session.actor = actors.driver;

    const result = await dispatches.advanceDispatchStatus(past.id, "PLANNED", PREV);

    expect(result.success).toBe(true);
    expect((await reload(past.id)).status).toBe("IN_PROGRESS");
  });

  it("a DISPATCHER and an ADMIN may start it early, like they could through the edit form", async () => {
    for (const role of ["dispatcher", "admin"] as const) {
      const future = await makeDispatch("PLANNED", daysFromNow(3));
      session.actor = actors[role];

      const result = await dispatches.advanceDispatchStatus(future.id, "PLANNED", PREV);

      expect(result.success, role).toBe(true);
      expect((await reload(future.id)).status).toBe("IN_PROGRESS");
    }
  });

  it("only starting is gated: a DRIVER can complete a started dispatch whatever its date", async () => {
    const started = await makeDispatch("IN_PROGRESS", daysFromNow(2));
    session.actor = actors.driver;

    const result = await dispatches.advanceDispatchStatus(started.id, "IN_PROGRESS", PREV);

    expect(result.success).toBe(true);
    expect((await reload(started.id)).status).toBe("COMPLETED");
  });
});
