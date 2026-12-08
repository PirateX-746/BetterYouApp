"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Loader2, MousePointerClick } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useHelpAssistant } from "@/hooks/useHelpAssistant";
import { guideById, type HelpGuide, type HelpTarget } from "@/lib/helpGuides";
import { Rich } from "./Rich";

/** Space between the highlighted element and the spotlight edge, px. */
const PAD = 6;
const CARD_WIDTH = 320;
const GAP = 12;
/** Wait this long for the element before going to the step's page, ms. */
const NAVIGATE_AFTER = 1200;
/** Then give up and describe the step in words (still watching for it), ms. */
const MISSING_AFTER = 6000;

type Box = { top: number; left: number; width: number; height: number };

const isDesktop = () => window.innerWidth >= 1024;

function selectorFor(target: HelpTarget): string {
  const id = typeof target === "string" ? target : isDesktop() ? target.desktop : target.mobile;
  // A plain id names a `data-help` tag; anything else is a CSS selector.
  return /^[a-z0-9-]+$/.test(id) ? `[data-help="${id}"]` : id;
}

/** First match that is actually rendered (skips `hidden lg:flex` twins). */
function findTarget(target: HelpTarget): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>(selectorFor(target))) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

/** The page a step happens on: its own route, or the latest one before it. */
function routeFor(guide: HelpGuide, step: number): string | undefined {
  for (let i = step; i >= 0; i--) if (guide.steps[i].route) return guide.steps[i].route;
  return undefined;
}

const sameBox = (a: Box | null, b: Box | null) =>
  a === b || (!!a && !!b && a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height);

/** Place the card beside a sidebar item, else below the element, else above, else pinned to the bottom of the screen. */
function cardStyle(box: Box | null): CSSProperties {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(CARD_WIDTH, vw - 24);
  if (!box) return { width, left: (vw - width) / 2, bottom: 24 };

  // Narrow things on the left (sidebar links): beside them, so the card
  // doesn't cover the items underneath.
  const right = box.left + box.width;
  if (right < vw * 0.35 && right + GAP + width < vw - 12) {
    return { width, left: right + GAP, top: Math.min(Math.max(12, box.top), vh - 200) };
  }

  const left = Math.min(Math.max(12, box.left + box.width / 2 - width / 2), vw - width - 12);
  const below = vh - (box.top + box.height);
  if (below > 200) return { width, left, top: box.top + box.height + GAP };
  if (box.top > 200) return { width, left, bottom: vh - box.top + GAP };
  // A tall element (a form, the calendar): pin the card to the bottom, clear
  // of the first fields (and of the bottom nav on phones).
  return { width, left: (vw - width) / 2, bottom: isDesktop() ? 24 : 88 };
}

