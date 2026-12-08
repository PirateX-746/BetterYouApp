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

function replyFor(entry: HelpEntry, related: HelpEntry[] = []): HelpMessage {
  return entry.kind === "guide"
    ? { id: newMessageId(), from: "bot", kind: "guide", guideId: entry.id, related }
    : { id: newMessageId(), from: "bot", kind: "faq", faqId: entry.id, question: entry.title, answer: entry.answer, related };
}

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

    const { best, related, suggestions } = searchHelp(await loadIndex(), text);
    push(
      best
        ? replyFor(best.entry, related.map((h) => h.entry))
        : { id: newMessageId(), from: "bot", kind: "nomatch", suggestions: suggestions.map((h) => h.entry) },
    );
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

  return { ...state, setOpen, ask, openEntry, startOver, startTour, goToStep, endTour };
}
