import { describe, expect, it } from "vitest";
import { HELP_GUIDES } from "@/lib/helpGuides";
import { buildHelpIndex, searchHelp, tokenize, type HelpFaq } from "@/lib/helpSearch";

const FAQS: HelpFaq[] = [
  {
    _id: "f1",
    question: "Why can’t I reschedule a completed appointment?",
    answer: "Completed, cancelled and no-show appointments are closed out so the clinical record stays accurate.",
  },
  {
    _id: "f2",
    question: "I forgot my password. How do I get back in?",
    answer: "Use Forgot password on the sign-in page and follow the link we email you.",
  },
  {
    _id: "f3",
    question: "Is my patients' data secure?",
    answer: "Yes. Data is encrypted in transit and at rest.",
  },
];

const index = buildHelpIndex(HELP_GUIDES, FAQS);
const bestId = (q: string) => searchHelp(index, q).best?.entry.id ?? null;

describe("tokenize", () => {
  it("drops filler words and maps synonyms", () => {
    expect(tokenize("How do I create a new client?")).toEqual(["add", "add", "patient"]);
  });
});

describe("searchHelp", () => {
  it.each([
    ["How do I add a patient?", "add-patient"],
    ["add new client", "add-patient"],
    ["register a patient", "add-patient"],
    ["how to add pateint", "add-patient"],
    ["book an appointment", "book-appointment"],
    ["schedule a session", "book-appointment"],
    ["how do I reschedule", "reschedule-appointment"],
    ["cancel appointment", "reschedule-appointment"],
    ["scan a document", "add-document"],
    ["upload a pdf", "add-document"],
    ["set my practice hours", "practice-hours"],
    ["change opening hours", "practice-hours"],
    ["block a day off for holiday", "block-time"],
    ["write a session note", "session-note"],
    ["add medication", "add-medication"],
    ["change my password", "change-password"],
    ["reset pin", "reset-pin"],
    ["appointment types", "appointment-types"],
    ["create treatment plan", "treatment-plan"],
    ["edit patient email", "edit-patient"],
    ["why can't I reschedule a completed appointment", "f1"],
    ["forgot password", "f2"],
    ["is patient data secure", "f3"],
  ])("%s → %s", (question, id) => {
    expect(bestId(question)).toBe(id);
  });

  it("has no confident answer for unrelated questions", () => {
    const r = searchHelp(index, "what's the weather like");
    expect(r.best).toBeNull();
  });

  it("returns nothing for empty or filler-only questions", () => {
    expect(searchHelp(index, "   ")).toEqual({ best: null, related: [], suggestions: [] });
    expect(searchHelp(index, "how do I")).toEqual({ best: null, related: [], suggestions: [] });
  });
});
