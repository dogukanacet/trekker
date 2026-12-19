"use client";

import { useCallback } from "react";
import type { RefObject } from "react";
import { useRouter, usePathname } from "@/i18n/navigation";
import { useSearchParams } from "next/navigation";
import type { AgGridReact } from "ag-grid-react";
import { buildFilterQuery, buildSortQuery, type GridFilterSyncConfig } from "./query-params";

export type { GridFilterSyncConfig } from "./query-params";

export function useGridQuerySync(
  gridRef: RefObject<AgGridReact | null>,
  filters: GridFilterSyncConfig[],
) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const applyInitialState = useCallback(async () => {
    const api = gridRef.current?.api;
    if (!api) return;

    const sortBy = searchParams.get("sortBy");
    const sortOrder = searchParams.get("sortOrder");
    if (sortBy) {
      api.applyColumnState({
        state: [{ colId: sortBy, sort: sortOrder === "desc" ? "desc" : "asc" }],
        defaultState: { sort: null },
      });
    }

    for (const config of filters) {
      if (config.type === "text") {
        const value = searchParams.get(config.paramKey);
        if (value) await api.setColumnFilterModel(config.colId, value);
      } else if (config.type === "multiselect") {
        const value = searchParams.get(config.paramKey);
        if (value) await api.setColumnFilterModel(config.colId, value.split(","));
      } else if (config.type === "dateRange") {
        const from = searchParams.get(config.paramKeyFrom);
        const to = searchParams.get(config.paramKeyTo);
        if (from || to)
          await api.setColumnFilterModel(config.colId, { from: from ?? null, to: to ?? null });
      }
    }

    api.onFilterChanged();
  }, [gridRef, searchParams, filters]);

  // The URL can change while an async handler is waiting (page size, pagination), so the query is
  // always read from the address bar at the moment of writing, never from a render-time snapshot.
  // A write that would not change anything is skipped: on first load the grid only restates what
  // the URL already says, and navigating then would re-render the rows for nothing.
  const writeQuery = useCallback(
    (query: string) => {
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [router, pathname],
  );

  const handleSortChanged = useCallback(() => {
    const api = gridRef.current?.api;
    if (!api) return;

    const sorted = api.getColumnState().find((col) => col.sort);
    const update = buildSortQuery(
      window.location.search,
      sorted ? { colId: sorted.colId, sort: sorted.sort === "desc" ? "desc" : "asc" } : null,
    );
    if (update.changed) writeQuery(update.query);
  }, [gridRef, writeQuery]);

  const handleFilterChanged = useCallback(async () => {
    const api = gridRef.current?.api;
    if (!api) return;

    const models: Record<string, unknown> = {};
    for (const config of filters) {
      models[config.colId] = await api.getColumnFilterModel(config.colId);
    }

    // Read after the awaits above: that is the latest URL, not the one from when the event fired.
    const update = buildFilterQuery(window.location.search, filters, models);
    if (update.changed) writeQuery(update.query);
  }, [gridRef, filters, writeQuery]);

  return { applyInitialState, handleSortChanged, handleFilterChanged };
}
