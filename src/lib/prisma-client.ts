import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

/**
 * Builds a client on the pg driver adapter (Prisma 7 has no built-in query engine connection).
 * The adapter does not read the `?schema=` URL parameter, so it is taken out of the URL here
 * and passed as an option. The CLI (migrate) still reads it from the URL itself, which keeps
 * the per-run schemas of the CI integration job working.
 */
export function createPrismaClient(connectionString = process.env.DATABASE_URL ?? "") {
  let url = connectionString;
  let schema: string | undefined;

  if (connectionString) {
    const parsed = new URL(connectionString);
    schema = parsed.searchParams.get("schema") ?? undefined;
    parsed.searchParams.delete("schema");
    url = parsed.toString();
  }

  const adapter = new PrismaPg(
    {
      connectionString: url,
      // Prisma 6 defaulted to a 5s connection timeout, the pg driver has none.
      connectionTimeoutMillis: 5_000,
      max: 5,
    },
    schema ? { schema } : undefined,
  );

  return new PrismaClient({ adapter });
}
