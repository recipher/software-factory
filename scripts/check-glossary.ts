// Fails when code in app/ or scripts/ uses a term GLOSSARY.md lists under _Avoid_.
// GLOSSARY.md is the source of truth: a new _Avoid_ term is checked automatically.
//
// Hits that predate this check live in scripts/glossary-baseline.json, keyed by
// file and term. A file may not gain hits beyond its baseline. After renaming
// old hits away, shrink the baseline with `npm run lint:glossary -- --update-baseline`.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const BASELINE = "scripts/glossary-baseline.json";

// Avoid terms that are also ordinary code vocabulary here. The glossary steers
// prose about these concepts; it can't stop `users` being a table name.
const ALLOWED: Record<string, string> = {
  user: "the users table and every signed-in person",
  "the team": "Team is a real entity (teams table)",
  staff: "staff is the access-tier name for Instructor plus Platform Admin",
  access: "content access is a computed permission, not an Enrollment",
  progress: "lesson_progress is a table",
  thread: "comment threads are the UI structure",
  answer: "quiz answers are a table",
  order: "SQL ORDER BY",
  transaction: "database transactions",
  coupon: "coupons is a table",
  code: "coupon codes and source code",
  pending: "a generic UI state",
  requested: "a generic past tense",
  completed: "lesson completion status",
  cancellation: "request cancellation in fetchers",
  message: "error and toast messages",
  activity: "generic UI word",
  alert: "the Alert UI component",
  star: "course ratings are stars",
  viewed: "generic past tense",
  author: "comment authors",
  creator: "course creator is a column name",
  memo: "React.useMemo",
  annotation: "TypeScript type annotations in seeded lesson text",
};

type Term = { term: string; words: string[] };

function avoidTerms(): Term[] {
  const terms: Term[] = [];
  for (const line of readFileSync("GLOSSARY.md", "utf8").split("\n")) {
    const m = line.match(/^_Avoid_:\s*(.*)$/);
    if (!m) continue;
    for (const raw of m[1].split(/,(?![^(]*\))/)) {
      if (raw.includes("(")) continue; // qualified: only wrong in some contexts
      const term = raw.trim().toLowerCase();
      if (!term || term in ALLOWED) continue;
      terms.push({ term, words: term.split(/\s+/) });
    }
  }
  return terms;
}

// "getNotesForLearner" and "learner_id" both become "get notes for learner".
// Punctuation splits segments, so "a team. Purchase seats" is not "team purchase".
function segments(text: string): string[][] {
  return text
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[.,;:!?()]/)
    .map((seg) => seg.split(/[^a-z0-9]+/).filter(Boolean));
}

function matches(lineWords: string[], { words: t }: Term): boolean {
  outer: for (let i = 0; i + t.length <= lineWords.length; i++) {
    for (let j = 0; j < t.length; j++) {
      const w = lineWords[i + j];
      const last = j === t.length - 1;
      if (w !== t[j] && !(last && (w === t[j] + "s" || w === t[j] + "es"))) {
        continue outer;
      }
    }
    return true;
  }
  return false;
}

const terms = avoidTerms();
const files = execFileSync(
  "git",
  ["ls-files", "--cached", "--others", "--exclude-standard", "app", "scripts"],
  { encoding: "utf8" }
)
  .split("\n")
  .filter((f) => /\.(ts|tsx)$/.test(f) && f !== "scripts/check-glossary.ts");

const counts: Record<string, number> = {};
const lines: Record<string, string[]> = {};
for (const file of files) {
  readFileSync(file, "utf8")
    .split("\n")
    .forEach((line, i) => {
      const segs = segments(line);
      for (const t of terms) {
        if (!segs.some((seg) => matches(seg, t))) continue;
        const key = `${file} :: ${t.term}`;
        counts[key] = (counts[key] ?? 0) + 1;
        (lines[key] ??= []).push(`${file}:${i + 1}: ${line.trim()}`);
      }
    });
}

if (process.argv.includes("--update-baseline")) {
  const sorted = Object.fromEntries(Object.entries(counts).sort());
  writeFileSync(BASELINE, JSON.stringify(sorted, null, 2) + "\n");
  console.log(`Wrote ${Object.keys(sorted).length} entries to ${BASELINE}.`);
  process.exit(0);
}

const baseline: Record<string, number> = existsSync(BASELINE)
  ? JSON.parse(readFileSync(BASELINE, "utf8"))
  : {};
const over = Object.keys(counts).filter(
  (key) => counts[key] > (baseline[key] ?? 0)
);

if (over.length) {
  for (const key of over) {
    const [, term] = key.split(" :: ");
    console.error(
      `"${term}" is a GLOSSARY.md _Avoid_ term (${counts[key]} found, ${baseline[key] ?? 0} allowed):`
    );
    console.error(lines[key].map((l) => `  ${l}`).join("\n"));
  }
  console.error("\nUse the glossary's term instead.");
  process.exit(1);
}
