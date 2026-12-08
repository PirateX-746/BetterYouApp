"use client";

import { useCallback, useSyncExternalStore } from "react";
import { supportApi } from "@/lib/support";
import { HELP_GUIDES } from "@/lib/helpGuides";
import { buildHelpIndex, searchHelp, type HelpEntry, type HelpFaq, type HelpIndex } from "@/lib/helpSearch";
import {
  getHelpServerState,
  getHelpState,
  newMessageId,
  setHelpState,
  subscribeHelp,
  type HelpMessage,
} from "@/lib/helpAssistantStore";

/* The published FAQs, fetched once per page load and shared by every caller.
   A failed fetch leaves the guides to answer on their own, and is retried
   on the next question. */
let indexPromise: Promise<HelpIndex> | null = null;

function loadIndex(): Promise<HelpIndex> {
  if (!indexPromise) {
    indexPromise = supportApi
      .faqs()
      .then((faqs: HelpFaq[]) => buildHelpIndex(HELP_GUIDES, faqs))
      .catch(() => {
        indexPromise = null;
        return buildHelpIndex(HELP_GUIDES, []);
      });
  }
  return indexPromise;
}

function replyFor(entry: HelpEntry, related: HelpEntry[] = [], asked?: string): HelpMessage {
  return entry.kind === "guide"
    ? { id: newMessageId(), from: "bot", kind: "guide", guideId: entry.id, related, asked }
    : { id: newMessageId(), from: "bot", kind: "faq", faqId: entry.id, question: entry.title, answer: entry.answer, related, asked };
}

const sameEntry = (a: HelpEntry, b: HelpEntry) => a.kind === b.kind && a.id === b.id;

const push = (...messages: HelpMessage[]) =>
  setHelpState((s) => ({ ...s, messages: [...s.messages, ...messages] }));

export function useHelpAssistant() {
  const state = useSyncExternalStore(subscribeHelp, getHelpState, getHelpServerState);

  const setOpen = useCallback((open: boolean) => {
    if (open) void loadIndex();
    setHelpState((s) => ({ ...s, open }));
  }, []);

  /** Answer a typed question. */
  const ask = useCallback(async (question: string) => {
    const text = question.trim();
    if (!text) return;
    push({ id: newMessageId(), from: "user", text });

    const result = searchHelp(await loadIndex(), text);
    push(
      result.kind === "answer"
        ? replyFor(result.best.entry, result.related.map((h) => h.entry), text)
        : result.kind === "unsure"
          ? { id: newMessageId(), from: "bot", kind: "unsure", options: result.options.map((h) => h.entry) }
          : { id: newMessageId(), from: "bot", kind: "nomatch", suggestions: result.suggestions.map((h) => h.entry) },
    );
  }, []);

  /** "Did this help?" Yes just says thanks; No offers the next-best answers and support. */
  const giveFeedback = useCallback(async (messageId: string, helpful: boolean) => {
    const message = getHelpState().messages.find((m) => m.id === messageId);
    if (!message || message.from !== "bot" || (message.kind !== "guide" && message.kind !== "faq")) return;
    setHelpState((s) => ({
      ...s,
      messages: s.messages.map((m) => (m.id === messageId ? ({ ...m, feedback: helpful ? "yes" : "no" } as HelpMessage) : m)),
    }));
    if (helpful) return;

    const answered: HelpEntry =
      message.kind === "guide"
        ? { kind: "guide", id: message.guideId, title: "" }
        : { kind: "faq", id: message.faqId, title: message.question, answer: message.answer };
    let alternatives: HelpEntry[] = [];
    if (message.asked) {
      const r = searchHelp(await loadIndex(), message.asked);
      const hits = r.kind === "answer" ? [r.best, ...r.related] : r.kind === "unsure" ? r.options : r.suggestions;
      alternatives = hits.map((h) => h.entry).filter((e) => !sameEntry(e, answered)).slice(0, 3);
    } else {
      alternatives = message.related.slice(0, 3);
    }
    push({ id: newMessageId(), from: "bot", kind: "followup", alternatives });
  }, []);

  /** Show a guide or FAQ picked from a chip or suggestion. */
  const openEntry = useCallback((entry: HelpEntry) => {
    push({ id: newMessageId(), from: "user", text: entry.title }, replyFor(entry));
  }, []);

  const startOver = useCallback(() => setHelpState((s) => ({ ...s, messages: [] })), []);

  /* ── "Show me" tour. The panel steps aside while it runs and comes back
     when it ends, with the conversation as it was. ── */
  const startTour = useCallback((guideId: string) => {
    setHelpState((s) => ({ ...s, open: false, tour: { guideId, step: 0 } }));
  }, []);

  const goToStep = useCallback((step: number) => {
    setHelpState((s) => (s.tour ? { ...s, tour: { ...s.tour, step } } : s));
  }, []);

  const endTour = useCallback(() => {
    setHelpState((s) => ({ ...s, open: true, tour: null }));
  }, []);

  return { ...state, setOpen, ask, openEntry, giveFeedback, startOver, startTour, goToStep, endTour };
}
