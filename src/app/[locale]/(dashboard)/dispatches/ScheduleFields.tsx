"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useTranslations } from "next-intl";

export function ScheduleFields({
  timezone,
  start,
  end,
  onStartChange,
  onEndChange,
}: {
  // Depot time zone of the selected vehicle; undefined until a vehicle is chosen.
  timezone: string | undefined;
  start: string;
  end: string;
  onStartChange: (value: string) => void;
  onEndChange: (value: string) => void;
}) {
  const t = useTranslations("Dispatches");

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="start">{t("start")}</Label>
        <Input
          id="start"
          name="start"
          type="datetime-local"
          required
          value={start}
          onChange={(event) => onStartChange(event.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="end">{t("end")}</Label>
        <Input
          id="end"
          name="end"
          type="datetime-local"
          required
          min={start}
          value={end}
          onChange={(event) => onEndChange(event.target.value)}
        />
      </div>
      {timezone && (
        <p className="text-xs text-muted-foreground">{t("timezoneHint", { timezone })}</p>
      )}
    </div>
  );
}
