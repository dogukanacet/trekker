import { createPrismaClient } from "@/lib/prisma-client";

// Derive the type from the factory so the global and the fresh instance are the same type.
// Annotating the global as a plain PrismaClient would make `prisma` a union of two
// different generic instantiations and break the typing of $transaction callbacks.
type PrismaClientInstance = ReturnType<typeof createPrismaClient>;

// Prevent multiple PrismaClient instances from being created during hot reload
// in Next.js development mode by using a global singleton pattern.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClientInstance };

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
