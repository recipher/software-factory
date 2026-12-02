import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Every table the migrations create gets seed rows, so a new table can't ship
// with an empty local database (see the database-migrations skill).
// A table that is empty on purpose goes here, with the reason.
const EMPTY_ON_PURPOSE: Record<string, string> = {};

let dir: string;
let sqlite: Database.Database;

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "seed-test-"));
  const dbPath = path.join(dir, "seed.db");
  execFileSync("npx", ["tsx", "scripts/seed.ts"], {
    env: { ...process.env, SEED_DB_PATH: dbPath, KNOCK_SECRET_API_KEY: "" },
    stdio: "pipe",
  });
  sqlite = new Database(dbPath, { readonly: true });
}, 120_000);

afterAll(() => {
  sqlite?.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("the seed", () => {
  it("puts rows in every table", () => {
    const tables = sqlite
      .prepare(
        "select name from sqlite_master where type = 'table' and name not like 'sqlite_%' and name not like '__drizzle%'"
      )
      .all() as { name: string }[];
    expect(tables.length).toBeGreaterThan(0);

    const empty = tables
      .map(({ name }) => name)
      .filter((name) => !(name in EMPTY_ON_PURPOSE))
      .filter(
        (name) =>
          (
            sqlite.prepare(`select count(*) as n from "${name}"`).get() as {
              n: number;
            }
          ).n === 0
      );
    expect(empty).toEqual([]);
  });
});