function TourStep({ guide, step }: { guide: HelpGuide; step: number }) {
  const { goToStep, endTour } = useHelpAssistant();
  const router = useRouter();
  const [box, setBox] = useState<Box | null>(null);
  const [missing, setMissing] = useState(false);
  const elRef = useRef<HTMLElement | null>(null);

  const current = guide.steps[step];
  const last = step === guide.steps.length - 1;
  const next = () => (last ? endTour() : goToStep(step + 1));

  // Find the element, follow it as the page moves, and go to the step's page
  // if it doesn't turn up here.
  useEffect(() => {
    if (!current.target) return;
    const target = current.target;
    const route = routeFor(guide, step);
    let start = performance.now();
    let navigated = false;
    let scrolled = false;
    let frame = 0;
    let shown: Box | null = null;

    const tick = () => {
      const el = findTarget(target);
      elRef.current = el;
      if (el) {
        if (!scrolled) {
          scrolled = true;
          const r = el.getBoundingClientRect();
          if (r.top < 64 || r.bottom > window.innerHeight - 16 || r.left < 0 || r.right > window.innerWidth) {
            el.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
          }
        }
        const r = el.getBoundingClientRect();
        const b = { top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 };
        if (!sameBox(b, shown)) {
          shown = b;
          setBox(b);
          setMissing(false);
        }
      } else {
        if (shown) {
          shown = null;
          setBox(null);
        }
        const waited = performance.now() - start;
        if (!navigated && route && waited > NAVIGATE_AFTER && !window.location.pathname.startsWith(route)) {
          navigated = true;
          start = performance.now();
          router.push(route);
        } else if (waited > MISSING_AFTER) {
          setMissing(true);
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [guide, step, current.target, router]);

  // "Click the highlighted item" steps move on by themselves.
  useEffect(() => {
    if (current.advanceOn !== "click") return;
    const onClick = (e: MouseEvent) => {
      if (elRef.current?.contains(e.target as Node)) setTimeout(next, 0);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  });

  // Escape ends the tour, unless it's closing a dialog the step opened.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (document.querySelector('[role="dialog"][aria-modal="true"], [role="alertdialog"]')) return;
      endTour();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [endTour]);

  const searching = !!current.target && !box && !missing;
  const waitForClick = current.advanceOn === "click" && !!box;

  return createPortal(
    <>
      {box && (
        <div
          aria-hidden
          className="no-print pointer-events-none fixed z-[60] rounded-xl ring-2 ring-primary shadow-[0_0_0_9999px_rgb(0_0_0/0.5)] transition-[top,left,width,height] duration-200 ease-apple motion-reduce:transition-none"
          style={box}
        >
          <div className="absolute -inset-1.5 rounded-[inherit] ring-4 ring-primary/35 animate-pulse motion-reduce:animate-none" />
        </div>
      )}

      <div
        role="dialog"
        aria-modal={false}
        aria-label={`${guide.title}: step ${step + 1} of ${guide.steps.length}`}
        className="no-print pointer-events-auto fixed z-[61] rounded-2xl border border-border-light bg-bg-card p-4 shadow-float transition-[top,left,bottom] duration-200 ease-apple motion-reduce:transition-none"
        style={cardStyle(box)}
      >
        <p className="text-caption text-text-secondary">
          <span className="tabular-nums">
            Step {step + 1} of {guide.steps.length}
          </span>{" "}
          · {guide.title}
        </p>
        <p aria-live="polite" className="mt-1.5 text-body text-text-primary">
          <Rich text={current.text} />
        </p>

        {searching && (
          <p className="mt-2 flex items-center gap-1.5 text-footnote text-text-secondary">
            <Loader2 size={13} className="animate-spin motion-reduce:animate-none" aria-hidden />
            Finding it on screen…
          </p>
        )}
        {missing && (
          <p role="status" className="mt-2 text-footnote text-text-secondary">
            I couldn&apos;t find this on screen. Follow the step above, then press Next.
          </p>
        )}
        {waitForClick && (
          <p className="mt-2 flex items-center gap-1.5 text-footnote text-primary-strong">
            <MousePointerClick size={14} aria-hidden />
            Click the highlighted item to continue
          </p>
        )}

        <div className="mt-3 flex items-center gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={endTour} className="-ml-2">
            Exit
          </Button>
          <div className="ml-auto flex gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => goToStep(step - 1)} disabled={step === 0}>
              Back
            </Button>
            <Button type="button" size="sm" onClick={next}>
              {last ? "Done" : "Next"}
            </Button>
          </div>
        </div>
      </div>
    </>,
    document.body,
  );
}

/**
 * The "Show me" walkthrough: dims the page around the element each step
 * names, with a card beside it. Steps can move between pages and wait for
 * dialogs to open. Mounted with the Help Assistant, so it carries on across
 * pages (and a refresh: the tour position is in the help store).
 */
export default function HelpTour() {
  const { tour, endTour } = useHelpAssistant();
  const guide = tour ? guideById(tour.guideId) : undefined;

  // A tour for a guide that no longer exists (renamed since it was saved).
  useEffect(() => {
    if (tour && (!guide || !guide.steps[tour.step])) endTour();
  }, [tour, guide, endTour]);

  if (!tour || !guide || !guide.steps[tour.step]) return null;
  // Keyed per step so each step starts fresh.
  return <TourStep key={`${guide.id}-${tour.step}`} guide={guide} step={tour.step} />;
}
