"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";

const ENDPOINT = "/api/events/dispatches";
const REFRESH_DEBOUNCE_MS = 300;
const ANNOUNCE_CLEAR_MS = 3000;
const BACKOFF_START_MS = 3000;
const BACKOFF_MAX_MS = 60_000;

type Timer = ReturnType<typeof setTimeout>;

export function LiveDispatchUpdates() {
  const t = useTranslations("Dispatches");
  const router = useRouter();
  const [announced, setAnnounced] = useState(false);

  // The router object may change identity between renders; a ref keeps the connection from being recreated.
  const routerRef = useRef(router);
  useEffect(() => {
    routerRef.current = router;
  }, [router]);

  useEffect(() => {
    let source: EventSource | null = null;
    let refreshTimer: Timer | undefined;
    let retryTimer: Timer | undefined;
    let announceTimer: Timer | undefined;
    let backoff = BACKOFF_START_MS;
    // True after a gap in the stream (hidden tab, manual reconnect) where events may have been missed.
    let needsCatchUp = false;
    // Set after the server revoked the session; SessionRefresher takes care of signing out.
    let stopped = false;

    // Bursts of events (e.g. several status changes) collapse into a single refresh.
    const scheduleRefresh = () => {
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => routerRef.current.refresh(), REFRESH_DEBOUNCE_MS);
    };

    const announce = () => {
      setAnnounced(true);
      clearTimeout(announceTimer);
      announceTimer = setTimeout(() => setAnnounced(false), ANNOUNCE_CLEAR_MS);
    };

    const close = () => {
      source?.close();
      source = null;
      clearTimeout(retryTimer);
    };

    const connect = () => {
      if (stopped || source) return;
      const es = new EventSource(ENDPOINT);
      source = es;

      es.onopen = () => {
        backoff = BACKOFF_START_MS;
        if (needsCatchUp) {
          needsCatchUp = false;
          scheduleRefresh();
        }
      };

      es.addEventListener("dispatch", () => {
        scheduleRefresh();
        announce();
      });

      es.addEventListener("revoked", () => {
        stopped = true;
        close();
      });

      es.onerror = () => {
        // CONNECTING: the stream just ended (the server closes it before the function limit)
        // and the browser reconnects by itself, sending Last-Event-ID, so nothing is lost.
        if (es.readyState !== EventSource.CLOSED) return;

        // CLOSED: permanent failure (401, 429, 503, ...). Retry manually with backoff.
        // A new EventSource has no Last-Event-ID, so refresh once after reconnecting.
        close();
        needsCatchUp = true;
        retryTimer = setTimeout(connect, backoff);
        backoff = Math.min(backoff * 2, BACKOFF_MAX_MS);
      };
    };

    // Background tabs would hold a connection (and poll Redis) for nothing.
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        close();
        needsCatchUp = true;
      } else {
        connect();
      }
    };

    if (document.visibilityState !== "hidden") connect();
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      stopped = true;
      close();
      clearTimeout(refreshTimer);
      clearTimeout(announceTimer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  return (
    <div role="status" aria-live="polite" className="sr-only">
      {announced ? t("liveUpdated") : ""}
    </div>
  );
}
