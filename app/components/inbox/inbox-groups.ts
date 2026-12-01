const INBOX_TABS = ["unread", "all"] as const;

export type InboxTab = (typeof INBOX_TABS)[number];

export function isInboxTab(value: string): value is InboxTab {
  return INBOX_TABS.some((tab) => tab === value);
}

export type DayLabel = "Today" | "Yesterday" | "Earlier";

/** The fields of a Notification that the Inbox groups and filters on. */
interface Groupable {
  inserted_at: string;
  read_at: string | null;
}

/** The start of the local calendar day `days` before `now`. */
function startOfDay(now: number, days = 0) {
  const date = new Date(now);
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() - days
  ).getTime();
}

function dayLabel(iso: string, now: number): DayLabel {
  const time = new Date(iso).getTime();
  if (time >= startOfDay(now)) return "Today";
  if (time >= startOfDay(now, 1)) return "Yesterday";
  return "Earlier";
}

/**
 * The Notifications a tab shows, grouped under Today, Yesterday and Earlier
 * by the local calendar day. Empty groups are left out.
 */
export function inboxGroups<T extends Groupable>(
  items: T[],
  tab: InboxTab,
  now = Date.now()
): { label: DayLabel; items: T[] }[] {
  const shown = tab === "unread" ? items.filter((i) => !i.read_at) : items;
  const newestFirst = [...shown].sort(
    (a, b) =>
      new Date(b.inserted_at).getTime() - new Date(a.inserted_at).getTime()
  );
  const labels: DayLabel[] = ["Today", "Yesterday", "Earlier"];
  return labels
    .map((label) => ({
      label,
      items: newestFirst.filter(
        (item) => dayLabel(item.inserted_at, now) === label
      ),
    }))
    .filter((group) => group.items.length > 0);
}
