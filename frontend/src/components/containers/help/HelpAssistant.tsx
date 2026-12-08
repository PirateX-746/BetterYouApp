"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { animate, AnimatePresence, motion, useMotionValue, useReducedMotion, type PanInfo } from "framer-motion";
import {
  BookOpen,
  ChevronRight,
  CircleHelp,
  LifeBuoy,
  MessageCircleQuestion,
  Play,
  RotateCcw,
  SendHorizontal,
  ThumbsDown,
  ThumbsUp,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/common/Field";
import { usePractitionerChat } from "@/contexts/PractitionerChatContext";
import { useHelpAssistant } from "@/hooks/useHelpAssistant";
import { useHelpCorner, type HelpCorner } from "@/hooks/useHelpCorner";
import { useSidebarCollapsed } from "@/hooks/useSidebarCollapsed";
import { guideById, QUICK_PICK_IDS } from "@/lib/helpGuides";
import type { HelpEntry } from "@/lib/helpSearch";
import type { HelpMessage } from "@/lib/helpAssistantStore";
import { cn } from "@/lib/utils";
import HelpTour from "./HelpTour";
import { Rich } from "./Rich";

const QUESTION_MAX = 200;
const PANEL_ID = "help-assistant-panel";
/** Launcher diameter, px. */
const SIZE = 48;
const SPRING = { type: "spring", bounce: 0, duration: 0.35 } as const;

/** Where a flick would carry the launcher (apple-design: project the release velocity). */
const project = (velocity: number) => (velocity / 1000) * (0.99 / (1 - 0.99));

/* The panel opens beside the launcher, in the same corner. Full class strings
   so Tailwind sees them. */
const PANEL_VERTICAL = {
  b: "sm:bottom-[calc(theme(spacing.bottomnav)+4.5rem)] lg:bottom-[5.5rem]",
  t: "sm:top-[calc(theme(spacing.topbar)+4.75rem)] lg:top-[calc(theme(spacing.topbar)+5.25rem)]",
};
const PANEL_HEIGHT =
  "sm:h-[min(560px,calc(100dvh-theme(spacing.topbar)-theme(spacing.bottomnav)-5.75rem))] lg:h-[min(560px,calc(100dvh-theme(spacing.topbar)-7rem))]";
const PANEL_ORIGIN: Record<HelpCorner, string> = {
  br: "origin-bottom-right",
  bl: "origin-bottom-left",
  tr: "origin-top-right",
  tl: "origin-top-left",
};

const QUICK_PICKS: HelpEntry[] = QUICK_PICK_IDS.map((id) => {
  const g = guideById(id)!;
  return { kind: "guide", id: g.id, title: g.title };
});

function BotBubble({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return (
    <div
      className={cn(
        "rounded-2xl rounded-tl-md bg-bg-subtle px-3.5 py-2.5 text-body text-text-primary",
        wide ? "w-full" : "max-w-[92%] w-fit",
      )}
    >
      {children}
    </div>
  );
}

/**
 * Tappable topics: one full-width row each (icon · title · chevron), grouped
 * in one surface. Long FAQ questions wrap cleanly, and rows are big enough
 * to hit on a phone.
 */
function Chips({ entries, onPick, label }: { entries: HelpEntry[]; onPick: (e: HelpEntry) => void; label: string }) {
  return (
    <ul
      aria-label={label}
      className="overflow-hidden rounded-xl border border-border-light bg-bg-card divide-y divide-border-light"
    >
      {entries.map((e) => {
        const Icon = e.kind === "guide" ? BookOpen : CircleHelp;
        return (
          <li key={`${e.kind}-${e.id}`}>
            <button
              type="button"
              onClick={() => onPick(e)}
              className="group flex min-h-11 w-full items-center gap-2.5 px-3 py-2.5 text-left text-footnote font-medium text-text-primary transition-colors duration-150 hover:bg-bg-hover focus-visible:outline-none focus-visible:bg-bg-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40"
            >
              <Icon size={15} className="shrink-0 text-primary-strong" aria-hidden />
              <span className="min-w-0 flex-1">{e.title}</span>
              <ChevronRight
                size={15}
                className="shrink-0 text-text-light transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none"
                aria-hidden
              />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** A small heading over a topic list. */
function ListHeading({ children }: { children: ReactNode }) {
  return <p className="px-1 text-caption font-medium text-text-secondary">{children}</p>;
}

function Related({ entries, onPick }: { entries: HelpEntry[]; onPick: (e: HelpEntry) => void }) {
  if (entries.length === 0) return null;
  return (
    <div className="space-y-1.5 pt-1">
      <ListHeading>You might also need</ListHeading>
      <Chips entries={entries} onPick={onPick} label="Related help" />
    </div>
  );
}

/** A clear way out to a person, for when the assistant can't help. */
function SupportPrompt() {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-xl bg-bg-subtle px-3 py-2.5">
      <p className="text-footnote text-text-secondary">Still stuck? Our support team can help.</p>
      <Button asChild variant="secondary" size="sm">
        <Link href="/support">
          <MessageCircleQuestion aria-hidden />
          Contact support
        </Link>
      </Button>
    </div>
  );
}

/** "Did this help?" under the latest answer. */
function Feedback({ value, onAnswer }: { value?: "yes" | "no"; onAnswer: (helpful: boolean) => void }) {
  if (value === "yes") return <p className="text-footnote text-text-secondary">Glad that helped!</p>;
  if (value === "no") return null;
  return (
    <div className="flex items-center gap-1">
      <p className="mr-1 text-footnote text-text-secondary">Did this help?</p>
      <Button type="button" variant="ghost" size="sm" onClick={() => onAnswer(true)}>
        <ThumbsUp aria-hidden />
        Yes
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={() => onAnswer(false)}>
        <ThumbsDown aria-hidden />
        No
      </Button>
    </div>
  );
}

function Message({
  message,
  latest,
  onPick,
  onShowMe,
  onFeedback,
}: {
  message: HelpMessage;
  /** The newest message: only it asks for feedback. */
  latest: boolean;
  onPick: (e: HelpEntry) => void;
  onShowMe: (guideId: string) => void;
  onFeedback: (messageId: string, helpful: boolean) => void;
}) {
  if (message.from === "user") {
    return (
      <div className="ml-auto max-w-[85%] w-fit rounded-2xl rounded-tr-md bg-primary px-3.5 py-2 text-body text-white break-words">
        <span className="sr-only">You asked: </span>
        {message.text}
      </div>
    );
  }

  if (message.kind === "guide" || message.kind === "faq") {
    const guide = message.kind === "guide" ? guideById(message.guideId) : undefined;
    if (message.kind === "guide" && !guide) return null;
    return (
      <div className="space-y-2">
        <BotBubble wide>
          {guide ? (
            <>
              <p className="font-semibold">{guide.title}</p>
              <ol className="mt-2.5 space-y-2">
                {guide.steps.map((step, i) => (
                  <li key={i} className="flex gap-2.5">
                    <span
                      aria-hidden
                      className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-caption font-semibold tabular-nums text-primary-strong"
                    >
                      {i + 1}
                    </span>
                    <span className="min-w-0">
                      <Rich text={step.text} />
                    </span>
                  </li>
                ))}
              </ol>
              {guide.tip && <p className="mt-3 text-footnote text-text-secondary">{guide.tip}</p>}
              <Button type="button" variant="tertiary" size="sm" className="mt-3" onClick={() => onShowMe(guide.id)}>
                <Play aria-hidden />
                Show me
              </Button>
            </>
          ) : (
            message.kind === "faq" && (
              <>
                <p className="font-semibold">{message.question}</p>
                <p className="mt-1.5 whitespace-pre-line text-text-primary">{message.answer}</p>
              </>
            )
          )}
        </BotBubble>
        {message.feedback !== "no" && <Related entries={message.related} onPick={onPick} />}
        {(latest || message.feedback) && (
          <Feedback value={message.feedback} onAnswer={(helpful) => onFeedback(message.id, helpful)} />
        )}
      </div>
    );
  }

  if (message.kind === "unsure") {
    return (
      <div className="space-y-2">
        <BotBubble>I want to be sure I get this right. Did you mean one of these?</BotBubble>
        <Chips entries={message.options} onPick={onPick} label="Did you mean" />
        <p className="px-1 text-footnote text-text-secondary">None of these? Try asking in different words.</p>
      </div>
    );
  }

  if (message.kind === "followup") {
    const hasAlternatives = message.alternatives.length > 0;
    return (
      <div className="space-y-2">
        <BotBubble>
          {hasAlternatives
            ? "Sorry that didn't help. Is it one of these? You can also ask in different words."
            : "Sorry that didn't help. Try asking in different words, or pick a topic."}
        </BotBubble>
        <Chips entries={hasAlternatives ? message.alternatives : QUICK_PICKS} onPick={onPick} label="Other answers" />
        <SupportPrompt />
      </div>
    );
  }

  const hasSuggestions = message.suggestions.length > 0;
  return (
    <div className="space-y-2">
      <BotBubble>
        {hasSuggestions
          ? "I don't have a guide for that yet. These might be related:"
          : "Sorry, I couldn't find help for that. Try asking in different words, or pick a topic:"}
      </BotBubble>
      <Chips entries={hasSuggestions ? message.suggestions : QUICK_PICKS} onPick={onPick} label="Suggestions" />
      <SupportPrompt />
    </div>
  );
}

/**
 * The practitioner Help Assistant: a launcher in the bottom-right corner and
 * a panel that answers "how do I…" questions from the built-in guides and the
 * published FAQs. Mounted once in the practitioner layout, so the panel and
 * conversation stay put while the practitioner moves between pages.
 */
export default function HelpAssistant() {
  const { open, messages, tour, setOpen, ask, openEntry, giveFeedback, startOver, startTour } = useHelpAssistant();
  const pathname = usePathname();
  const { chatOpen } = usePractitionerChat();
  const reduceMotion = useReducedMotion();
  const [corner, setCorner] = useHelpCorner();
  const [sidebarCollapsed] = useSidebarCollapsed();
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const topbarProbe = useRef<HTMLDivElement>(null);
  const bottomnavProbe = useRef<HTMLDivElement>(null);

  /* ── Launcher position: fixed at the top-left, moved by x/y so it can be
     dragged and spring into a corner. Hidden until first placed. ── */
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const launcherOpacity = useMotionValue(0);
  const placed = useRef(false);
  const dragged = useRef(false);

  const isDesktop = () => window.innerWidth >= 1024;

  /** Left edge of the content area (the sidebar is beside it on desktop). */
  const contentLeft = useCallback(
    () => (isDesktop() ? (sidebarCollapsed ? 72 : 256) : 0),
    [sidebarCollapsed],
  );

  const cornerPoint = useCallback(
    (c: HelpCorner) => {
      const margin = isDesktop() ? 24 : 16;
      const topbar = topbarProbe.current?.offsetHeight ?? 56;
      const bottomnav = isDesktop() ? 0 : (bottomnavProbe.current?.offsetHeight ?? 64);
      return {
        x: c[1] === "l" ? contentLeft() + margin : window.innerWidth - margin - SIZE,
        y: c[0] === "t" ? topbar + margin : window.innerHeight - bottomnav - margin - SIZE,
      };
    },
    [contentLeft],
  );

  useEffect(() => {
    const place = (animated: boolean) => {
      const p = cornerPoint(corner);
      if (animated && !reduceMotion) {
        animate(x, p.x, SPRING);
        animate(y, p.y, SPRING);
      } else {
        x.set(p.x);
        y.set(p.y);
      }
    };
    place(placed.current);
    placed.current = true;
    launcherOpacity.set(1);
    const onResize = () => place(false);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [corner, cornerPoint, reduceMotion, x, y, launcherOpacity]);

  const moveTo = (next: HelpCorner, velocity = { x: 0, y: 0 }) => {
    if (next !== corner) {
      setCorner(next);
      return;
    }
    // Same corner: settle back into it, carrying the release velocity.
    const p = cornerPoint(next);
    animate(x, p.x, { ...SPRING, velocity: velocity.x });
    animate(y, p.y, { ...SPRING, velocity: velocity.y });
  };

  const onDragEnd = (_: unknown, info: PanInfo) => {
    const left = contentLeft();
    const cx = x.get() + SIZE / 2 + project(info.velocity.x);
    const cy = y.get() + SIZE / 2 + project(info.velocity.y);
    const vertical = cy < window.innerHeight / 2 ? "t" : "b";
    const horizontal = cx < left + (window.innerWidth - left) / 2 ? "l" : "r";
    moveTo(`${vertical}${horizontal}` as HelpCorner, info.velocity);
  };

  /** Shift + arrow keys move the launcher between corners. */
  const onLauncherKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (!e.shiftKey) return;
    const [v, h] = corner;
    const next =
      e.key === "ArrowUp" ? `t${h}` : e.key === "ArrowDown" ? `b${h}`
      : e.key === "ArrowLeft" ? `${v}l` : e.key === "ArrowRight" ? `${v}r` : null;
    if (!next) return;
    e.preventDefault();
    moveTo(next as HelpCorner);
  };

  // Keep the newest message in view.
  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ block: "end", behavior: reduceMotion ? "auto" : "smooth" });
  }, [open, messages.length, reduceMotion]);

  // Focus the question box when the panel opens (not on phones, where it
  // would pop the keyboard over the topic chips).
  useEffect(() => {
    if (open && window.matchMedia("(min-width: 640px)").matches) inputRef.current?.focus();
  }, [open]);

  // Out of the way while a message thread is open on /messages.
  if (pathname === "/messages" && chatOpen) return null;
  // During a "Show me" tour the tour card takes over; launcher and panel step aside.
  if (tour) return <HelpTour />;

  const close = () => {
    setOpen(false);
    launcherRef.current?.focus();
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    void ask(draft);
    setDraft("");
  };

  const transition = reduceMotion ? { duration: 0.2 } : SPRING;
  const fromTop = corner[0] === "t";
  const hidden = reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: fromTop ? -8 : 8 };
  const panelHorizontal =
    corner[1] === "r"
      ? "sm:right-4 lg:right-6"
      : sidebarCollapsed
        ? "sm:left-4 lg:left-[calc(72px+1.5rem)]"
        : "sm:left-4 lg:left-[calc(16rem+1.5rem)]";

  return (
    <>
      {/* Measure the safe-area-aware chrome heights for placing the launcher. */}
      <div ref={topbarProbe} aria-hidden className="pointer-events-none invisible fixed left-0 top-0 h-topbar w-px" />
      <div ref={bottomnavProbe} aria-hidden className="pointer-events-none invisible fixed left-0 top-0 h-bottomnav w-px" />

      <motion.button
        ref={launcherRef}
        type="button"
        drag
        dragMomentum={false}
        onPointerDown={() => {
          dragged.current = false;
        }}
        onDragStart={() => {
          dragged.current = true;
        }}
        onDragEnd={onDragEnd}
        onClick={() => {
          if (dragged.current) return;
          if (open) close();
          else setOpen(true);
        }}
        onKeyDown={onLauncherKeyDown}
        whileHover={reduceMotion ? undefined : { scale: 1.05 }}
        whileTap={reduceMotion ? undefined : { scale: 0.97 }}
        whileDrag={reduceMotion ? undefined : { scale: 1.08 }}
        style={{ x, y, opacity: launcherOpacity }}
        aria-label={open ? "Close help assistant" : "Open help assistant"}
        aria-description="Drag, or press Shift and an arrow key, to move it to another corner."
        aria-expanded={open}
        aria-controls={PANEL_ID}
        title="Help assistant (drag to move)"
        className="no-print fixed left-0 top-0 z-40 flex h-12 w-12 cursor-grab touch-none items-center justify-center rounded-full bg-primary text-white shadow-float-brand transition-colors duration-200 ease-apple hover:bg-primary-hover active:cursor-grabbing active:bg-primary-pressed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-page"
      >
        {open ? <X size={22} aria-hidden /> : <LifeBuoy size={22} aria-hidden />}
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.section
            id={PANEL_ID}
            role="dialog"
            aria-modal={false}
            aria-labelledby={`${PANEL_ID}-title`}
            initial={hidden}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={hidden}
            transition={transition}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                close();
              }
            }}
            className={cn(
              "no-print fixed z-50 flex flex-col overflow-hidden bg-bg-card",
              PANEL_ORIGIN[corner],
              // Phones: full screen.
              "inset-0 pt-safe-t pb-safe-b",
              // Larger screens: a floating panel beside the launcher, in its corner.
              "sm:inset-auto sm:pt-0 sm:pb-0 sm:w-[380px] sm:rounded-2xl sm:border sm:border-border-light sm:shadow-float",
              PANEL_VERTICAL[corner[0] as "t" | "b"],
              panelHorizontal,
              PANEL_HEIGHT,
            )}
          >
            {/* Header */}
            <div className="flex h-14 shrink-0 items-center gap-3 border-b border-border-light pl-4 pr-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary-strong">
                <LifeBuoy size={16} aria-hidden />
              </div>
              <div className="min-w-0 flex-1">
                <h2 id={`${PANEL_ID}-title`} className="text-body font-semibold text-text-primary">
                  Help assistant
                </h2>
                <p className="text-caption text-text-secondary">Step-by-step guides and answers</p>
              </div>
              {messages.length > 0 && (
                <Button type="button" variant="ghost" size="icon-sm" onClick={startOver} aria-label="Start over" title="Start over">
                  <RotateCcw aria-hidden />
                </Button>
              )}
              <Button type="button" variant="ghost" size="icon-sm" onClick={close} aria-label="Close help assistant">
                <X aria-hidden />
              </Button>
            </div>

            {/* Conversation */}
            <div role="log" aria-live="polite" aria-label="Conversation" className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4">
              <div className="space-y-2">
                <BotBubble>
                  Hi! Ask me how to do something, like <span className="font-medium">“How do I add a patient?”</span>
                </BotBubble>
                {messages.length === 0 && (
                  <div className="space-y-1.5 pt-1">
                    <ListHeading>Popular topics</ListHeading>
                    <Chips entries={QUICK_PICKS} onPick={openEntry} label="Popular topics" />
                  </div>
                )}
              </div>
              {messages.map((m, i) => (
                <Message
                  key={m.id}
                  message={m}
                  latest={i === messages.length - 1}
                  onPick={openEntry}
                  onShowMe={startTour}
                  onFeedback={giveFeedback}
                />
              ))}
              <div ref={endRef} />
            </div>

            {/* Composer */}
            <form onSubmit={submit} className="flex shrink-0 items-center gap-2 border-t border-border-light p-3">
              <label htmlFor={`${PANEL_ID}-input`} className="sr-only">
                Ask a question
              </label>
              <input
                ref={inputRef}
                id={`${PANEL_ID}-input`}
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                maxLength={QUESTION_MAX}
                placeholder="Ask how to do something…"
                autoComplete="off"
                enterKeyHint="send"
                className={inputClass}
              />
              <Button type="submit" size="icon" aria-label="Send" disabled={!draft.trim()}>
                <SendHorizontal aria-hidden />
              </Button>
            </form>
          </motion.section>
        )}
      </AnimatePresence>
    </>
  );
}
