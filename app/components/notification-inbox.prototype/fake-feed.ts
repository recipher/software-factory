// PROTOTYPE — throwaway. Answers "What does the Notification inbox look like in Cadence?"
// (recipher/software-factory#19). In-memory fake feed, shaped like Knock's FeedItem /
// FeedMetadata from @knocklabs/client, so the chosen variant maps straight onto the real hooks.
import { useSyncExternalStore } from "react";

export type WorkflowKey =
  | "new-question"
  | "new-reply"
  | "refund-request-requested"
  | "refund-request-approved"
  | "refund-request-declined"
  | "seat-claimed"
  | "new-rating";

export interface KnockActor {
  id: string;
  name: string;
  avatar: string | null;
  __typename: "User";
}

export interface FeedItem {
  __typename: "FeedItem";
  __cursor: string;
  id: string;
  actors: KnockActor[];
  blocks: { name: "body"; type: "markdown"; content: string; rendered: string }[];
  data: Record<string, string | number> & { url: string };
  source: { key: WorkflowKey; version_id: string; categories: string[] };
  inserted_at: string;
  updated_at: string;
  seen_at: string | null;
  read_at: string | null;
  archived_at: string | null;
  total_activities: number;
  total_actors: number;
  tenant: string | null;
}

export interface FeedMetadata {
  total_count: number;
  unread_count: number;
  unseen_count: number;
}

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

const actor = (id: string, name: string): KnockActor => ({
  id,
  name,
  avatar: null,
  __typename: "User",
});

let seq = 0;
function item(
  key: WorkflowKey,
  ageMinutes: number,
  actors: KnockActor[],
  data: FeedItem["data"],
  body: string,
  state: { seen?: boolean; read?: boolean } = {}
): FeedItem {
  seq += 1;
  const at = minutesAgo(ageMinutes);
  return {
    __typename: "FeedItem",
    __cursor: `cursor-${seq}`,
    id: `fi_${seq}`,
    actors,
    blocks: [{ name: "body", type: "markdown", content: body, rendered: body }],
    data,
    source: { key, version_id: "v1", categories: [] },
    inserted_at: at,
    updated_at: at,
    seen_at: state.seen ? at : null,
    read_at: state.read ? at : null,
    archived_at: null,
    total_activities: 1,
    total_actors: actors.length,
    tenant: null,
  };
}

const priya = actor("12", "Priya Shah");
const sam = actor("7", "Sam Okafor");
const ali = actor("21", "Ali Haddad");
const jo = actor("33", "Jo Brennan");
const mei = actor("18", "Mei Lin");

function seedItems(): FeedItem[] {
  seq = 0;
  return [
    item("new-question", 4, [priya], {
      url: "/courses/react-fundamentals/lessons/12#comment-301",
      lesson_title: "useEffect cleanup",
      excerpt:
        "Why does my interval keep firing after the component unmounts? I return a function from the effect but it still logs every second…",
    }, "**Priya Shah** asked a question on *useEffect cleanup*"),
    item("seat-claimed", 22, [jo], {
      url: "/team",
      course_title: "TypeScript for Teams",
      claimed: 3,
      total: 5,
    }, "**Jo Brennan** claimed a Seat in *TypeScript for Teams* (3 of 5 claimed)"),
    item("new-reply", 55, [sam], {
      url: "/courses/react-fundamentals/lessons/9#comment-288",
      lesson_title: "Lifting state up",
      excerpt: "Good catch — you can pass the setter down instead of a callback here.",
    }, "**Sam Okafor** replied to your comment on *Lifting state up*"),
    item("refund-request-requested", 90, [ali], {
      url: "/admin/refunds",
      course_title: "Node.js in Production",
      excerpt: "The course content didn't match the description — the deployment module is missing.",
    }, "**Ali Haddad** requested a Refund for *Node.js in Production*"),
    item("new-rating", 60 * 5, [mei], {
      url: "/instructor/4",
      course_title: "React Fundamentals",
      stars: 4,
    }, "**Mei Lin** rated *React Fundamentals* ★4", { seen: true }),
    item("refund-request-approved", 60 * 26, [], {
      url: "/courses/css-layouts",
      course_title: "CSS Layouts",
      amount: "£49.00",
    }, "Your Refund Request for *CSS Layouts* was approved. £49.00 refunded.", { seen: true }),
    item("refund-request-declined", 60 * 24 * 3, [], {
      url: "/courses/node-in-production",
      course_title: "Node.js in Production",
    }, "Your Refund Request for *Node.js in Production* was declined.", { seen: true, read: true }),
    item("new-question", 60 * 24 * 4, [sam], {
      url: "/courses/react-fundamentals/lessons/3#comment-120",
      lesson_title: "JSX basics",
      excerpt: "Is there any difference between className and class in JSX?",
    }, "**Sam Okafor** asked a question on *JSX basics*", { seen: true, read: true }),
    item("seat-claimed", 60 * 24 * 9, [priya], {
      url: "/team",
      course_title: "TypeScript for Teams",
      claimed: 2,
      total: 5,
    }, "**Priya Shah** claimed a Seat in *TypeScript for Teams* (2 of 5 claimed)", { seen: true, read: true }),
  ];
}

