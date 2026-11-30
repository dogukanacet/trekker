import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: {
    // Plain process.env instead of env(): env() throws when the variable is missing,
    // and `prisma generate` also runs in places that have no database (CI checks job).
    url: process.env.DATABASE_URL ?? "",
  },
});
