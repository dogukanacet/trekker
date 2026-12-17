import { describe, expect, it } from "vitest";
import { buildPrismaWhereParams, type FilterFieldConfig } from "./build-prisma-where";

const calendar: FilterFieldConfig[] = [{ key: "expiry", field: "expiresAt", type: "dateRange" }];
const instant: FilterFieldConfig[] = [
  { key: "date", field: "date", type: "dateRange", instant: true },
];

describe("dateRange (calendar days)", () => {
  it("includes both ends, so one selected day matches that day's stored midnight", () => {
    expect(
      buildPrismaWhereParams({ expiryFrom: "2031-01-02", expiryTo: "2031-01-02" }, calendar),
    ).toEqual({
      expiresAt: {
        gte: new Date("2031-01-02T00:00:00.000Z"),
        lte: new Date("2031-01-02T00:00:00.000Z"),
      },
    });
  });

  it("supports an open start or an open end", () => {
    expect(buildPrismaWhereParams({ expiryFrom: "2031-01-02" }, calendar)).toEqual({
      expiresAt: { gte: new Date("2031-01-02T00:00:00.000Z") },
    });
    expect(buildPrismaWhereParams({ expiryTo: "2031-01-02" }, calendar)).toEqual({
      expiresAt: { lte: new Date("2031-01-02T00:00:00.000Z") },
    });
  });
});

describe("dateRange (timestamps with instant: true)", () => {
  it("includes the whole end day when the end is a plain date", () => {
    expect(
      buildPrismaWhereParams({ dateFrom: "2031-01-02", dateTo: "2031-01-02" }, instant),
    ).toEqual({
      date: {
        gte: new Date("2031-01-02T00:00:00.000Z"),
        lt: new Date("2031-01-03T00:00:00.000Z"),
      },
    });
  });

  it("keeps an end value that already carries a time", () => {
    expect(buildPrismaWhereParams({ dateTo: "2031-01-02T20:59:59.999Z" }, instant)).toEqual({
      date: { lte: new Date("2031-01-02T20:59:59.999Z") },
    });
  });
});

describe("dateRange input validation", () => {
  it("ignores values that are not dates instead of passing Invalid Date to Prisma", () => {
    expect(
      buildPrismaWhereParams({ expiryFrom: "garbage", expiryTo: "2031-13-45" }, calendar),
    ).toEqual({});
  });

  it("ignores years outside the supported window", () => {
    expect(
      buildPrismaWhereParams({ expiryFrom: "0001-01-01", expiryTo: "9999-12-31" }, calendar),
    ).toEqual({});
  });

  it("keeps the valid end when the other one is invalid", () => {
    expect(
      buildPrismaWhereParams({ expiryFrom: "nope", expiryTo: "2031-01-02" }, calendar),
    ).toEqual({
      expiresAt: { lte: new Date("2031-01-02T00:00:00.000Z") },
    });
  });
});

describe("in", () => {
  const plain: FilterFieldConfig[] = [{ key: "status", field: "status", type: "in" }];
  const enumLike: FilterFieldConfig[] = [
    { key: "status", field: "status", type: "in", allowed: ["PLANNED", "COMPLETED"] },
  ];

  it("trims values and drops empty ones", () => {
    expect(buildPrismaWhereParams({ status: " a , ,b,, " }, plain)).toEqual({
      status: { in: ["a", "b"] },
    });
  });

  it("drops values outside the whitelist and applies no filter when none are left", () => {
    expect(buildPrismaWhereParams({ status: "PLANNED, NOPE ,COMPLETED" }, enumLike)).toEqual({
      status: { in: ["PLANNED", "COMPLETED"] },
    });
    expect(buildPrismaWhereParams({ status: "NOPE" }, enumLike)).toEqual({});
  });

  it("caps the number of values", () => {
    const many = Array.from({ length: 150 }, (_, i) => `v${i}`).join(",");
    const result = buildPrismaWhereParams({ status: many }, plain) as {
      status: { in: string[] };
    };
    expect(result.status.in).toHaveLength(100);
  });
});

describe("text and exact", () => {
  it("are unchanged", () => {
    const fields: FilterFieldConfig[] = [
      { key: "q", field: "name", type: "text" },
      { key: "kind", field: "kind", type: "exact" },
    ];
    expect(buildPrismaWhereParams({ q: "abc", kind: "x" }, fields)).toEqual({
      name: { contains: "abc", mode: "insensitive" },
      kind: "x",
    });
    expect(buildPrismaWhereParams({}, fields)).toEqual({});
  });
});
