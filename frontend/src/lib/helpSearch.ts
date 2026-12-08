/**
 * Keyword search for the Help Assistant. Runs entirely in the browser: the
 * question is never sent anywhere.
 *
 * Both the question and every guide/FAQ go through the same normalization
 * (lowercase → drop filler words → map synonyms → light stemming), then each
 * entry is scored by how much of the question it covers. Small typos
 * ("pateint") are corrected against the index vocabulary first.
 */

import type { HelpGuide } from "./helpGuides";

export interface HelpFaq {
  _id: string;
  question: string;
  answer: string;
}

export type HelpEntry =
  | { kind: "guide"; id: string; title: string }
  | { kind: "faq"; id: string; title: string; answer: string };

export interface HelpHit {
  entry: HelpEntry;
  score: number;
}

export interface HelpSearchResult {
  /** A confident answer, or null when nothing matched well. */
  best: HelpHit | null;
  /** Other good matches worth offering under the answer. */
  related: HelpHit[];
  /** When there's no confident answer: the closest few, if any scored at all. */
  suggestions: HelpHit[];
}

const STOPWORDS = new Set(
  (
    "a an the i me my we our you your it its this that these those is are was be been am do does did done " +
    "how what where when which who why can could would should will shall may might must " +
    "to of in on at for from by with about into onto as and or but if so then than " +
    "please help want need trying try way there here up out just also not any some " +
    "go get got see find show open use using able let tell know"
  ).split(" "),
);

/** Words people use interchangeably, mapped to one form. */
const SYNONYMS: Record<string, string> = {
  create: "add", new: "add", register: "add", enter: "add", make: "add", insert: "add", put: "add", record: "add",
  client: "patient", clients: "patient", customer: "patient", customers: "patient", person: "patient", someone: "patient", people: "patient",
  appt: "appointment", appts: "appointment", booking: "book", reserve: "book", schedule: "book", scheduling: "book",
  update: "edit", change: "edit", modify: "edit", amend: "edit", fix: "edit", correct: "edit",
  doc: "document", docs: "document", file: "document", files: "document", paper: "document", attachment: "document", letter: "document",
  attach: "upload", import: "upload",
  medicine: "medication", medicines: "medication", meds: "medication", drug: "medication", drugs: "medication", prescription: "medication", prescribe: "medication", tablet: "medication",
  holiday: "leave", vacation: "leave", absence: "leave",
  remove: "cancel", delete: "cancel",
  passcode: "pin",
  colour: "color",
  opening: "hour", working: "hour", timing: "hour", timings: "hour",
};

function stem(word: string): string {
  let w = word;
  if (w.length > 5 && w.endsWith("ing")) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith("ed")) w = w.slice(0, -2);
  else if (w.length > 4 && w.endsWith("es")) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
  if (w.length > 4 && w.endsWith("e")) w = w.slice(0, -1);
  return w;
}

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w && !STOPWORDS.has(w))
    .map((w) => stem(SYNONYMS[w] ?? w));
}

/** Edit distance with transpositions (optimal string alignment). */
function editDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

interface IndexedEntry {
  entry: HelpEntry;
  /** Tokens from the title, keywords or FAQ question: full weight. */
  strong: Set<string>;
  /** Tokens only in an FAQ answer: low weight. */
  weak: Set<string>;
  /** Keyword phrases (as token lists) that earn a bonus when fully present. */
  phrases: string[][];
}

export interface HelpIndex {
  entries: IndexedEntry[];
  vocabulary: string[];
}

export function buildHelpIndex(guides: HelpGuide[], faqs: HelpFaq[]): HelpIndex {
  const entries: IndexedEntry[] = [];

  for (const g of guides) {
    const phrases = [g.title, ...g.keywords].map(tokenize).filter((p) => p.length > 0);
    entries.push({
      entry: { kind: "guide", id: g.id, title: g.title },
      strong: new Set(phrases.flat()),
      weak: new Set(),
      phrases,
    });
  }

  for (const f of faqs) {
    const q = tokenize(f.question);
    const strong = new Set(q);
    entries.push({
      entry: { kind: "faq", id: f._id, title: f.question, answer: f.answer },
      strong,
      weak: new Set(tokenize(f.answer).filter((t) => !strong.has(t))),
      phrases: q.length > 1 ? [q] : [],
    });
  }

  const vocab = new Set<string>();
  for (const e of entries) {
    e.strong.forEach((t) => vocab.add(t));
    e.weak.forEach((t) => vocab.add(t));
  }
  return { entries, vocabulary: [...vocab] };
}

/** Replace a word the index doesn't know with its closest known spelling. */
function correct(token: string, index: HelpIndex): string {
  if (token.length < 4 || index.vocabulary.includes(token)) return token;
  const maxDistance = token.length >= 7 ? 2 : 1;
  let best = token;
  let bestDistance = maxDistance + 1;
  for (const v of index.vocabulary) {
    if (Math.abs(v.length - token.length) > maxDistance) continue;
    const dist = editDistance(token, v);
    if (dist < bestDistance) {
      best = v;
      bestDistance = dist;
    }
  }
  return best;
}

const WEAK_WEIGHT = 0.35;
const PHRASE_BONUS = 0.5;
/** Share of the question an entry must cover to count as an answer. */
const CONFIDENT = 0.5;

export function searchHelp(index: HelpIndex, question: string): HelpSearchResult {
  const tokens = [...new Set(tokenize(question).map((t) => correct(t, index)))];
  if (tokens.length === 0) return { best: null, related: [], suggestions: [] };

  const hits: HelpHit[] = [];
  for (const e of index.entries) {
    let raw = 0;
    for (const t of tokens) {
      if (e.strong.has(t)) raw += 1;
      else if (e.weak.has(t)) raw += WEAK_WEIGHT;
    }
    if (raw === 0) continue;
    // Reward entries whose own phrase ("add patient") appears in the question.
    const phraseHit = e.phrases.some((p) => p.length > 1 && p.every((t) => tokens.includes(t)));
    const score = raw / tokens.length + (phraseHit ? PHRASE_BONUS : 0);
    hits.push({ entry: e.entry, score });
  }

  // Ties go to guides: they can walk the practitioner through it.
  hits.sort((a, b) => b.score - a.score || (a.entry.kind === "guide" ? -1 : 1) - (b.entry.kind === "guide" ? -1 : 1));

  const top = hits[0];
  if (!top || top.score < CONFIDENT) {
    return { best: null, related: [], suggestions: hits.slice(0, 3) };
  }
  const related = hits.slice(1).filter((h) => h.score >= Math.max(CONFIDENT, top.score * 0.75)).slice(0, 2);
  return { best: top, related, suggestions: [] };
}
