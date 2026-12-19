import { describe, expect, it } from "vitest";
import { buildFilterQuery, buildSortQuery, type GridFilterSyncConfig } from "./query-params";

const filters: GridFilterSyncConfig[] = [
  { colId: "name", type: "text", paramKey: "q" },
  { colId: "depotId", type: "multiselect", paramKey: "depotId" },
  { colId: "date", type: "dateRange", paramKeyFrom: "dateFrom", paramKeyTo: "dateTo" },
];

describe("buildFilterQuery", () => {
  it("reports no change when the grid shows what the URL already says", () => {
    const search = "?q=abc&depotId=a%2Cb&dateFrom=2031-01-02&pageSize=25&page=3";
    const result = buildFilterQuery(search, filters, {
      name: "abc",
      depotId: ["a", "b"],
      date: { from: "2031-01-02", to: null },
    });
    expect(result.changed).toBe(false);
  });

  it("does not drop the page size when the grid has no filters (the stale write that broke the selector)", () => {
    const result = buildFilterQuery("?pageSize=25", filters, {});
    expect(result.changed).toBe(false);
    expect(result.query).toBe("pageSize=25");
  });

  it("writes a new filter, keeps unrelated parameters and starts again from the first page", () => {
    const result = buildFilterQuery("?pageSize=25&sortBy=name&sortOrder=desc&page=3", filters, {
      name: "abc",
    });
    expect(result.changed).toBe(true);
    const params = new URLSearchParams(result.query);
    expect(params.get("q")).toBe("abc");
    expect(params.get("pageSize")).toBe("25");
    expect(params.get("sortBy")).toBe("name");
    expect(params.get("sortOrder")).toBe("desc");
    expect(params.has("page")).toBe(false);
  });

  it("removes a cleared filter", () => {
    const result = buildFilterQuery("?q=abc&pageSize=50", filters, { name: "" });
    expect(result.changed).toBe(true);
    expect(result.query).toBe("pageSize=50");
  });

  it("joins multiselect values and treats an empty selection as no filter", () => {
    expect(
      new URLSearchParams(buildFilterQuery("", filters, { depotId: ["a", "b"] }).query).get(
        "depotId",
      ),
    ).toBe("a,b");
    expect(buildFilterQuery("?depotId=a", filters, { depotId: [] }).query).toBe("");
  });

  it("writes both ends of a date range and removes an end that was cleared", () => {
    const both = buildFilterQuery("", filters, { date: { from: "2031-01-02", to: "2031-01-09" } });
    const params = new URLSearchParams(both.query);
    expect(params.get("dateFrom")).toBe("2031-01-02");
    expect(params.get("dateTo")).toBe("2031-01-09");

    const onlyFrom = buildFilterQuery("?dateFrom=2031-01-02&dateTo=2031-01-09", filters, {
      date: { from: "2031-01-02", to: null },
    });
    expect(onlyFrom.changed).toBe(true);
    expect(onlyFrom.query).toBe("dateFrom=2031-01-02");
  });
});

describe("buildSortQuery", () => {
  it("reports no change when the sort state matches the URL", () => {
    const result = buildSortQuery("?sortBy=name&sortOrder=desc&pageSize=25&page=2", {
      colId: "name",
      sort: "desc",
    });
    expect(result.changed).toBe(false);
  });

  it("writes a new sort, keeps the page size and starts again from the first page", () => {
    const result = buildSortQuery("?pageSize=25&page=4", { colId: "date", sort: "asc" });
    expect(result.changed).toBe(true);
    const params = new URLSearchParams(result.query);
    expect(params.get("sortBy")).toBe("date");
    expect(params.get("sortOrder")).toBe("asc");
    expect(params.get("pageSize")).toBe("25");
    expect(params.has("page")).toBe(false);
  });

  it("removes the sort when the grid has none", () => {
    const result = buildSortQuery("?sortBy=name&sortOrder=asc&pageSize=50", null);
    expect(result.changed).toBe(true);
    expect(result.query).toBe("pageSize=50");
  });

  it("does nothing when there is no sort anywhere", () => {
    expect(buildSortQuery("?pageSize=25", null).changed).toBe(false);
  });
});