// --- tiny external store so the sidebar entry point, popover, sheet and page share state ---

interface State {
  items: FeedItem[];
  empty: boolean;
}

let state: State = { items: seedItems(), empty: false };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const set = (next: Partial<State>) => {
  state = { ...state, ...next };
  emit();
};

const now = () => new Date().toISOString();
const patch = (ids: string[] | "all", fields: Partial<FeedItem>) =>
  set({
    items: state.items.map((i) =>
      ids === "all" || ids.includes(i.id) ? { ...i, ...fields } : i
    ),
  });

export const feed = {
  markAllAsSeen: () =>
    set({ items: state.items.map((i) => (i.seen_at ? i : { ...i, seen_at: now() })) }),
  markAsRead: (id: string) => patch([id], { read_at: now(), seen_at: now() }),
  markAsUnread: (id: string) => patch([id], { read_at: null }),
  markAllAsRead: () =>
    set({
      items: state.items.map((i) => ({
        ...i,
        read_at: i.read_at ?? now(),
        seen_at: i.seen_at ?? now(),
      })),
    }),
  toggleEmpty: () => set({ empty: !state.empty }),
  reset: () => set({ items: seedItems(), empty: false }),
  pushNew: () => {
    const fresh = item("new-reply", 0, [mei], {
      url: "/courses/react-fundamentals/lessons/12#comment-305",
      lesson_title: "useEffect cleanup",
      excerpt: "Return clearInterval(id) from the effect and it'll stop.",
    }, "**Mei Lin** replied to your comment on *useEffect cleanup*");
    fresh.id = `fi_live_${Date.now()}`;
    set({ items: [fresh, ...state.items] });
  },
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const getSnapshot = () => state;

/** Shaped like Knock's `useNotificationStore(feedClient)` → `{ items, metadata }`. */
export function useFakeFeed(): { items: FeedItem[]; metadata: FeedMetadata } {
  const s = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const items = s.empty ? [] : s.items;
  return {
    items,
    metadata: {
      total_count: items.length,
      unread_count: items.filter((i) => !i.read_at).length,
      unseen_count: items.filter((i) => !i.seen_at).length,
    },
  };
}

export function relativeTime(iso: string): string {
  const diff = (new Date(iso).getTime() - Date.now()) / 1000;
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto", style: "short" });
  const abs = Math.abs(diff);
  if (abs < 60) return "just now";
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  if (abs < 86400 * 7) return rtf.format(Math.round(diff / 86400), "day");
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export function dayGroup(iso: string): "Today" | "Yesterday" | "Earlier" {
  const d = new Date(iso);
  const today = new Date();
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  if (d.getTime() >= startOfToday) return "Today";
  if (d.getTime() >= startOfToday - 86400_000) return "Yesterday";
  return "Earlier";
}
