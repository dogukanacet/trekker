import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { getDispatchRows } from "@/app/[locale]/(dashboard)/dispatches/query";

const RUN = Date.now().toString(36).toUpperCase();
const PAGE = { skip: 0, take: 100 };

let tenantId: string;
let otherTenantId: string;
let istanbulDepotId: string;

const scope = () => ({ tenantId, role: "ADMIN" as const, driverId: null });

// One depot with a vehicle and a driver; every dispatch gets a route named after its label.
async function createDepotSet(tenant: string, name: string, timezone: string) {
  const depot = await prisma.depot.create({ data: { name, tenantId: tenant, timezone } });
  const vehicle = await prisma.vehicle.create({
    data: { tenantId: tenant, depotId: depot.id, plate: `DD-${RUN}-${name}` },
  });
  const driver = await prisma.driver.create({
    data: { depotId: depot.id, fullName: `${name} driver`, licenseUntil: new Date("2031-01-01") },
  });
  const dispatchAt = async (label: string, date: Date) => {
    const route = await prisma.route.create({
      data: { depotId: depot.id, name: `${label}-${RUN}` },
    });
    await prisma.dispatch.create({
      data: { vehicleId: vehicle.id, driverId: driver.id, routeId: route.id, date },
    });
  };
  return { depot, dispatchAt };
}

async function labels(params: Record<string, string>) {
  const rows = await getDispatchRows(params, scope(), PAGE);
  return rows.map((row) => row.route.name.replace(`-${RUN}`, "")).sort();
}

beforeAll(async () => {
  const tenant = await prisma.tenant.create({ data: { name: `itest-dispatchdate-${RUN}` } });
  const other = await prisma.tenant.create({ data: { name: `itest-dispatchdate-other-${RUN}` } });
  tenantId = tenant.id;
  otherTenantId = other.id;

  // 2 Jan 2031 in Istanbul (UTC+3) is [1 Jan 21:00Z, 2 Jan 21:00Z); in New York (UTC-5) it is [2 Jan 05:00Z, 3 Jan 05:00Z).
  // Each dispatch sits on one side of a boundary that a plain UTC day would get wrong.
  const istanbul = await createDepotSet(tenantId, "IST", "Europe/Istanbul");
  istanbulDepotId = istanbul.depot.id;
  await istanbul.dispatchAt("IST-in", new Date("2031-01-01T21:30:00Z")); // 00:30 on 2 Jan in Istanbul
  await istanbul.dispatchAt("IST-late", new Date("2031-01-02T21:30:00Z")); // 00:30 on 3 Jan in Istanbul

  const newYork = await createDepotSet(tenantId, "NY", "America/New_York");
  await newYork.dispatchAt("NY-in", new Date("2031-01-03T03:00:00Z")); // 22:00 on 2 Jan in New York
  await newYork.dispatchAt("NY-early", new Date("2031-01-02T03:00:00Z")); // 22:00 on 1 Jan in New York

  // Another tenant with a dispatch inside the same window must never show up.
  const foreign = await createDepotSet(otherTenantId, "OTHER", "Europe/Istanbul");
  await foreign.dispatchAt("OTHER-in", new Date("2031-01-01T21:30:00Z"));
});

afterAll(async () => {
  const byTenant = { in: [tenantId, otherTenantId] };
  await prisma.dispatch.deleteMany({ where: { vehicle: { tenantId: byTenant } } });
  await prisma.route.deleteMany({ where: { depot: { tenantId: byTenant } } });
  await prisma.driver.deleteMany({ where: { depot: { tenantId: byTenant } } });
  await prisma.vehicle.deleteMany({ where: { tenantId: byTenant } });
  await prisma.depot.deleteMany({ where: { tenantId: byTenant } });
  await prisma.tenant.deleteMany({ where: { id: byTenant } });
  await prisma.$disconnect();
});

describe("dispatch date filter on each depot's own days", () => {
  it("one selected day is that day in every depot's time zone", async () => {
    // A UTC day would give IST-late and NY-early instead.
    expect(await labels({ dateFrom: "2031-01-02", dateTo: "2031-01-02" })).toEqual([
      "IST-in",
      "NY-in",
    ]);
  });

  it("a range includes the whole end day in each zone", async () => {
    expect(await labels({ dateFrom: "2031-01-02", dateTo: "2031-01-03" })).toEqual([
      "IST-in",
      "IST-late",
      "NY-in",
    ]);
  });

  it("an open start works per zone", async () => {
    expect(await labels({ dateFrom: "2031-01-03" })).toEqual(["IST-late"]);
  });

  it("values that carry a time are exact instants for every depot", async () => {
    expect(await labels({ dateTo: "2031-01-01T21:30:00.000Z" })).toEqual(["IST-in"]);
  });

  it("combines with the depot filter", async () => {
    expect(
      await labels({ dateFrom: "2031-01-02", dateTo: "2031-01-02", depotId: istanbulDepotId }),
    ).toEqual(["IST-in"]);
  });

  it("never returns another tenant's dispatches", async () => {
    expect(await labels({ dateFrom: "2031-01-02", dateTo: "2031-01-02" })).not.toContain(
      "OTHER-in",
    );
  });

  it("ignores unusable dates instead of failing", async () => {
    expect(await labels({ dateFrom: "garbage", dateTo: "2031-13-45" })).toEqual([
      "IST-in",
      "IST-late",
      "NY-early",
      "NY-in",
    ]);
  });
});
