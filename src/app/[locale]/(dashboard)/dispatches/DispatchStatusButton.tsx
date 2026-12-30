"use client";

import { useId, useState } from "react";
import type { DispatchStatus } from "@/generated/prisma/client";
import { Check, Loader2, Play } from "lucide-react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { advanceDispatchStatus } from "@/app/[locale]/(dashboard)/dispatches/actions";
import { NEXT_DISPATCH_STATUS } from "@/lib/dispatch-status";
import { getStartWindow } from "@/lib/dispatch-start";
import { formatDateInTimezone } from "@/lib/depot-time";

export function DispatchStatusButton({
  dispatchId,
  status,
  date,
  timezone,
  canStartEarly = false,
}: {
  dispatchId: string;
  status: DispatchStatus;
  // Date and depot time zone of the dispatch. Without them the button does not gate anything itself
  // (the server always enforces the rule), which suits lists that only show today's dispatches.
  date?: Date | string | null;
  timezone?: string | null;
  // Mirrors the server: people who may edit dispatches can start one before its planned day.
  canStartEarly?: boolean;
}) {
  const t = useTranslations("Dispatches");
  const locale = useLocale();
  const descriptionId = useId();
  const [isPending, setIsPending] = useState(false);

  // Only PLANNED and IN_PROGRESS have a next step; finished or cancelled rows get no button.
  if (!NEXT_DISPATCH_STATUS[status]) return null;
  const isStart = status === "PLANNED";

  const startWindow = isStart && date && timezone ? getStartWindow(new Date(date), timezone) : null;
  const isTooEarly = !!startWindow && !startWindow.allowed && !canStartEarly;
  const tooEarlyMessage =
    isTooEarly && startWindow && timezone
      ? t("startAvailableFrom", {
          date: formatDateInTimezone(startWindow.availableFrom, timezone, locale),
        })
      : null;

  const handleClick = async () => {
    if (isTooEarly) return;
    setIsPending(true);
    // Sends the status the user saw; the server rejects the request if it changed in the meantime.
    const result = await advanceDispatchStatus(dispatchId, status, { error: null, success: false });
    setIsPending(false);

    if (result.error) {
      toast.error(result.error);
    } else {
      toast.success(isStart ? t("startedToast") : t("completedToast"));
    }
  };

  return (
    <>
      {/* aria-disabled instead of disabled: the button stays focusable, so the reason can be read. */}
      <Button
        variant="outline"
        size="sm"
        disabled={isPending}
        aria-disabled={isTooEarly || undefined}
        aria-describedby={tooEarlyMessage ? descriptionId : undefined}
        title={tooEarlyMessage ?? undefined}
        className={isTooEarly ? "cursor-not-allowed opacity-50" : undefined}
        onClick={handleClick}
      >
        {isPending ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : isStart ? (
          <Play className="h-4 w-4" />
        ) : (
          <Check className="h-4 w-4" />
        )}
        {isStart ? t("startAction") : t("completeAction")}
      </Button>
      {tooEarlyMessage && (
        <span id={descriptionId} className="sr-only">
          {tooEarlyMessage}
        </span>
      )}
    </>
  );
}
