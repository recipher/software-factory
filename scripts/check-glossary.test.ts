import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findViolations, parseDiff, parseGlossary } from "./check-glossary";

const rules = parseGlossary(readFileSync("GLOSSARY.md", "utf8"));

function check(text: string, file = "app/lib/example.ts") {
  return findViolations(
    { added: [{ file, line: 1, text }], removed: [] },
    rules
  );
}

describe("check-glossary", () => {
  it("flags the terms the PR 35 review caught by hand", () => {
    expect(check("// so an enrolled student counts as able to view")).toEqual([
      'app/lib/example.ts:1: "student" (GLOSSARY.md: say Buyer or Learner)',
    ]);
    expect(check('error: "Not the purchaser\'s country"')).toHaveLength(1);
  });

  it("matches plurals and multi-word terms, ignoring case", () => {
    expect(check("const Students = 1;")).toHaveLength(1);
    expect(check("// once the Cancel  Window closes")).toHaveLength(1);
  });

  it("leaves words inside identifiers alone", () => {
    expect(check("const studentCount = getCustomerId();")).toEqual([]);
  });

  it("leaves context-dependent and everyday terms to the reviewer", () => {
    expect(check("return new Response(message, { status: 404 });")).toEqual([]);
    expect(check("const feed = useKnockFeed();")).toEqual([]);
    expect(check("// enrollment")).toEqual([]);
  });

  it("allows identifiers that predate the glossary", () => {
    expect(check("if (role === UserRole.Student) return;")).toEqual([]);
  });

  it("only checks code", () => {
    expect(check("a student", "docs/adr/0001.md")).toEqual([]);
    expect(check("a student", "GLOSSARY.md")).toEqual([]);
  });

  it("passes lines that only move or get reformatted", () => {
    const file = "app/routes/a.tsx";
    const moved = {
      added: [
        { file, line: 9, text: "<th>" },
        { file, line: 10, text: "  Students" },
      ],
      removed: [{ file, line: 0, text: "<th>Students</th>" }],
    };
    expect(findViolations(moved, rules)).toEqual([]);

    moved.added.push({ file, line: 11, text: "a student" });
    expect(findViolations(moved, rules)).toHaveLength(2);
  });

  it("reads added lines and their numbers from a diff", () => {
    const patch = [
      "diff --git a/app/a.ts b/app/a.ts",
      "--- a/app/a.ts",
      "+++ b/app/a.ts",
      "@@ -3,0 +4,2 @@",
      "+one",
      "+two",
      "diff --git a/app/gone.ts b/app/gone.ts",
      "--- a/app/gone.ts",
      "+++ /dev/null",
      "@@ -1 +0,0 @@",
      "-removed",
    ].join("\n");
    expect(parseDiff(patch)).toEqual({
      added: [
        { file: "app/a.ts", line: 4, text: "one" },
        { file: "app/a.ts", line: 5, text: "two" },
      ],
      removed: [{ file: "app/gone.ts", line: 0, text: "removed" }],
    });
  });
});
