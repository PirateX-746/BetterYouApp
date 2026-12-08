"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { API_UNREACHABLE_EVENT, apiIsHealthy } from "@/lib/maintenance";

const RETRY_MS = 5_000;

/**
 * Full-screen "we're updating" notice while the server is unreachable —
 * e.g. the minute or two a deploy takes. Shown only after a health check
 * confirms the API is really down (a single dropped request doesn't count),
 * then re-checks every few seconds and reloads the page once the server is
 * back, so the new version of the app is loaded too.
 */
export default function ServerUpdatingOverlay() {
  const [down, setDown] = useState(false);
  const checking = useRef(false);

  useEffect(() => {
    const onUnreachable = async () => {
      if (checking.current) return;
      checking.current = true;
      const healthy = await apiIsHealthy();
      checking.current = false;
      if (!healthy) setDown(true);
    };
    window.addEventListener(API_UNREACHABLE_EVENT, onUnreachable);
    return () => window.removeEventListener(API_UNREACHABLE_EVENT, onUnreachable);
  }, []);

  useEffect(() => {
    if (!down) return;
    let stopped = false;
    const tick = async () => {
      if (stopped) return;
      if (await apiIsHealthy()) {
        window.location.reload();
        return;
      }
      if (!stopped) timer = window.setTimeout(tick, RETRY_MS);
    };
    let timer = window.setTimeout(tick, RETRY_MS);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [down]);

  if (!down) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="server-updating-title"
      className="fixed inset-0 z-[100] grid place-items-center bg-bg-page/95 backdrop-blur-sm p-6"
    >
      <div className="max-w-sm text-center">
        <div className="mx-auto mb-5 size-14 rounded-2xl bg-primary/10 grid place-items-center">
          <RefreshCw size={26} className="text-primary" aria-hidden />
        </div>
        <h2 id="server-updating-title" className="text-xl font-semibold text-text-primary">
          BetterYou is updating
        </h2>
        <p className="mt-2 text-sm text-text-secondary leading-relaxed">
          We&apos;re putting a new version live. The app will be back in a few
          minutes — this page will reload by itself. Nothing you&apos;ve already
          saved is affected.
        </p>
        <p className="mt-5 inline-flex items-center gap-2 text-xs text-text-secondary">
          <Loader2 size={14} className="animate-spin" aria-hidden />
          Checking again every few seconds…
        </p>
        <div className="mt-5">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="h-10 px-4 rounded-lg border border-border bg-bg-card text-sm font-medium text-text-primary hover:bg-bg-hover transition"
          >
            Try now
          </button>
        </div>
      </div>
    </div>
  );
}
