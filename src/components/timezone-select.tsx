"use client";

import { useMemo, useState } from "react";
import { useBrowserTimezone } from "@/lib/use-browser-timezone";

// Native select: submits with the form as-is and stays accessible with ~400 options.
export function TimezoneSelect({
  id,
  name = "timezone",
  defaultValue,
}: {
  id: string;
  name?: string;
  defaultValue?: string;
}) {
  const browserTimezone = useBrowserTimezone();
  const [value, setValue] = useState(defaultValue ?? browserTimezone);

  const allZones = useMemo(
    () => (typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : []),
    [],
  );
  // A stored zone that the browser does not list (for example "UTC") must still be selectable.
  const options = value && !allZones.includes(value) ? [value, ...allZones] : allZones;

  return (
    <select
      id={id}
      name={name}
      value={value}
      onChange={(event) => setValue(event.target.value)}
      className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
    >
      {options.map((zone) => (
        <option key={zone} value={zone}>
          {zone}
        </option>
      ))}
    </select>
  );
}
