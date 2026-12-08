/**
 * Keyword search for the Help Assistant. Runs entirely in the browser: the
 * question is never sent anywhere.
 *
 * Both the question and every guide/FAQ go through the same normalization
 * (lowercase → drop filler words → map synonyms → light stemming). Small typos
 * ("pateint") are corrected against the index vocabulary.
 *
 * Each entry is scored by the share of the question it explains, with words
 * weighted by how rare they are across all entries: "password" says much more
 * than "patient", which appears everywhere. A word the index has never seen
 * ("delete", "export") counts fully against every entry, so questions about
 * things we have no help for come out unsure instead of wrongly confident.
 *
 * The result is one of three outcomes, so the assistant never guesses:
 *   answer  – one entry clearly fits
 *   unsure  – a few could fit: ask "Did you mean…?"
 *   none    – nothing fits: say so and offer topics + support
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

export type HelpSearchResult =
  | { kind: "answer"; best: HelpHit; related: HelpHit[] }
  | { kind: "unsure"; options: HelpHit[] }
  | { kind: "none"; suggestions: HelpHit[] };

const STOPWORDS = new Set(
  (
    "a an the i me my we our you your it its this that these those is are was be been am do does did done " +
    "how what where when which who why can could would should will shall may might must " +
    "to of in on at for from by with about into onto as and or but if so then than " +
    "please help want need trying try way there here up out just also not any some " +
    "go get got see find show open use using able let tell know " +
    "hi hello hey thanks thank ok okay sorry " +
    "system app application website site page screen option button thing something place process " +
    "quickly easily properly actually again now really exactly kind sort"
  ).split(" "),
);

/** Words people use interchangeably, mapped to one form. */
const SYNONYMS: Record<string, string> = {
  create: "add", new: "add", register: "add", enter: "add", make: "add", insert: "add", put: "add",
  client: "patient", clients: "patient", customer: "patient", customers: "patient", person: "patient", people: "patient",
  appt: "appointment", appts: "appointment", booking: "book", reserve: "book", schedule: "book", scheduling: "book",
  update: "edit", change: "edit", modify: "edit", amend: "edit", fix: "edit", correct: "edit",
  doc: "document", docs: "document", file: "document", files: "document", paper: "document", attachment: "document", letter: "document",
  attach: "upload", import: "upload",
  medicine: "medication", medicines: "medication", meds: "medication", drug: "medication", drugs: "medication", prescription: "medication", prescribe: "medication", tablet: "medication",
  holiday: "leave", vacation: "leave", absence: "leave",
  colour: "color", colours: "color", colors: "color",
  passcode: "pin",
  opening: "hour", timing: "hour", timings: "hour",
  notification: "notify", notifications: "notify", alert: "notify", alerts: "notify",
  photo: "picture", image: "picture", pic: "picture",
  search: "find", lookup: "find", locate: "find",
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

/** Multi-word expressions that mean one thing, applied before splitting. */
const EXPRESSIONS: [RegExp, string][] = [
  [/\b(not|isnt|doesnt|dont|wont|cant|cannot|stopped|stop) (work|working|load|loading|open|opening)\b/g, "broken"],
  [/\bworking (hours|days|time|times)\b/g, "hours"],
  [/\bno[ -]?show\b/g, "noshow"],
  [/\bdidnt (show|come|turn up|attend)\b/g, "noshow"],
];

export function tokenize(text: string): string[] {
  let t = text.toLowerCase().replace(/['’]/g, "");
  t = t.replace(/[^a-z0-9]+/g, " ");
  for (const [pattern, replacement] of EXPRESSIONS) t = t.replace(pattern, replacement);
  return t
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
  /** Tokens that rule this entry out. */
  excludes: Set<string>;
}

export interface HelpIndex {
  entries: IndexedEntry[];
  vocabulary: string[];
  /** Rarity weight per known token. Unknown tokens weigh UNKNOWN_WEIGHT. */
  weights: Map<string, number>;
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
      excludes: new Set((g.excludes ?? []).flatMap(tokenize)),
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
      excludes: new Set(),
    });
  }

  // Inverse document frequency over the strong tokens: rare words weigh more.
  const df = new Map<string, number>();
  for (const e of entries) e.strong.forEach((t) => df.set(t, (df.get(t) ?? 0) + 1));
  const n = entries.length;
  const weights = new Map<string, number>();
  df.forEach((count, t) => weights.set(t, Math.log(1 + n / count)));

  const vocab = new Set<string>(df.keys());
  for (const e of entries) e.weak.forEach((t) => vocab.add(t));
  return { entries, vocabulary: [...vocab], weights };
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

const WEAK_SHARE = 0.35;
const PHRASE_BONUS = 0.2;
/** Share of the question an entry must explain to be the answer… */
const CONFIDENT = 0.62;
/** …and how far ahead of the runner-up it must be. */
const LEAD = 0.15;
/** Worth asking "Did you mean…?" about. */
const POSSIBLE = 0.4;
/** Loosely related: offered only as "these might be related". */
const RELATED = 0.35;
/** Rarity weight above which a single word is specific enough to answer on its own. */
const DISTINCTIVE = 2;

export function searchHelp(index: HelpIndex, question: string): HelpSearchResult {
  const tokens = [...new Set(tokenize(question).map((t) => correct(t, index)))];
  if (tokens.length === 0) return { kind: "none", suggestions: [] };

  // Words we've never seen weigh as much as the rarest word we know.
  const unknownWeight = Math.max(...index.weights.values(), 1);
  const weightOf = (t: string) => index.weights.get(t) ?? unknownWeight;
  const total = tokens.reduce((sum, t) => sum + weightOf(t), 0);

  const hits: HelpHit[] = [];
  for (const e of index.entries) {
    if (tokens.some((t) => e.excludes.has(t))) continue;
    let covered = 0;
    for (const t of tokens) {
      if (e.strong.has(t)) covered += weightOf(t);
      else if (e.weak.has(t)) covered += weightOf(t) * WEAK_SHARE;
    }
    if (covered === 0) continue;
    // Reward entries whose own phrase ("practice hours") is in the question.
    // A one-word question that is exactly one of its keywords counts too, if
    // the word is distinctive ("reschedule", not "patient").
    const phraseHit = e.phrases.some(
      (p) =>
        (p.length > 1 || (tokens.length === 1 && weightOf(tokens[0]) >= DISTINCTIVE)) &&
        p.every((t) => tokens.includes(t)),
    );
    hits.push({ entry: e.entry, score: covered / total + (phraseHit ? PHRASE_BONUS : 0) });
  }

  // Ties go to guides: they can walk the practitioner through it.
  hits.sort((a, b) => b.score - a.score || (a.entry.kind === "guide" ? -1 : 1) - (b.entry.kind === "guide" ? -1 : 1));

  const [top, second] = hits;
  if (top && top.score >= CONFIDENT && (!second || top.score - second.score >= LEAD)) {
    const related = hits.slice(1).filter((h) => h.score >= Math.max(0.6, top.score * 0.7)).slice(0, 2);
    return { kind: "answer", best: top, related };
  }
  const possible = hits.filter((h) => h.score >= POSSIBLE).slice(0, 3);
  if (possible.length > 0) return { kind: "unsure", options: possible };
  return { kind: "none", suggestions: hits.filter((h) => h.score >= RELATED).slice(0, 3) };
}
