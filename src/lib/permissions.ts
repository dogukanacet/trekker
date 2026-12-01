import type { Role } from "@/generated/prisma/client";

export type Resource =
  "depots" | "vehicles" | "drivers" | "routes" | "dispatches" | "users" | "auditLog";
export type Action = "read" | "create" | "update" | "delete" | "changeStatus";

const ALL: readonly Action[] = ["read", "create", "update", "delete", "changeStatus"];

const permissions: Record<Role, Partial<Record<Resource, readonly Action[]>>> = {
  ADMIN: {
    depots: ALL,
    vehicles: ALL,
    drivers: ALL,
    routes: ALL,
    dispatches: ALL,
    users: ALL,
    auditLog: ["read"],
  },
  DISPATCHER: {
    depots: ["read"],
    vehicles: ALL,
    drivers: ALL,
    routes: ALL,
    dispatches: ALL,
  },
  DRIVER: {
    dispatches: ["read", "changeStatus"],
  },
};

export function hasPermission(role: Role | undefined, resource: Resource, action: Action): boolean {
  if (!role) return false;
  return permissions[role][resource]?.includes(action) ?? false;
}
