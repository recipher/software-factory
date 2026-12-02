/**
 * Fails when a line added to the code uses a term GLOSSARY.md says to avoid.
 *
 *   tsx scripts/check-glossary.ts            # added since the merge-base with origin/main, plus untracked files
 *   tsx scripts/check-glossary.ts <ref>      # added since the merge-base with <ref> (or $GLOSSARY_BASE)
 *   tsx scripts/check-glossary.ts --staged   # added in the index (pre-commit)
 *
 * Only net new uses count: a term on an added line is flagged when the change
 * adds more uses of it to that file than it removes. Wording that predates
 * the glossary, and lines that are only moved or reformatted, pass.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const SCANNED = /^(app|scripts|request-logger)\/.*\.tsx?$/;
const SELF = "scripts/check-glossary.ts";
const SKIPPED = new Set([SELF, "scripts/check-glossary.test.ts"]);

/**
 * _Avoid_ terms too common in code for a word match. The review agent
 * still checks these: HTTP `Response`, a rejected Promise, sort `order`,
 * Knock's `feed` API, and so on.
 */
const REVIEWER_ONLY = new Set([
  "activity",
  "alert",
  "denied",
  "feed",
  "message",
  "open",
  "order",
  "our team",
  "pending",
  "post",
  "query",
  "raised",
  "rejected",
  "response",
  "someone",
  "the instructor",
  "ticket",
]);

/** Identifiers that predate the glossary and that new code must still name. */
const EXEMPT = [/\bUserRole\.Student\b/g];

interface Rule {
  avoid: string;
  use: string;
  pattern: RegExp;
}

export function parseGlossary(markdown: string): Rule[] {
  const rules = new Map<string, Rule>();
  let use = "";
  for (const line of markdown.split("\n")) {
    const term = line.match(/^\*\*(.+?)\*\*:/);
    if (term) use = term[1];
    const avoid = line.match(/^_Avoid_:\s*(.+)$/);
    if (!avoid || !use) continue;
    for (const raw of avoid[1].split(",")) {
      const word = raw.trim();
      // "enrollment (for the act of buying)" depends on context: reviewer only.
      if (!word || word.includes("(")) continue;
      if (REVIEWER_ONLY.has(word.toLowerCase())) continue;
      const key = word.toLowerCase();
      const known = rules.get(key);
      if (known) {
        known.use = `${known.use} or ${use}`;
        continue;
      }
      const phrase = word.split(/\s+/).join("\\s+");
      rules.set(key, {
        avoid: word,
        use,
        pattern: new RegExp(`\\b${phrase}s?\\b`, "gi"),
      });
    }
  }
  return [...rules.values()];
}

export interface DiffLine {
  file: string;
  line: number;
  text: string;
}

export interface Diff {
  added: DiffLine[];
  removed: DiffLine[];
}

/** Added and removed lines from a `git diff -U0` patch. */
export function parseDiff(patch: string): Diff {
  const added: DiffLine[] = [];
  const removed: DiffLine[] = [];
  let file = "";
  let oldFile = "";
  let line = 0;
  for (const row of patch.split("\n")) {
    if (row.startsWith("--- ")) {
      oldFile = row.startsWith("--- a/") ? row.slice(6) : "";
      continue;
    }
    if (row.startsWith("+++ ")) {
      file = row.startsWith("+++ b/") ? row.slice(6) : "";
      continue;
    }
    const hunk = row.match(/^@@ -\S+ \+(\d+)/);
    if (hunk) {
      line = Number(hunk[1]);
      continue;
    }
    if (row.startsWith("+") && file) {
      added.push({ file, line, text: row.slice(1) });
      line++;
    } else if (row.startsWith("-") && oldFile) {
      removed.push({ file: oldFile, line: 0, text: row.slice(1) });
    }
  }
  return { added, removed };
}

function hits(rule: Rule, text: string) {
  const scrubbed = EXEMPT.reduce((t, re) => t.replace(re, ""), text);
  return scrubbed.match(rule.pattern) ?? [];
}

export function findViolations({ added, removed }: Diff, rules: Rule[]) {
  const found: string[] = [];
  const checked = (l: DiffLine) => SCANNED.test(l.file) && !SKIPPED.has(l.file);
  for (const rule of rules) {
    const removedUses = new Map<string, number>();
    for (const l of removed.filter(checked)) {
      const n = hits(rule, l.text).length;
      removedUses.set(l.file, (removedUses.get(l.file) ?? 0) + n);
    }
    const addedHits = new Map<string, string[]>();
    for (const l of added.filter(checked)) {
      for (const hit of hits(rule, l.text)) {
        const list = addedHits.get(l.file) ?? [];
        list.push(
          `${l.file}:${l.line}: "${hit}" (GLOSSARY.md: say ${rule.use})`
        );
        addedHits.set(l.file, list);
      }
    }
    for (const [file, list] of addedHits) {
      if (list.length > (removedUses.get(file) ?? 0)) found.push(...list);
    }
  }
  return found.sort();
}

function git(...args: string[]) {
  return execFileSync("git", args, {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}

function changes(arg: string | undefined): Diff {
  if (arg === "--staged") {
    return parseDiff(git("diff", "--staged", "-U0", "--no-color"));
  }
  const diff = parseDiff(
    git("diff", "--merge-base", arg ?? "origin/main", "-U0", "--no-color")
  );
  const untracked = git("ls-files", "--others", "--exclude-standard")
    .split("\n")
    .filter((file) => SCANNED.test(file));
  for (const file of untracked) {
    readFileSync(file, "utf8")
      .split("\n")
      .forEach((text, i) => diff.added.push({ file, line: i + 1, text }));
  }
  return diff;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const rules = parseGlossary(readFileSync("GLOSSARY.md", "utf8"));
  const violations = findViolations(
    changes(process.argv[2] ?? process.env.GLOSSARY_BASE),
    rules
  );
  if (violations.length > 0) {
    console.error(violations.join("\n"));
    console.error(
      `\n${violations.length} glossary term(s) to replace. If a term is right here, add it to EXEMPT in ${SELF}.`
    );
    process.exit(1);
  }
}
