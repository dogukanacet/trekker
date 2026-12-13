"use client";

import { useEffect, useState } from "react";
import * as dispatchActions from "@/app/[locale]/(dashboard)/dispatches/actions";
import { dispatchStatusColors } from "@/lib/status-colors";
import { useLocale, useTranslations } from "next-intl";
import type { DispatchStatus } from "@/generated/prisma/client";
import { formatDateTimeInTimezone } from "@/lib/depot-time";

type HistoryEntry = { id: string; status: DispatchStatus; changedAt: Date };

export function DispatchDetailPanel({
  dispatchId,
  timezone,
}: {
  dispatchId: string;
  // Time zone of the dispatch's depot; the history is shown on that wall clock, like the grid's date column.
  timezone?: string | null;
}) {
  const t = useTranslations("Dispatches");
  const locale = useLocale();
  const [history, setHistory] = useState<HistoryEntry[] | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const statusLabels: Record<DispatchStatus, string> = {
    PLANNED: t("planned"),
    IN_PROGRESS: t("inProgress"),
    COMPLETED: t("completed"),
    CANCELLED: t("cancelled"),
  };

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError(null);

    dispatchActions.getDispatchDetail(dispatchId).then((result) => {
      if (cancelled) return;
      if (result.error) setError(result.error);
      else setHistory(result.history);
      setIsLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [dispatchId]);

  const formatChangedAt = (value: Date) => {
    const date = new Date(value);
    return timezone ? formatDateTimeInTimezone(date, timezone, locale) : date.toLocaleString();
  };

  if (isLoading) return <div className="text-sm text-muted-foreground">{t("loadingHistory")}</div>;
  if (error) return <div className="text-sm text-destructive">{error}</div>;
  if (!history || history.length === 0) {
    return <div className="text-sm text-muted-foreground">{t("noHistory")}</div>;
  }

  return (
    <div className="space-y-1">
      <p className="text-sm font-medium mb-2">{t("statusHistory")}</p>
      <ul className="relative border-l pl-4 space-y-4">
        {history.map((entry, index) => (
          <li key={entry.id} className="relative">
            <span
              className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full border-2 border-background"
              style={{ backgroundColor: index === history.length - 1 ? "currentColor" : undefined }}
            />
            <span
              className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${dispatchStatusColors[entry.status]}`}
            >
              {statusLabels[entry.status]}
            </span>
            <p className="text-xs text-muted-foreground mt-1" title={timezone ?? undefined}>
              {formatChangedAt(entry.changedAt)}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
