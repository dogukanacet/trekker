import { useSyncExternalStore } from "react";

const subscribe = () => () => {};
const getSnapshot = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
// Empty on the server and during hydration, so the markup never mismatches.
const getServerSnapshot = () => "";

export function useBrowserTimezone(): string {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
