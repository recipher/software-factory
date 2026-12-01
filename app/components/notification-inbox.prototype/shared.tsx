// PROTOTYPE — throwaway. Shared bits for the Inbox variants: catalogue wording (from
// "What Notifications should Cadence send, and to whom?", #16), type icons, variant hook, switcher.
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";
import {
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleX,
  MessageCircle,
  ReceiptText,
  Reply,
  Star,
  UserPlus,
} from "lucide-react";
import { UserAvatar } from "~/components/user-avatar";
import { cn } from "~/lib/utils";
import { feed, useFakeFeed, type FeedItem, type WorkflowKey } from "./fake-feed";

export const VARIANTS = {
  A: "Bell + popover",
  B: "Nav item + full page",
  C: "Slide-over sheet",
} as const;
export type VariantKey = keyof typeof VARIANTS;
const KEYS = Object.keys(VARIANTS) as VariantKey[];
const STORAGE = "prototype-inbox-variant";

/** ?variant= wins; otherwise remember the last one, because sidebar links drop the param. */
export function useInboxVariant(): VariantKey {
  const [params] = useSearchParams();
  const fromUrl = params.get("variant") as VariantKey | null;
  const [stored, setStored] = useState<VariantKey>("A");
  useEffect(() => {
    if (fromUrl && KEYS.includes(fromUrl)) {
      sessionStorage.setItem(STORAGE, fromUrl);
      setStored(fromUrl);
    } else {
      const s = sessionStorage.getItem(STORAGE) as VariantKey | null;
      if (s && KEYS.includes(s)) setStored(s);
    }
  }, [fromUrl]);
  return fromUrl && KEYS.includes(fromUrl) ? fromUrl : stored;
}

export const TYPE_META: Record<
  WorkflowKey,
  { label: string; icon: React.ComponentType<{ className?: string }>; tone: string }
> = {
  "new-question": { label: "Question", icon: MessageCircle, tone: "text-sky-600 bg-sky-100 dark:bg-sky-950 dark:text-sky-300" },
  "new-reply": { label: "Reply", icon: Reply, tone: "text-sky-600 bg-sky-100 dark:bg-sky-950 dark:text-sky-300" },
  "refund-request-requested": { label: "Refund Request", icon: ReceiptText, tone: "text-amber-700 bg-amber-100 dark:bg-amber-950 dark:text-amber-300" },
  "refund-request-approved": { label: "Refund Request", icon: CircleCheck, tone: "text-emerald-700 bg-emerald-100 dark:bg-emerald-950 dark:text-emerald-300" },
  "refund-request-declined": { label: "Refund Request", icon: CircleX, tone: "text-rose-700 bg-rose-100 dark:bg-rose-950 dark:text-rose-300" },
  "seat-claimed": { label: "Seat", icon: UserPlus, tone: "text-violet-700 bg-violet-100 dark:bg-violet-950 dark:text-violet-300" },
  "new-rating": { label: "Rating", icon: Star, tone: "text-yellow-700 bg-yellow-100 dark:bg-yellow-950 dark:text-yellow-300" },
};

/** The headline sentence, built from `data` + `actors` (not Knock's rendered markdown block). */
export function Headline({ item }: { item: FeedItem }) {
  const who = <strong className="font-semibold">{item.actors[0]?.name}</strong>;
  const d = item.data;
  const em = (s: string | number) => <span className="font-medium">{s}</span>;
  switch (item.source.key) {
    case "new-question":
      return <>{who} asked a question on {em(d.lesson_title)}</>;
    case "new-reply":
      return <>{who} replied to your comment on {em(d.lesson_title)}</>;
    case "refund-request-requested":
      return <>{who} requested a Refund for {em(d.course_title)}</>;
    case "refund-request-approved":
      return <>Your Refund Request for {em(d.course_title)} was approved. {d.amount} refunded.</>;
    case "refund-request-declined":
      return <>Your Refund Request for {em(d.course_title)} was declined.</>;
    case "seat-claimed":
      return <>{who} claimed a Seat in {em(d.course_title)} ({d.claimed} of {d.total} claimed)</>;
    case "new-rating":
      return <>{who} rated {em(d.course_title)} {"★".repeat(Number(d.stars))}<span className="text-muted-foreground/40">{"★".repeat(5 - Number(d.stars))}</span></>;
  }
}

/** Actor avatar, or the type icon when nobody acted (Refund Request Approved/Declined). */
export function ItemAvatar({ item, badge = false, className }: { item: FeedItem; badge?: boolean; className?: string }) {
  const meta = TYPE_META[item.source.key];
  const Icon = meta.icon;
  const a = item.actors[0];
  if (!a) {
    return (
      <div className={cn("flex size-8 shrink-0 items-center justify-center rounded-full", meta.tone, className)}>
        <Icon className="size-4" />
      </div>
    );
  }
  return (
    <div className="relative shrink-0">
      <UserAvatar name={a.name} avatarUrl={a.avatar} className={className} />
      {badge && (
        <div className={cn("absolute -right-1 -bottom-1 flex size-4 items-center justify-center rounded-full ring-2 ring-background", meta.tone)}>
          <Icon className="size-2.5" />
        </div>
      )}
    </div>
  );
}

/** Prototype stand-in for navigation: mark read, then say where we'd go. */
export function openItem(item: FeedItem) {
  feed.markAsRead(item.id);
  toast(`Would open ${item.data.url}`);
}

export function PrototypeSwitcher() {
  const current = useInboxVariant();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { metadata } = useFakeFeed();

  const go = (dir: 1 | -1) => {
    const next = KEYS[(KEYS.indexOf(current) + dir + KEYS.length) % KEYS.length];
    const p = new URLSearchParams(params);
    p.set("variant", next);
    navigate({ search: p.toString() }, { replace: true });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, [contenteditable]")) return;
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === "ArrowRight") go(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (process.env.NODE_ENV === "production") return null;

  const btn = "rounded-full px-2 py-1 hover:bg-white/15";
  return (
    <div className="fixed bottom-4 left-1/2 z-[100] flex -translate-x-1/2 items-center gap-1 rounded-full bg-zinc-900 px-2 py-1.5 text-xs text-white shadow-xl ring-1 ring-white/10">
      <button className={btn} onClick={() => go(-1)} aria-label="Previous variant">
        <ChevronLeft className="size-4" />
      </button>
      <span className="min-w-44 text-center font-medium">
        {current} ({VARIANTS[current]})
      </span>
      <button className={btn} onClick={() => go(1)} aria-label="Next variant">
        <ChevronRight className="size-4" />
      </button>
      <span className="mx-1 h-4 w-px bg-white/20" />
      <span className="font-mono text-white/70">
        unseen {metadata.unseen_count} · unread {metadata.unread_count} · total {metadata.total_count}
      </span>
      <span className="mx-1 h-4 w-px bg-white/20" />
      <button className={btn} onClick={feed.pushNew}>+ new</button>
      <button className={btn} onClick={feed.toggleEmpty}>empty</button>
      <button className={btn} onClick={feed.reset}>reset</button>
    </div>
  );
}
