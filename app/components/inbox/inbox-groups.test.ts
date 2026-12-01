import { describe, expect, it } from "vitest";
import { inboxGroups } from "./inbox-groups";

// Local times, so the tests hold in any timezone. "Now" is 1 Dec, 10:00.
const now = new Date(2026, 11, 1, 10, 0).getTime();
const dec = (day: number, hour: number) =>
  new Date(2026, 11, day, hour).toISOString();
const nov = (day: number, hour: number) =>
  new Date(2026, 10, day, hour).toISOString();

function item(id: string, insertedAt: string, readAt: string | null = null) {
  return { id, inserted_at: insertedAt, read_at: readAt };
}

describe("inboxGroups", () => {
  it("groups Notifications under Today, Yesterday and Earlier by calendar day", () => {
    const items = [
      item("today-early", dec(1, 0)),
      item("yesterday-late", nov(30, 23)),
      item("earlier", nov(29, 12)),
    ];

    expect(inboxGroups(items, "all", now)).toEqual([
      { label: "Today", items: [items[0]] },
      { label: "Yesterday", items: [items[1]] },
      { label: "Earlier", items: [items[2]] },
    ]);
  });

  it("lists the newest Notification first in each group", () => {
    const items = [
      item("nine", dec(1, 9)),
      item("eight", dec(1, 8)),
      item("nine-thirty", new Date(2026, 11, 1, 9, 30).toISOString()),
    ];

    expect(inboxGroups(items, "all", now)[0].items.map((i) => i.id)).toEqual([
      "nine-thirty",
      "nine",
      "eight",
    ]);
  });

  it("shows only unread Notifications on the Unread tab, and every one on All", () => {
    const items = [
      item("unread", dec(1, 9)),
      item("read", dec(1, 8), dec(1, 9)),
      item("read-earlier", nov(20, 8), nov(21, 9)),
    ];

    expect(inboxGroups(items, "unread", now)).toEqual([
      { label: "Today", items: [items[0]] },
    ]);
    expect(
      inboxGroups(items, "all", now).flatMap((g) => g.items.map((i) => i.id))
    ).toEqual(["unread", "read", "read-earlier"]);
  });

  it("has no groups when the tab has nothing to show", () => {
    expect(
      inboxGroups([item("read", dec(1, 8), dec(1, 9))], "unread", now)
    ).toEqual([]);
    expect(inboxGroups([], "all", now)).toEqual([]);
  });
});
