"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Wrench, X } from "lucide-react";
import { Modal } from "@/components/common/Modal";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { maintenanceWindow, type MaintenanceStatus } from "@/lib/maintenance";

const POLL_MS = 60_000;
/** The notice version (its updatedAt) the user has already acknowledged. */
const SEEN_KEY = "maintenanceNoticeSeen";
const DEFAULT_MESSAGE =
  "We're doing a short maintenance break. The app may be unavailable for a few minutes — please save your work before then.";

/**
 * Planned-maintenance notice, set by the platform team in the super admin
 * console. Pops up once per notice, then stays as a slim banner (which can
 * be hidden for the session) until the notice is switched off.
 */
export default function MaintenanceNotice() {
  const [notice, setNotice] = useState<MaintenanceStatus | null>(null);
  const [popupOpen, setPopupOpen] = useState(false);
  const [bannerHidden, setBannerHidden] = useState(false);
  const bannerRef = useRef<HTMLDivElement | null>(null);
  const showBanner = !!notice && !popupOpen && !bannerHidden;

  // Full-height pages (<Page fill>) subtract the banner's height (plus its
  // margins) so the calendar still fits one screen with the banner showing.
  useEffect(() => {
    const root = document.documentElement;
    const el = bannerRef.current;
    if (!showBanner || !el) {
      root.style.setProperty("--notice-h", "0px");
      return;
    }
    const measure = () => {
      const cs = getComputedStyle(el);
      const h = el.offsetHeight + parseFloat(cs.marginTop) + parseFloat(cs.marginBottom);
      root.style.setProperty("--notice-h", `${Math.max(0, h)}px`);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.setProperty("--notice-h", "0px");
    };
  }, [showBanner]);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get<MaintenanceStatus>("/maintenance");
      if (!data?.active) {
        setNotice(null);
        return;
      }
      setNotice(data);
      const version = data.updatedAt ?? "1";
      let seen: string | null = null;
      try {
        seen = localStorage.getItem(SEEN_KEY);
      } catch {
        /* storage unavailable */
      }
      if (seen !== version) {
        setPopupOpen(true);
        setBannerHidden(false);
      }
    } catch {
      /* unreachable: ServerUpdatingOverlay handles that */
    }
  }, []);

  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0);
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  const acknowledge = () => {
    setPopupOpen(false);
    try {
      localStorage.setItem(SEEN_KEY, notice?.updatedAt ?? "1");
    } catch {
      /* storage unavailable */
    }
  };

  if (!notice) return null;
  const message = notice.message || DEFAULT_MESSAGE;
  const when = maintenanceWindow(notice);

  return (
    <>
      <Modal
        open={popupOpen}
        onClose={acknowledge}
        title="Scheduled maintenance"
        subtitle={when ? `Planned ${when}` : undefined}
        footer={
          <div className="flex justify-end w-full">
            <Button onClick={acknowledge}>Got it</Button>
          </div>
        }
      >
        <div className="flex items-start gap-3">
          <div className="size-10 shrink-0 rounded-xl bg-warning/15 grid place-items-center">
            <Wrench size={18} className="text-warning-strong" aria-hidden />
          </div>
          <p className="text-sm text-text-primary leading-relaxed whitespace-pre-line">{message}</p>
        </div>
      </Modal>

      {showBanner && (
        // In the page flow (top of <main>), so it pushes content down rather
        // than covering toolbars.
        <div
          ref={bannerRef}
          role="status"
          className="shrink-0 mx-4 md:mx-6 mt-3 md:mt-4 -mb-1 md:-mb-2 rounded-xl border border-warning/40 bg-warning/10 px-4 py-2 flex items-center gap-3"
        >
          <Wrench size={16} className="text-warning-strong shrink-0" aria-hidden />
          <p className="flex-1 min-w-0 text-sm text-text-primary truncate" title={message}>
            <span className="font-medium">Maintenance{when ? ` ${when}` : ""}:</span> {message}
          </p>
          <button
            type="button"
            onClick={() => setPopupOpen(true)}
            className="h-8 px-3 shrink-0 rounded-md border border-warning/40 bg-bg-card text-xs font-medium text-text-primary hover:bg-bg-hover transition"
          >
            View details
          </button>
          <button
            type="button"
            aria-label="Hide maintenance notice"
            onClick={() => setBannerHidden(true)}
            className="size-8 shrink-0 grid place-items-center rounded-md text-text-secondary hover:bg-bg-hover hover:text-text-primary transition"
          >
            <X size={15} aria-hidden />
          </button>
        </div>
      )}
    </>
  );
}
