/**
 * State for the Help Assistant: whether the panel is open and the
 * conversation. Kept outside React so it survives page changes, and mirrored
 * to sessionStorage so it survives a refresh. Cleared on logout
 * (`clearSessionStorage`), so the next person on the device starts fresh.
 *
 * Read it with `useHelpAssistant()`.
 */

import type { HelpEntry } from "./helpSearch";

/** Shared by answers: what was asked (to find alternatives) and the verdict. */
interface AnswerMeta {
  /** The typed question this answers; absent when picked from a chip. */
  asked?: string;
  /** "Did this help?" */
  feedback?: "yes" | "no";
}

export type HelpMessage =
  | { id: string; from: "user"; text: string }
  | ({ id: string; from: "bot"; kind: "guide"; guideId: string; related: HelpEntry[] } & AnswerMeta)
  | ({ id: string; from: "bot"; kind: "faq"; faqId: string; question: string; answer: string; related: HelpEntry[] } & AnswerMeta)
  /** A few entries could fit: "Did you mean…?" */
  | { id: string; from: "bot"; kind: "unsure"; options: HelpEntry[] }
  /** Nothing fits. `suggestions` are loosely related, possibly none. */
  | { id: string; from: "bot"; kind: "nomatch"; suggestions: HelpEntry[] }
  /** After "No, that didn't help". */
  | { id: string; from: "bot"; kind: "followup"; alternatives: HelpEntry[] };

/** A "Show me" walkthrough in progress. */
export interface HelpTour {
  guideId: string;
  step: number;
}

export interface HelpState {
  open: boolean;
  messages: HelpMessage[];
  tour: HelpTour | null;
}

export const HELP_STORAGE_KEY = "by.help";
/** Older messages are dropped past this, so storage stays small. */
const MAX_MESSAGES = 40;

const EMPTY: HelpState = { open: false, messages: [], tour: null };

let state: HelpState | null = null;
const listeners = new Set<() => void>();

function load(): HelpState {
  try {
    const raw = sessionStorage.getItem(HELP_STORAGE_KEY);
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw) as Partial<HelpState>;
    return {
      open: parsed.open === true,
      messages: Array.isArray(parsed.messages) ? parsed.messages : [],
      tour:
        parsed.tour && typeof parsed.tour.guideId === "string" && typeof parsed.tour.step === "number"
          ? parsed.tour
          : null,
    };
  } catch {
    return EMPTY;
  }
}

export function getHelpState(): HelpState {
  if (state === null) state = load();
  return state;
}

export function getHelpServerState(): HelpState {
  return EMPTY;
}

export function subscribeHelp(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setHelpState(update: (prev: HelpState) => HelpState) {
  const next = update(getHelpState());
  state = next.messages.length > MAX_MESSAGES ? { ...next, messages: next.messages.slice(-MAX_MESSAGES) } : next;
  try {
    sessionStorage.setItem(HELP_STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* storage full or unavailable: the conversation just won't survive a refresh */
  }
  listeners.forEach((l) => l());
}

/** Forget the conversation (logout). */
export function resetHelpAssistant() {
  state = EMPTY;
  try {
    sessionStorage.removeItem(HELP_STORAGE_KEY);
  } catch {
    /* unavailable: nothing stored */
  }
  listeners.forEach((l) => l());
}

let seq = 0;
export const newMessageId = () => `${Date.now().toString(36)}-${(seq++).toString(36)}`;
