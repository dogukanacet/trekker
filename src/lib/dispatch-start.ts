import { getDayRange } from "./depot-time";

export type StartWindow = {
  allowed: boolean;
  // The instant the dispatch's calendar day begins in the depot's time zone.
  availableFrom: Date;
};

/**
 * A dispatch can be started from the moment its own calendar day begins in the depot's time zone.
 * Starting late (a day that is already over) is fine; starting before the planned day is not.
 * People who may edit dispatches are exempt, see advanceDispatchStatus.
 */
export function getStartWindow(
  dispatchDate: Date,
  timezone: string,
  now: Date = new Date(),
): StartWindow {
  const availableFrom = getDayRange(timezone, dispatchDate).start;
  return { allowed: now.getTime() >= availableFrom.getTime(), availableFrom };
}
