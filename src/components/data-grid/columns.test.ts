import { describe, expect, it } from "vitest";
import { buildColumnDefs, type GridColumn } from "./columns";

type Row = { name: string };

const build = (column: Partial<GridColumn<Row>>) =>
  buildColumnDefs<Row>([{ colId: "c", header: "C", ...column }])[0]!;

describe("buildColumnDefs sizing", () => {
  it("leaves sizing to the grid's default flex when a column asks for nothing", () => {
    const def = build({});
    expect(def.width).toBeUndefined();
    expect(def.flex).toBeUndefined();
    expect(def.minWidth).toBeUndefined();
  });

  it("makes a column with a width fixed, so the width is not swallowed by the default flex", () => {
    const def = build({ width: 210 });
    expect(def.width).toBe(210);
    expect(def.flex).toBe(0);
  });

  it("lets an explicit flex win over the fixed width", () => {
    const def = build({ width: 100, flex: 2 });
    expect(def.width).toBe(100);
    expect(def.flex).toBe(2);
  });

  it("passes a minimum width through while the column keeps flexing", () => {
    const def = build({ minWidth: 220 });
    expect(def.minWidth).toBe(220);
    expect(def.flex).toBeUndefined();
  });
});

describe("buildColumnDefs sorting", () => {
  it("only columns with a value are sortable, and the client never reorders them", () => {
    const sortable = build({ value: (row) => row.name });
    const plain = build({});

    expect(sortable.sortable).toBe(true);
    // AG Grid types `comparator` as a function or a map of comparators per sort type; ours is always a function.
    const comparator = sortable.comparator as unknown as (a: unknown, b: unknown) => number;
    expect(typeof comparator).toBe("function");
    expect(comparator("a", "b")).toBe(0);
    expect(comparator("b", "a")).toBe(0);

    expect(plain.sortable).toBe(false);
    expect(plain.comparator).toBeUndefined();
  });
});
