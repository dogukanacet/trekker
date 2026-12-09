import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { createDemoTenant } from "@/lib/demo/create-demo";
import { deleteDemoTenants } from "@/lib/demo/cleanup";
import { isSessionUserValid } from "@/lib/session-validity";

const createdIds: string[] = [];

async function newDemo() {
  const demo = await createDemoTenant(prisma);
  createdIds.push(demo.tenantId);
  return demo;
}

afterAll(async () => {
  await deleteDemoTenants(prisma, createdIds);
  await prisma.$disconnect();
});

describe("isSessionUserValid", () => {
  it("accepts a user whose role matches and whose demo is still running", async () => {
    const demo = await newDemo();
    expect(await isSessionUserValid(demo.userIds.ADMIN, "ADMIN")).toBe(true);
  });

  it("rejects a session whose role no longer matches the database", async () => {
    const demo = await newDemo();
    await prisma.user.update({ where: { id: demo.userIds.DISPATCHER }, data: { role: "DRIVER" } });
    expect(await isSessionUserValid(demo.userIds.DISPATCHER, "DISPATCHER")).toBe(false);
  });

  it("rejects an unknown user", async () => {
    expect(await isSessionUserValid("no-such-user", "ADMIN")).toBe(false);
  });

  it("rejects a user of an expired demo tenant even before the cleanup ran", async () => {
    const demo = await newDemo();
    await prisma.tenant.update({
      where: { id: demo.tenantId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect(await isSessionUserValid(demo.userIds.ADMIN, "ADMIN")).toBe(false);
  });

  it("ignores the expiry date of a tenant that is not a demo", async () => {
    const demo = await newDemo();
    await prisma.tenant.update({
      where: { id: demo.tenantId },
      data: { isDemo: false, expiresAt: new Date(Date.now() - 1000) },
    });
    expect(await isSessionUserValid(demo.userIds.ADMIN, "ADMIN")).toBe(true);
  });
});
