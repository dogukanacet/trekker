"use client";

import { useId } from "react";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRouter, usePathname } from "@/i18n/navigation";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from "@/lib/pagination";
import type { DataGridPagination } from "./data-grid";

export function PaginationControls({ page, pageSize, totalCount }: DataGridPagination) {
  const t = useTranslations("Common");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const pageSizeId = useId();

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  const goToPage = (nextPage: number) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("page", String(nextPage));
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  const changePageSize = (nextSize: number) => {
    const params = new URLSearchParams(searchParams.toString());
    // A page number means something else at another size, so start again from the first page.
    params.delete("page");
    // The default stays out of the URL to keep shared links short.
    if (nextSize === DEFAULT_PAGE_SIZE) params.delete("pageSize");
    else params.set("pageSize", String(nextSize));
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-1 py-3">
      <span className="text-sm text-muted-foreground">
        {t("pageInfo", { page, totalPages, totalCount })}
      </span>
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2">
          <label htmlFor={pageSizeId} className="text-sm text-muted-foreground">
            {t("rowsPerPage")}
          </label>
          <select
            id={pageSizeId}
            value={pageSize}
            onChange={(event) => changePageSize(Number(event.target.value))}
            className="h-9 rounded-md border border-input bg-transparent px-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
          >
            {PAGE_SIZE_OPTIONS.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon"
            aria-label={t("previousPage")}
            disabled={page <= 1}
            onClick={() => goToPage(page - 1)}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label={t("nextPage")}
            disabled={page >= totalPages}
            onClick={() => goToPage(page + 1)}
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}
