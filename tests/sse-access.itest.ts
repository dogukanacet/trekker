import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

// Hoisted above the imports, so the route sees the mocked session.
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createDemoTenant } from "@/lib/demo/create-demo";
import { deleteDemoTenants } from "@/lib/demo/cleanup";
import { GET } from "@/app/api/events/dispatches/route";

const createdIds: string[] = [];

async function newDemo() {
  const demo = await createDemoTenant(prisma);
  createdIds.push(demo.tenantId);
  return demo;
}

function signIn(user: Record<string, unknown> | null) {
  vi.mocked(auth).mockResolvedValue((user ? { user, expires: "" } : null) as never);
}

const request = () => new Request("http://localhost/api/events/dispatches");

beforeEach(() => {
  vi.mocked(auth).mockReset();
});

afterAll(async () => {
  await deleteDemoTenants(prisma, createdIds);
  await prisma.$disconnect();
});

// Every case below is rejected before the route touches Redis, so no Upstash is needed here.
describe("GET /api/events/dispatches access control", () => {
  it("rejects a request without a session", async () => {
    signIn(null);
    expect((await GET(request())).status).toBe(401);
  });

  it("rejects a session whose demo has expired", async () => {
    const demo = await newDemo();
    signIn({
      id: demo.userIds.ADMIN,
      tenantId: demo.tenantId,
      role: "ADMIN",
      demoExpiresAt: Date.now() - 1000,
    });
    expect((await GET(request())).status).toBe(401);
  });

  it("rejects a role without read access to dispatches", async () => {
    const demo = await newDemo();
    signIn({ id: demo.userIds.ADMIN, tenantId: demo.tenantId, role: undefined });
    expect((await GET(request())).status).toBe(403);
  });

  it("rejects a session whose role changed in the database", async () => {
    const demo = await newDemo();
    // The token still says DISPATCHER, the database says ADMIN for this user.
    signIn({ id: demo.userIds.ADMIN, tenantId: demo.tenantId, role: "DISPATCHER" });
    expect((await GET(request())).status).toBe(401);
  });

  it("rejects a valid-looking session once the demo tenant expired in the database", async () => {
    const demo = await newDemo();
    await prisma.tenant.update({
      where: { id: demo.tenantId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    signIn({ id: demo.userIds.ADMIN, tenantId: demo.tenantId, role: "ADMIN" });
    expect((await GET(request())).status).toBe(401);
  });
});
