import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { Redis } from "@upstash/redis";
import {
  acquireConnection,
  canReceive,
  publishDispatchEvent,
  readDispatchEvents,
  releaseConnection,
} from "@/lib/realtime/dispatch-events";

const url = process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN;

// Skipped in CI and wherever Upstash is not configured.
describe.skipIf(!url || !token)("dispatch events (needs Upstash)", () => {
  const tenantA = `itest-a-${randomUUID()}`;
  const tenantB = `itest-b-${randomUUID()}`;
  const tenantC = `itest-c-${randomUUID()}`;

  afterAll(async () => {
    const client = new Redis({ url: url!, token: token! });
    await client.del(
      ...[tenantA, tenantB, tenantC].flatMap((id) => [`dispatch-events:${id}`, `sse-conn:${id}`]),
    );
  });

  it("never delivers an event of tenant A to tenant B and exposes identifiers only", async () => {
    await publishDispatchEvent(tenantA, {
      type: "status",
      dispatchId: "d1",
      status: "IN_PROGRESS",
      driverId: "drv-a",
    });

    const forA = await readDispatchEvents(tenantA, "0-0");
    const forB = await readDispatchEvents(tenantB, "0-0");

    expect(forB).toEqual([]);
    expect(forA).toHaveLength(1);
    // No tenant or driver data in what the browser receives.
    expect(forA[0]!.payload).toEqual({ type: "status", dispatchId: "d1", status: "IN_PROGRESS" });
  });

  it("filters events per driver end to end", async () => {
    await publishDispatchEvent(tenantA, {
      type: "status",
      dispatchId: "d-own",
      status: "COMPLETED",
      driverId: "drv-b",
    });

    const all = await readDispatchEvents(tenantA, "0-0");
    const seenByDriverB = all.filter((e) => canReceive(e, "DRIVER", "drv-b"));
    const seenByDriverC = all.filter((e) => canReceive(e, "DRIVER", "drv-c"));
    const seenByDispatcher = all.filter((e) => canReceive(e, "DISPATCHER", null));

    expect(seenByDriverB.map((e) => e.payload.dispatchId)).toEqual(["d-own"]);
    expect(seenByDriverC).toEqual([]);
    expect(seenByDispatcher).toHaveLength(all.length);
  });

  it("resumes after a cursor, like a Last-Event-ID reconnect", async () => {
    const before = await readDispatchEvents(tenantC, "0-0");
    expect(before).toEqual([]);

    await publishDispatchEvent(tenantC, { type: "created", dispatchId: "x1", driverId: "drv-a" });
    const first = await readDispatchEvents(tenantC, "0-0");
    const cursor = first.at(-1)!.id;

    expect(await readDispatchEvents(tenantC, cursor)).toEqual([]);

    await publishDispatchEvent(tenantC, { type: "deleted", dispatchId: "x2", driverId: "drv-a" });
    const resumed = await readDispatchEvents(tenantC, cursor);
    expect(resumed.map((e) => e.payload.dispatchId)).toEqual(["x2"]);
  });

  it("caps concurrent connections per tenant and frees a slot on release", async () => {
    let result: Awaited<ReturnType<typeof acquireConnection>> = "ok";
    let acquired = 0;
    while (result === "ok" && acquired < 100) {
      result = await acquireConnection(tenantB);
      if (result === "ok") acquired++;
    }

    expect(result).toBe("full");
    expect(acquired).toBeGreaterThan(0);

    await releaseConnection(tenantB);
    expect(await acquireConnection(tenantB)).toBe("ok");
  }, 30_000);
});
