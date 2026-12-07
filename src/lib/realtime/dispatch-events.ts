import { Redis } from "@upstash/redis";
import * as Sentry from "@sentry/nextjs";
import type { DispatchStatus } from "@/generated/prisma/client";

export type DispatchEventType = "created" | "updated" | "status" | "deleted";

export type DispatchEventInput = {
  type: DispatchEventType;
  dispatchId: string;
  status?: DispatchStatus | null;
  driverId: string;
  // Set when the driver changed, so the previous driver's list also refreshes.
  prevDriverId?: string | null;
};

// What the browser receives: identifiers only, the client refetches via router.refresh().
export type DispatchEventPayload = {
  type: DispatchEventType;
  dispatchId: string;
  status: string | null;
};

export type StoredDispatchEvent = {
  id: string; // Redis stream ID, used as the SSE event id
  payload: DispatchEventPayload;
  driverId: string;
  prevDriverId: string;
};

const STREAM_MAX_LEN = 500;
const STREAM_TTL_SECONDS = 60 * 60 * 48; // demo tenants live 24h, so the stream must not outlive them for long
const MAX_CONNECTIONS_PER_TENANT = 20;
const CONNECTION_TTL_SECONDS = 330; // slightly above the 300s function limit, so leaked counters expire

const EVENT_TYPES: readonly string[] = ["created", "updated", "status", "deleted"];

let redis: Redis | null | undefined;

function getRedis() {
  if (redis !== undefined) return redis;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  try {
    // Deserialization off: stream values must stay plain strings (IDs like "123" are not numbers).
    redis = url && token ? new Redis({ url, token, automaticDeserialization: false }) : null;
  } catch (error) {
    Sentry.captureException(error);
    redis = null;
  }
  return redis;
}

const streamKey = (tenantId: string) => `dispatch-events:${tenantId}`;
const connectionKey = (tenantId: string) => `sse-conn:${tenantId}`;

// Must be called AFTER the DB transaction committed. Never throws: a failed publish must not break the action.
export async function publishDispatchEvent(tenantId: string, event: DispatchEventInput) {
  const client = getRedis();
  if (!client) return;
  try {
    const key = streamKey(tenantId);
    await client
      .pipeline()
      .xadd(
        key,
        "*",
        {
          type: event.type,
          dispatchId: event.dispatchId,
          status: event.status ?? "",
          driverId: event.driverId,
          prevDriverId: event.prevDriverId ?? "",
        },
        { trim: { type: "MAXLEN", threshold: STREAM_MAX_LEN, comparison: "~" } },
      )
      .expire(key, STREAM_TTL_SECONDS)
      .exec();
  } catch (error) {
    console.error("[realtime] publish failed", error);
    Sentry.captureException(error);
  }
}

// ID of the newest entry, used as the starting cursor when the client has no Last-Event-ID.
export async function getLatestEventId(tenantId: string): Promise<string> {
  const client = getRedis();
  if (!client) return "0-0";
  const latest = await client.xrevrange(streamKey(tenantId), "+", "-", 1);
  return Object.keys(latest ?? {})[0] ?? "0-0";
}

export async function readDispatchEvents(
  tenantId: string,
  afterId: string,
): Promise<StoredDispatchEvent[]> {
  const client = getRedis();
  if (!client) return [];
  const raw = await client.xread(streamKey(tenantId), afterId);
  return parseXRead(raw);
}

// Expected raw shape: [[streamKey, [[entryId, [field, value, ...]], ...]]]
function parseXRead(raw: unknown): StoredDispatchEvent[] {
  const out: StoredDispatchEvent[] = [];
  if (!Array.isArray(raw)) return out;

  for (const stream of raw) {
    const entries = Array.isArray(stream) ? stream[1] : undefined;
    if (!Array.isArray(entries)) continue;

    for (const entry of entries) {
      if (!Array.isArray(entry)) continue;
      const [id, flat] = entry;
      if (typeof id !== "string" || !Array.isArray(flat)) continue;

      const fields: Record<string, string> = {};
      for (let i = 0; i + 1 < flat.length; i += 2) {
        fields[String(flat[i])] = String(flat[i + 1]);
      }
      if (!EVENT_TYPES.includes(fields.type ?? "")) continue;

      out.push({
        id,
        payload: {
          type: fields.type as DispatchEventType,
          dispatchId: fields.dispatchId ?? "",
          status: fields.status ? fields.status : null,
        },
        driverId: fields.driverId ?? "",
        prevDriverId: fields.prevDriverId ?? "",
      });
    }
  }
  return out;
}

// Drivers only receive events of their own dispatches (including ones just reassigned away from them).
export function canReceive(
  event: StoredDispatchEvent,
  role: string | undefined,
  driverId: string | null | undefined,
) {
  if (role !== "DRIVER") return true;
  if (!driverId) return false;
  return event.driverId === driverId || event.prevDriverId === driverId;
}

// Per-tenant cap on concurrent SSE connections.
export async function acquireConnection(tenantId: string): Promise<"ok" | "full" | "unavailable"> {
  const client = getRedis();
  if (!client) return "unavailable";
  try {
    const key = connectionKey(tenantId);
    const [count] = await client
      .pipeline()
      .incr(key)
      .expire(key, CONNECTION_TTL_SECONDS)
      .exec<[number, number]>();
    if (count > MAX_CONNECTIONS_PER_TENANT) {
      await client.decr(key);
      return "full";
    }
    return "ok";
  } catch (error) {
    Sentry.captureException(error);
    return "unavailable";
  }
}

export async function releaseConnection(tenantId: string) {
  const client = getRedis();
  if (!client) return;
  try {
    const key = connectionKey(tenantId);
    const remaining = await client.decr(key);
    if (remaining < 0) await client.del(key);
  } catch (error) {
    Sentry.captureException(error);
  }
}
