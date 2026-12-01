import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { useKnockFeed } from "@knocklabs/react";
import { Bell, BellOff, Check } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "~/components/ui/sheet";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { inboxGroups, type InboxTab } from "./inbox-groups";
import { notificationKind } from "./notification-kinds";
import { NotificationRow } from "./notification-row";
import type { InboxItem } from "./types";

/**
 * The bell in the sidebar's user row, with the unread count, and the Inbox
 * sheet it opens. Must sit inside `InboxProvider`.
 */
export function InboxBell() {
  const { useFeedStore } = useKnockFeed();
  const unread = useFeedStore((state) => state.metadata.unread_count);
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          type="button"
          title="Inbox"
          aria-label={unread > 0 ? `Inbox, ${unread} unread` : "Inbox"}
          className="relative rounded-md p-1 text-sidebar-foreground/50 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        >
          <Bell className="size-4" />
          {unread > 0 && (
            <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </button>
      </SheetTrigger>
      <SheetContent className="w-[26rem] gap-0 sm:max-w-[26rem]">
        <SheetHeader className="px-5 pt-5 pb-3">
          <SheetTitle className="text-lg">Inbox</SheetTitle>
          <SheetDescription className="sr-only">
            Your Notifications
          </SheetDescription>
        </SheetHeader>
        <InboxList onNavigate={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}

function InboxList({ onNavigate }: { onNavigate: () => void }) {
  const { feedClient, useFeedStore } = useKnockFeed();
  const items = useFeedStore((state) => state.items) as InboxItem[];
  const unread = useFeedStore((state) => state.metadata.unread_count);
  const [tab, setTab] = useState<InboxTab>("unread");
  const navigate = useNavigate();

  // Rows of workflows the Inbox doesn't know yet are left out.
  const rows = items.flatMap((item) => {
    const kind = notificationKind(item.source.key);
    return kind ? [{ ...item, kind }] : [];
  });
  const groups = inboxGroups(rows, tab);

  function open(item: InboxItem) {
    if (!item.read_at) void feedClient.markAsRead(item);
    onNavigate();
    const url = item.data?.url;
    // Only ever follow a link inside Cadence.
    if (typeof url === "string" && url.startsWith("/")) navigate(url);
  }

  return (
    <Tabs
      value={tab}
      onValueChange={(value) => setTab(value as InboxTab)}
      className="min-h-0 flex-1 gap-0"
    >
      <div className="flex items-center justify-between border-b px-5">
        <TabsList className="h-auto gap-4 rounded-none bg-transparent p-0">
          <InboxTabTrigger value="unread">
            Unread
            {unread > 0 && (
              <span className="text-xs font-normal text-muted-foreground">
                {unread}
              </span>
            )}
          </InboxTabTrigger>
          <InboxTabTrigger value="all">All</InboxTabTrigger>
        </TabsList>
        {/* There is deliberately no way to mark a Notification unread. */}
        {unread > 0 && (
          <button
            type="button"
            onClick={() => void feedClient.markAllAsRead()}
            className="pb-2 text-xs text-muted-foreground hover:text-foreground"
          >
            Mark all as read
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto">
        {groups.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-8 text-center text-sm text-muted-foreground">
            {tab === "unread" ? (
              <Check className="size-8 opacity-40" />
            ) : (
              <BellOff className="size-8 opacity-40" />
            )}
            {tab === "unread"
              ? "You've read everything."
              : "No Notifications yet."}
          </div>
        ) : (
          groups.map((group) => (
            <section key={group.label} aria-label={group.label}>
              <h3 className="sticky top-0 z-10 bg-background/95 px-5 pt-4 pb-1 text-xs font-medium text-muted-foreground backdrop-blur">
                {group.label}
              </h3>
              {group.items.map(({ kind, ...item }) => (
                <NotificationRow
                  key={item.id}
                  item={item}
                  kind={kind}
                  onOpen={open}
                />
              ))}
            </section>
          ))
        )}
      </div>
    </Tabs>
  );
}

/** An underlined tab, as in the prototype's variant C. */
function InboxTabTrigger({
  value,
  children,
}: {
  value: InboxTab;
  children: ReactNode;
}) {
  return (
    <TabsTrigger
      value={value}
      className="-mb-px flex-none rounded-none border-0 border-b-2 border-transparent px-0 pt-0 pb-2 font-normal text-muted-foreground data-[state=active]:border-foreground data-[state=active]:bg-transparent data-[state=active]:font-medium data-[state=active]:text-foreground data-[state=active]:shadow-none"
    >
      {children}
    </TabsTrigger>
  );
}
