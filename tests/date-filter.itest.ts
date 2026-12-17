import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { buildPrismaWhereParams, type FilterFieldConfig } from "@/lib/build-prisma-where";

const RUN = Date.now().toString(36).toUpperCase();

// Insurance dates are calendar days stored as UTC midnight; createdAt is a real timestamp.
const calendarFilter: FilterFieldConfig[] = [
  { key: "expiry", field: "insuranceUntil", type: "dateRange" },
];
const instantFilter: FilterFieldConfig[] = [
  { key: "created", field: "createdAt", type: "dateRange", instant: true },
];
const plainTimestampFilter: FilterFieldConfig[] = [
  { key: "created", field: "createdAt", type: "dateRange" },
];

let tenantId: string;

async function suffixes(filters: FilterFieldConfig[], params: Record<string, string>) {
  const rows = await prisma.vehicle.findMany({
    where: { tenantId, ...buildPrismaWhereParams(params, filters) },
    select: { plate: true },
    orderBy: { plate: "asc" },
  });
  return rows.map((row) => row.plate.split("-").pop());
}

beforeAll(async () => {
  const tenant = await prisma.tenant.create({ data: { name: `itest-datefilter-${RUN}` } });
  tenantId = tenant.id;
  const depot = await prisma.depot.create({ data: { name: `df-${RUN}`, tenantId } });
  const make = (suffix: string, insuranceUntil: Date, createdAt: Date) =>
    prisma.vehicle.create({
      data: {
        tenantId,
        depotId: depot.id,
        plate: `DF-${RUN}-${suffix}`,
        insuranceUntil,
        createdAt,
      },
    });
  await make("A", new Date("2031-01-01"), new Date("2031-01-01T22:00:00Z"));
  await make("B", new Date("2031-01-02"), new Date("2031-01-02T15:00:00Z"));
  await make("C", new Date("2031-01-03"), new Date("2031-01-03T00:00:00Z"));
});

afterAll(async () => {
  await prisma.vehicle.deleteMany({ where: { tenantId } });
  await prisma.depot.deleteMany({ where: { tenantId } });
  await prisma.tenant.deleteMany({ where: { id: tenantId } });
  await prisma.$disconnect();
});

describe("calendar day filters against the database", () => {
  it("one selected day finds the record stored for that day", async () => {
    expect(
      await suffixes(calendarFilter, { expiryFrom: "2031-01-02", expiryTo: "2031-01-02" }),
    ).toEqual(["B"]);
  });

  it("includes both ends of a range", async () => {
    expect(
      await suffixes(calendarFilter, { expiryFrom: "2031-01-01", expiryTo: "2031-01-02" }),
    ).toEqual(["A", "B"]);
  });

  it("works with an open start or an open end", async () => {
    expect(await suffixes(calendarFilter, { expiryFrom: "2031-01-02" })).toEqual(["B", "C"]);
    expect(await suffixes(calendarFilter, { expiryTo: "2031-01-02" })).toEqual(["A", "B"]);
  });
});

describe("timestamp filters against the database", () => {
  it("one selected day finds records created at any time of that day, and nothing from the next", async () => {
    // B is created at 15:00 UTC; C at exactly the next midnight must stay out.
    expect(
      await suffixes(instantFilter, { createdFrom: "2031-01-02", createdTo: "2031-01-02" }),
    ).toEqual(["B"]);
  });

  it("documents why instant ranges exist: without them a single day matches nothing", async () => {
    expect(
      await suffixes(plainTimestampFilter, { createdFrom: "2031-01-02", createdTo: "2031-01-02" }),
    ).toEqual([]);
  });
});

describe("invalid filter values", () => {
  it("are ignored instead of failing the query", async () => {
    expect(
      await suffixes(calendarFilter, { expiryFrom: "garbage", expiryTo: "2031-13-45" }),
    ).toEqual(["A", "B", "C"]);
  });
});
