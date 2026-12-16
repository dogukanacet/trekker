export type FilterFieldConfig =
  | { key: string; field: string; type: "text" }
  | { key: string; field: string; type: "exact" }
  // `allowed` whitelists the accepted values (use it for enum columns); anything else is dropped,
  // because an unknown enum value makes Prisma throw and the page fail.
  | { key: string; field: string; type: "in"; allowed?: readonly string[] }
  // Default: calendar days (stored as UTC midnight), both ends inclusive.
  // `instant: true` is for timestamps: a date-only end value then includes the whole end day.
  | { key: string; field: string; type: "dateRange"; instant?: boolean };

export type SearchParamsFromFilters<T extends readonly { key: string; type: string }[]> = {
  [
    K in T[number] as K["type"] extends "dateRange" ? `${K["key"]}From` | `${K["key"]}To` : K["key"]
  ]?: string;
};

// One request must not be able to ship an unbounded list of values to the database.
const MAX_IN_VALUES = 100;
// Dates outside this window are almost certainly typos or probes, and some would overflow the column.
const MIN_YEAR = 1900;
const MAX_YEAR = 2999;
const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function parseFilterDate(value: string | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const year = date.getUTCFullYear();
  return year >= MIN_YEAR && year <= MAX_YEAR ? date : null;
}

function buildDateRange(from: string | undefined, to: string | undefined, instant: boolean) {
  const range: { gte?: Date; lte?: Date; lt?: Date } = {};

  const fromDate = parseFilterDate(from);
  // A date-only value is UTC midnight, which is also the start of that day.
  if (fromDate) range.gte = fromDate;

  const toDate = parseFilterDate(to);
  if (toDate) {
    if (instant && to && DATE_ONLY.test(to)) {
      // "To 31 Dec" means through the end of 31 Dec for a timestamp, not just its first instant.
      range.lt = new Date(toDate.getTime() + DAY_MS);
    } else {
      range.lte = toDate;
    }
  }

  return Object.keys(range).length > 0 ? range : null;
}

export function buildPrismaWhereParams(
  searchParams: Record<string, string | undefined>,
  fields: FilterFieldConfig[],
): Record<string, unknown> {
  const where: Record<string, unknown> = {};

  for (const config of fields) {
    switch (config.type) {
      case "text": {
        const value = searchParams[config.key];
        if (value) where[config.field] = { contains: value, mode: "insensitive" };
        break;
      }
      case "exact": {
        const value = searchParams[config.key];
        if (value) where[config.field] = value;
        break;
      }
      case "in": {
        const value = searchParams[config.key];
        if (!value) break;
        const allowed = config.allowed;
        const values = value
          .split(",")
          .map((item) => item.trim())
          .filter((item) => item !== "" && (!allowed || allowed.includes(item)))
          .slice(0, MAX_IN_VALUES);
        if (values.length > 0) where[config.field] = { in: values };
        break;
      }
      case "dateRange": {
        const range = buildDateRange(
          searchParams[`${config.key}From`],
          searchParams[`${config.key}To`],
          config.instant ?? false,
        );
        if (range) where[config.field] = range;
        break;
      }
    }
  }

  return where;
}
