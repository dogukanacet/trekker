import type { Driver, Route, Vehicle } from "@/generated/prisma/client";

// Select options of the dispatch dialogs, built by the page.
export type VehicleOption = Vehicle & { depot: { timezone: string } };
export type DriverOption = Driver;
export type RouteOption = Route & { suggestedMinutes: number };
