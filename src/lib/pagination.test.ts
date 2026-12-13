import { describe, expect, it } from "vitest";
import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS, parsePagination } from "./pagination";

describe("parsePagination", () => {
  it("falls back to the first page and the default size", () => {
    expect(parsePagination({})).toEqual({
      page: 1,
      pageSize: DEFAULT_PAGE_SIZE,
      skip: 0,
      take: DEFAULT_PAGE_SIZE,
    });
  });

  it("accepts every allowed page size and computes skip and take", () => {
    for (const size of PAGE_SIZE_OPTIONS) {
      expect(parsePagination({ page: "3", pageSize: String(size) })).toEqual({
        page: 3,
        pageSize: size,
        skip: 2 * size,
        take: size,
      });
    }
  });

  it("rejects page sizes outside the allowed list", () => {
    for (const value of ["1000000", "7", "0", "-10", "10.5", "abc", ""]) {
      expect(parsePagination({ pageSize: value }).pageSize).toBe(DEFAULT_PAGE_SIZE);
    }
  });

  it("rejects invalid or absurd page numbers", () => {
    for (const value of ["0", "-1", "1.5", "abc", "100001", "1e21"]) {
      expect(parsePagination({ page: value }).page).toBe(1);
    }
    expect(parsePagination({ page: "100000" }).page).toBe(100_000);
  });

  it("reads URLSearchParams and array values like plain records", () => {
    expect(parsePagination(new URLSearchParams("page=2&pageSize=25"))).toMatchObject({
      page: 2,
      pageSize: 25,
    });
    expect(parsePagination({ page: ["4", "5"], pageSize: ["50"] })).toMatchObject({
      page: 4,
      pageSize: 50,
    });
  });
});
