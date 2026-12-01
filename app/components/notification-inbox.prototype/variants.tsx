// PROTOTYPE — throwaway. "Three variants of the Inbox, switchable via ?variant=, mounted in the
// real sidebar (app/components/sidebar.tsx) on every app route."
//   A  Bell + popover       — bell beside the logo; badge = unseen count; opening marks all seen.
//   B  Nav item + full page — "Inbox" nav item; pill = unread count; /prototype/inbox page; nothing
//                             changes on open, only clicking (or the per-row toggle) marks read.
//   C  Slide-over sheet     — bell in the user row; a dot (no number) when anything is unseen;
//                             full-height sheet from the right with Unread / All tabs.
import { useState } from "react";
import { NavLink } from "react-router";
import { Dialog, Popover } from "radix-ui";
import { Bell, BellOff, Check, CheckCheck, Inbox as InboxIcon, Mail, MailOpen, X } from "lucide-react";
import { cn } from "~/lib/utils";
import { dayGroup, feed, relativeTime, useFakeFeed, type FeedItem } from "./fake-feed";
import { Headline, ItemAvatar, openItem, TYPE_META, useInboxVariant } from "./shared";

/** Mounted by the sidebar in three slots; each variant claims one. */
export function InboxEntry({ slot }: { slot: "header" | "nav" | "footer" }) {
  const v = useInboxVariant();
  if (slot === "header" && v === "A") return <VariantAEntry />;
  if (slot === "nav" && v === "B") return <VariantBEntry />;
  if (slot === "footer" && v === "C") return <VariantCEntry />;
  return null;
}

// ---------------------------------------------------------------- A: bell + popover

