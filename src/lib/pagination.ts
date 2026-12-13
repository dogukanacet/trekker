export const DEFAULT_PAGE_SIZE = 10;

// Only these sizes are accepted from the URL: an arbitrary value would let one request load a whole table.
export const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const;

// Keeps skip (page * size) far below the 32-bit range that databases and drivers handle safely.
const MAX_PAGE = 100_000;

type SearchParamsLike = URLSearchParams | Record<string, string | string[] | undefined>;

export function parsePagination(searchParams: SearchParamsLike) {
  const get = (key: string): string | null => {
    if (searchParams instanceof URLSearchParams) return searchParams.get(key);
    const value = searchParams[key];
    return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
  };

  const rawPage = Number(get("page"));
  const rawPageSize = Number(get("pageSize"));

  const page = Number.isInteger(rawPage) && rawPage > 0 && rawPage <= MAX_PAGE ? rawPage : 1;
  const pageSize = (PAGE_SIZE_OPTIONS as readonly number[]).includes(rawPageSize)
    ? rawPageSize
    : DEFAULT_PAGE_SIZE;

  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}
