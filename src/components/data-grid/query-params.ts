export type GridFilterSyncConfig =
  | { colId: string; type: "text"; paramKey: string }
  | { colId: string; type: "multiselect"; paramKey: string }
  | { colId: string; type: "dateRange"; paramKeyFrom: string; paramKeyTo: string };

export type QueryUpdate = {
  // The full query string to write (without "?"); only meaningful when `changed` is true.
  query: string;
  changed: boolean;
};

function finish(before: URLSearchParams, params: URLSearchParams): QueryUpdate {
  const changed = params.toString() !== before.toString();
  // A page number means something else once the result set changed, so start again from the first page.
  if (changed) params.delete("page");
  return { query: params.toString(), changed };
}

/**
 * Applies the grid's filter models to the *current* query string. Everything the grid does not own
 * (page size, page, sorting) is kept as it is, and when nothing differs `changed` is false so the
 * caller can skip the navigation entirely.
 */
export function buildFilterQuery(
  search: string,
  filters: GridFilterSyncConfig[],
  models: Record<string, unknown>,
): QueryUpdate {
  const before = new URLSearchParams(search);
  const params = new URLSearchParams(search);

  for (const config of filters) {
    const model = models[config.colId];

    if (config.type === "text") {
      if (typeof model === "string" && model !== "") params.set(config.paramKey, model);
      else params.delete(config.paramKey);
    } else if (config.type === "multiselect") {
      if (Array.isArray(model) && model.length > 0) params.set(config.paramKey, model.join(","));
      else params.delete(config.paramKey);
    } else {
      const range = (model ?? null) as { from?: string | null; to?: string | null } | null;
      if (range?.from) params.set(config.paramKeyFrom, range.from);
      else params.delete(config.paramKeyFrom);
      if (range?.to) params.set(config.paramKeyTo, range.to);
      else params.delete(config.paramKeyTo);
    }
  }

  return finish(before, params);
}

// Same idea for sorting: write the grid's sort state to the current query, and only when it differs.
export function buildSortQuery(
  search: string,
  sort: { colId: string; sort: "asc" | "desc" } | null,
): QueryUpdate {
  const before = new URLSearchParams(search);
  const params = new URLSearchParams(search);

  if (sort) {
    params.set("sortBy", sort.colId);
    params.set("sortOrder", sort.sort);
  } else {
    params.delete("sortBy");
    params.delete("sortOrder");
  }

  return finish(before, params);
}
