import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { HELP_GUIDES } from "@/lib/helpGuides";
import { buildHelpIndex, searchHelp, tokenize, type HelpFaq } from "@/lib/helpSearch";

/* The starter FAQs (backend/src/support/support.defaults.ts) plus one more. */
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
    _id: "f4",
    question: "How do I scan or upload a paper document to a patient’s record?",
    answer: "Open the patient, go to the Documents tab, choose New Document and pick Custom Document.",
  },
  {
    _id: "f3",
    question: "Is my patients' data secure?",
    answer: "Yes. Data is encrypted in transit and at rest.",
  },
];

const index = buildHelpIndex(HELP_GUIDES, FAQS);
const answerId = (q: string) => {
  const r = searchHelp(index, q);
  return r.kind === "answer" ? r.best.entry.id : null;
};
const offeredIds = (q: string) => {
  const r = searchHelp(index, q);
  return r.kind === "answer" ? [r.best.entry.id] : r.kind === "unsure" ? r.options.map((o) => o.entry.id) : [];
};

describe("tokenize", () => {
  it("drops filler words and maps synonyms", () => {
    expect(tokenize("How do I create a new client?")).toEqual(["add", "add", "patient"]);
  });
});

describe("answers clearly", () => {
  it.each([
    ["How do I add a patient?", "add-patient"],
    ["add new client", "add-patient"],
    ["register a patient", "add-patient"],
    ["how to add pateint", "add-patient"],
    ["how can I quickly add a new patient to the system", "add-patient"],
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
    ["change my password", "change-password"],
    ["reset pin", "reset-pin"],
    ["appointment types", "appointment-types"],
    ["create treatment plan", "treatment-plan"],
    ["edit patient email", "edit-patient"],
    ["why can't I reschedule a completed appointment", "f1"],
    ["forgot password", "f2"],
    ["is patient data secure", "f3"],
    // Added guides
    ["can I see last week's appointments", "view-appointments"],
    ["how do I search for a patient", "find-patient"],
    ["mark appointment as completed", "mark-completed"],
    ["patient didn't show up", "mark-completed"],
    ["how do I start an assessment", "session-assessment"],
    ["print patient summary", "print-summary"],
    ["dark mode", "dark-mode"],
    ["how do I contact support", "contact-support"],
    ["something is not working", "contact-support"],
    ["where are my notifications", "notifications"],
    ["stop appointment emails to patients", "patient-emails"],
    ["change my profile photo", "profile"],
    ["lock the screen", "lock-portal"],
  ])("%s → %s", (question, id) => {
    expect(answerId(question)).toBe(id);
  });
});

describe("never confidently wrong", () => {
  it("doesn't answer 'delete a patient' with adding one", () => {
    expect(offeredIds("how do I delete a patient")).not.toContain("add-patient");
    expect(answerId("how do I delete a patient")).toBeNull();
  });

  it("doesn't answer a patient's password with the practitioner's own", () => {
    expect(answerId("how do I reset a patient's password")).not.toBe("change-password");
    expect(offeredIds("how do I reset a patient's password")).not.toContain("change-password");
  });

  it("offers the close alternative alongside the answer", () => {
    // Recording on a patient (more common) vs adding to the library.
    const r = searchHelp(index, "add medication");
    expect(r.kind).toBe("answer");
    if (r.kind === "answer") {
      expect(r.best.entry.id).toBe("add-medication");
      expect(r.related.map((h) => h.entry.id)).toContain("medication-library");
    }
  });

  it("asks when a one-word question could mean several things", () => {
    const r = searchHelp(index, "lock");
    // "lock" alone: the portal lock is the only guide about locking.
    expect(r.kind === "answer" && r.best.entry.id).toBe("lock-portal");
    for (const vague of ["patient", "appointment", "edit"]) {
      expect(searchHelp(index, vague).kind).toBe("unsure");
    }
  });

  it("doesn't relate a document FAQ to adding a patient", () => {
    const r = searchHelp(index, "how do I add a new client");
    expect(r.kind).toBe("answer");
    if (r.kind === "answer") expect(r.related.map((h) => h.entry.id)).not.toContain("f4");
  });

  it("offers nothing misleading when only a common word matches", () => {
    const r = searchHelp(index, "how do I delete a patient");
    expect(r.kind).toBe("none");
  });

  it.each(["what's the weather like", "how do I export data", "asdfgh", "who won the match"])(
    "has no answer for %s",
    (q) => {
      expect(searchHelp(index, q).kind).not.toBe("answer");
    },
  );

  it("returns nothing for empty or filler-only questions", () => {
    expect(searchHelp(index, "   ")).toEqual({ kind: "none", suggestions: [] });
    expect(searchHelp(index, "how do I")).toEqual({ kind: "none", suggestions: [] });
  });
});

describe("guides", () => {
  it("have unique ids and at least one step", () => {
    const ids = HELP_GUIDES.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const g of HELP_GUIDES) expect(g.steps.length).toBeGreaterThan(0);
  });
});

/* Guides point at real UI. If someone renames or removes a tagged element,
   this fails, so a guide never silently loses its highlight. */

function sourceText(dir: string): string {
  let out = "";
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out += sourceText(p);
    else if (/\.tsx?$/.test(name) && !p.includes("__tests__") && !p.endsWith("helpGuides.ts")) out += readFileSync(p, "utf8");
  }
  return out;
}

describe("guide targets exist in the UI code", () => {
  const src = sourceText(join(__dirname, ".."));
  /** Tags built from a template (`nav-${…}`) or a helpPrefix. */
  const FAMILIES: Record<string, string> = {
    "nav-": "data-help={`nav-${",
    "bottomnav-": "data-help={`bottomnav-${",
    "settings-": "data-help={`settings-${",
    "patient-tab-": 'helpPrefix="patient-tab"',
    "emr-view-": 'helpPrefix="emr-view"',
    "care-view-": 'helpPrefix="care-view"',
  };
  const ids = new Set<string>();
  for (const g of HELP_GUIDES)
    for (const s of g.steps)
      if (s.target) (typeof s.target === "string" ? [s.target] : [s.target.desktop, s.target.mobile]).forEach((t) => ids.add(t));

  it.each([...ids].filter((t) => /^[a-z0-9-]+$/.test(t)))("data-help %s", (id) => {
    const family = Object.keys(FAMILIES).find((prefix) => id.startsWith(prefix));
    const found = src.includes(`"${id}"`) || (family !== undefined && src.includes(FAMILIES[family]));
    expect(found).toBe(true);
  });
});
