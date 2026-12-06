import * as Sentry from "@sentry/nextjs";
import { auth } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { passesRateLimits } from "@/lib/rate-limit";
import {
  acquireConnection,
  canReceive,
  getLatestEventId,
  readDispatchEvents,
  releaseConnection,
} from "@/lib/realtime/dispatch-events";
import { isSessionUserValid } from "@/lib/session-validity";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const POLL_MS = 2000;
const HEARTBEAT_MS = 15_000;
// DB re-check of role and demo expiry; same cadence as SessionRefresher.
const VALIDATE_MS = 30_000;
// Close before the platform kills the function; EventSource reconnects with Last-Event-ID.
const MAX_LIFETIME_MS = 270_000;
const STREAM_ID_PATTERN = /^\d+-\d+$/;

function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    }
    signal.addEventListener("abort", done);
  });
}

export async function GET(req: Request) {
  // Tenant and role come from the session only, never from the request.
  const session = await auth();
  const user = session?.user;
  const tenantId = user?.tenantId;
  if (!user || !tenantId) return new Response("Unauthorized", { status: 401 });

  const demoExpiresAt = user.demoExpiresAt;
  const isDemoExpired = () => typeof demoExpiresAt === "number" && Date.now() > demoExpiresAt;
  if (isDemoExpired()) return new Response("Unauthorized", { status: 401 });

  if (!hasPermission(user.role, "dispatches", "read")) {
    return new Response("Forbidden", { status: 403 });
  }

  // Reject immediately if the role changed or the demo expired since the token was issued.
  if (!(await isSessionUserValid(user.id, user.role))) {
    return new Response("Unauthorized", { status: 401 });
  }

  if (!(await passesRateLimits([["sseUser", user.id]]))) {
    return new Response("Too many requests", { status: 429 });
  }

  const slot = await acquireConnection(tenantId);
  if (slot === "full") return new Response("Too many connections", { status: 429 });
  if (slot === "unavailable") return new Response("Live updates unavailable", { status: 503 });

  // Only well-formed stream IDs are accepted; anything else starts from "now".
  const headerId = req.headers.get("last-event-id");
  const resumeId = headerId && STREAM_ID_PATTERN.test(headerId) ? headerId : null;

  const encoder = new TextEncoder();
  const { role, driverId } = user;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (chunk: string) => {
        if (!closed) controller.enqueue(encoder.encode(chunk));
      };
      const abort = new AbortController();
      req.signal.addEventListener("abort", () => abort.abort());

      try {
        let cursor = resumeId ?? (await getLatestEventId(tenantId));
        // Sets the reconnect delay and the starting Last-Event-ID even if no event arrives.
        send(`retry: 3000\nid: ${cursor}\n\n`);

        const startedAt = Date.now();
        let lastBeat = startedAt;

        let lastValidated = startedAt;

        while (!abort.signal.aborted && Date.now() - startedAt < MAX_LIFETIME_MS) {
          if (isDemoExpired()) break;

          if (Date.now() - lastValidated >= VALIDATE_MS) {
            lastValidated = Date.now();
            if (!(await isSessionUserValid(user.id, role))) {
              // Tells the client to stop reconnecting; SessionRefresher then signs the user out.
              send("event: revoked\ndata: {}\n\n");
              break;
            }
          }

          const events = await readDispatchEvents(tenantId, cursor);
          for (const event of events) {
            // The cursor advances even for filtered events, so they are never re-read.
            cursor = event.id;
            if (!canReceive(event, role, driverId)) continue;
            send(`id: ${event.id}\nevent: dispatch\ndata: ${JSON.stringify(event.payload)}\n\n`);
          }

          if (Date.now() - lastBeat >= HEARTBEAT_MS) {
            send(": ping\n\n");
            lastBeat = Date.now();
          }
          await sleep(POLL_MS, abort.signal);
        }

        // Persist the final cursor on the client before closing.
        send(`id: ${cursor}\n\n`);
      } catch (error) {
        console.error("[realtime] stream failed", error);
        Sentry.captureException(error);
      } finally {
        closed = true;
        await releaseConnection(tenantId);
        try {
          controller.close();
        } catch {
          // Already closed by the client.
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