function VariantAEntry() {
  const { items, metadata } = useFakeFeed();
  return (
    <Popover.Root onOpenChange={(open) => open && feed.markAllAsSeen()}>
      <Popover.Trigger asChild>
        <button
          className="relative ml-auto rounded-md p-1.5 text-sidebar-foreground/70 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
          aria-label={`Inbox, ${metadata.unseen_count} new`}
        >
          <Bell className="size-4" />
          {metadata.unseen_count > 0 && (
            <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white">
              {metadata.unseen_count > 9 ? "9+" : metadata.unseen_count}
            </span>
          )}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="right"
          align="start"
          sideOffset={12}
          className="z-50 flex max-h-[32rem] w-96 flex-col overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-lg"
        >
          <div className="flex items-center justify-between border-b px-4 py-3">
            <div className="text-sm font-semibold">Inbox</div>
            {metadata.unread_count > 0 && (
              <button onClick={feed.markAllAsRead} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
                <CheckCheck className="size-3.5" /> Mark all as read
              </button>
            )}
          </div>
          {items.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-6 py-12 text-center text-sm text-muted-foreground">
              <Bell className="size-6 opacity-40" />
              You're all caught up.
            </div>
          ) : (
            <ul className="overflow-y-auto">
              {items.map((item) => (
                <li key={item.id}>
                  <Popover.Close asChild>
                    <button
                      onClick={() => openItem(item)}
                      className={cn(
                        "flex w-full gap-3 border-b px-4 py-3 text-left text-sm transition-colors last:border-b-0 hover:bg-accent",
                        !item.read_at && "bg-primary/5"
                      )}
                    >
                      <ItemAvatar item={item} />
                      <div className="min-w-0 flex-1">
                        <div className={cn("leading-snug", item.read_at && "text-muted-foreground")}>
                          <Headline item={item} />
                        </div>
                        {item.data.excerpt && (
                          <div className="mt-0.5 truncate text-xs text-muted-foreground">{item.data.excerpt}</div>
                        )}
                        <div className="mt-1 text-xs text-muted-foreground">{relativeTime(item.inserted_at)}</div>
                      </div>
                      {!item.read_at && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
                    </button>
                  </Popover.Close>
                </li>
              ))}
            </ul>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

// ---------------------------------------------------------------- B: nav item + full page

function VariantBEntry() {
  const { metadata } = useFakeFeed();
  return (
    <NavLink
      to="/prototype/inbox"
      className={({ isActive }) =>
        cn(
          "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
          isActive
            ? "bg-sidebar-accent text-sidebar-accent-foreground"
            : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        )
      }
    >
      <InboxIcon className="size-4" />
      Inbox
      {metadata.unread_count > 0 && (
        <span className="ml-auto rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold leading-none text-primary-foreground">
          {metadata.unread_count}
        </span>
      )}
    </NavLink>
  );
}

export function VariantBPage() {
  const { items, metadata } = useFakeFeed();
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const shown = filter === "unread" ? items.filter((i) => !i.read_at) : items;
  const groups = (["Today", "Yesterday", "Earlier"] as const)
    .map((g) => ({ g, items: shown.filter((i) => dayGroup(i.inserted_at) === g) }))
    .filter((x) => x.items.length > 0);

  return (
    <div className="mx-auto max-w-3xl px-8 py-10">
      <div className="mb-6 flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Inbox</h1>
          <p className="text-sm text-muted-foreground">
            {metadata.unread_count > 0 ? `${metadata.unread_count} unread` : "Nothing unread"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-md border p-0.5 text-sm">
            {(["all", "unread"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={cn("rounded px-3 py-1 capitalize", filter === f ? "bg-muted font-medium" : "text-muted-foreground")}
              >
                {f}
              </button>
            ))}
          </div>
          <button
            onClick={feed.markAllAsRead}
            disabled={metadata.unread_count === 0}
            className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm hover:bg-muted disabled:opacity-40"
          >
            <CheckCheck className="size-4" /> Mark all as read
          </button>
        </div>
      </div>

      {groups.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed py-20 text-center">
          <InboxIcon className="size-10 text-muted-foreground/40" />
          <div className="font-medium">{filter === "unread" ? "No unread Notifications" : "Your Inbox is empty"}</div>
          <p className="max-w-sm text-sm text-muted-foreground">
            When someone asks a question, replies to you, or something happens with your Purchases, it'll show up here.
          </p>
        </div>
      ) : (
        groups.map(({ g, items }) => (
          <section key={g} className="mb-8">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{g}</h2>
            <ul className="divide-y rounded-xl border">
              {items.map((item) => (
                <BRow key={item.id} item={item} />
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}

function BRow({ item }: { item: FeedItem }) {
  const meta = TYPE_META[item.source.key];
  return (
    <li className={cn("group relative flex gap-4 px-5 py-4", !item.read_at && "bg-primary/5")}>
      {!item.read_at && <span className="absolute top-0 bottom-0 left-0 w-1 rounded-l-xl bg-primary" />}
      <ItemAvatar item={item} badge className="size-10" />
      <button onClick={() => openItem(item)} className="min-w-0 flex-1 text-left">
        <div className="mb-1 flex items-center gap-2 text-xs">
          <span className={cn("rounded px-1.5 py-0.5 font-medium", meta.tone)}>{meta.label}</span>
          <span className="text-muted-foreground">{relativeTime(item.inserted_at)}</span>
        </div>
        <div className={cn("text-sm", !item.read_at ? "text-foreground" : "text-muted-foreground")}>
          <Headline item={item} />
        </div>
        {item.data.excerpt && (
          <blockquote className="mt-2 border-l-2 pl-3 text-sm text-muted-foreground">{item.data.excerpt}</blockquote>
        )}
      </button>
      <button
        onClick={() => (item.read_at ? feed.markAsUnread(item.id) : feed.markAsRead(item.id))}
        title={item.read_at ? "Mark as unread" : "Mark as read"}
        className="self-start rounded-md p-1.5 text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-foreground group-hover:opacity-100"
      >
        {item.read_at ? <Mail className="size-4" /> : <MailOpen className="size-4" />}
      </button>
    </li>
  );
}

// ---------------------------------------------------------------- C: slide-over sheet

function VariantCEntry() {
  const { metadata } = useFakeFeed();
  return (
    <Dialog.Root onOpenChange={(open) => open && feed.markAllAsSeen()}>
      <Dialog.Trigger asChild>
        <button
          title="Inbox"
          className="relative rounded-md p-1 text-sidebar-foreground/50 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        >
          <Bell className="size-4" />
          {metadata.unseen_count > 0 && (
            <span className="absolute top-0.5 right-0.5 size-2 rounded-full bg-red-600 ring-2 ring-sidebar" />
          )}
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/20" />
        <Dialog.Content className="fixed top-0 right-0 z-50 flex h-full w-[26rem] flex-col border-l bg-background shadow-2xl">
          <CSheet />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function CSheet() {
  const { items, metadata } = useFakeFeed();
  const [tab, setTab] = useState<"unread" | "all">("unread");
  const shown = tab === "unread" ? items.filter((i) => !i.read_at) : items;
  const groups = (["Today", "Yesterday", "Earlier"] as const)
    .map((g) => ({ g, items: shown.filter((i) => dayGroup(i.inserted_at) === g) }))
    .filter((x) => x.items.length > 0);

  return (
    <>
      <div className="flex items-center justify-between px-5 pt-5 pb-3">
        <Dialog.Title className="text-lg font-semibold">Inbox</Dialog.Title>
        <Dialog.Close className="rounded-md p-1 text-muted-foreground hover:bg-muted">
          <X className="size-4" />
        </Dialog.Close>
      </div>
      <Dialog.Description className="sr-only">Your Notifications</Dialog.Description>
      <div className="flex items-center justify-between border-b px-5">
        <div className="flex gap-4 text-sm">
          {(["unread", "all"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={cn(
                "-mb-px border-b-2 pb-2 capitalize",
                tab === t ? "border-foreground font-medium" : "border-transparent text-muted-foreground"
              )}
            >
              {t}
              {t === "unread" && metadata.unread_count > 0 && (
                <span className="ml-1.5 text-xs text-muted-foreground">{metadata.unread_count}</span>
              )}
            </button>
          ))}
        </div>
        {metadata.unread_count > 0 && (
          <button onClick={feed.markAllAsRead} className="pb-2 text-xs text-muted-foreground hover:text-foreground">
            Mark all as read
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto">
        {groups.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-8 text-center text-sm text-muted-foreground">
            {tab === "unread" ? <Check className="size-8 opacity-40" /> : <BellOff className="size-8 opacity-40" />}
            {tab === "unread" ? "You've read everything." : "No Notifications yet."}
          </div>
        ) : (
          groups.map(({ g, items }) => (
            <div key={g}>
              <div className="sticky top-0 bg-background/95 px-5 pt-4 pb-1 text-xs font-medium text-muted-foreground backdrop-blur">
                {g}
              </div>
              {items.map((item) => (
                <Dialog.Close asChild key={item.id}>
                  <button
                    onClick={() => openItem(item)}
                    className="flex w-full gap-3 px-5 py-3 text-left text-sm hover:bg-muted"
                  >
                    <ItemAvatar item={item} badge />
                    <div className="min-w-0 flex-1">
                      <div className="leading-snug">
                        <Headline item={item} />
                      </div>
                      {item.data.excerpt && (
                        <div className="mt-1 line-clamp-2 rounded-md bg-muted px-2 py-1.5 text-xs text-muted-foreground">
                          {item.data.excerpt}
                        </div>
                      )}
                      <div className="mt-1 text-xs text-muted-foreground">{relativeTime(item.inserted_at)}</div>
                    </div>
                    {!item.read_at && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" />}
                  </button>
                </Dialog.Close>
              ))}
            </div>
          ))
        )}
      </div>
    </>
  );
}
