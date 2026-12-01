import { useState } from "react";
import { useNavigate } from "react-router";
import { useKnockFeed } from "@knocklabs/react";
import { Bell, BellOff } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "~/components/ui/sheet";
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
        <SheetHeader className="border-b px-5 pt-5 pb-3">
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
  const navigate = useNavigate();

  const rows = items
    .flatMap((item) => {
      const kind = notificationKind(item.source.key);
      return kind ? [{ item, kind }] : [];
    })
    .sort((a, b) => b.item.inserted_at.localeCompare(a.item.inserted_at));

  function open(item: InboxItem) {
    if (!item.read_at) void feedClient.markAsRead(item);
    onNavigate();
    const url = item.data?.url;
    // Only ever follow a link inside Cadence.
    if (typeof url === "string" && url.startsWith("/")) navigate(url);
  }

  if (rows.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 px-8 text-center text-sm text-muted-foreground">
        <BellOff className="size-8 opacity-40" />
        No Notifications yet.
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto">
      {rows.map(({ item, kind }) => (
        <NotificationRow key={item.id} item={item} kind={kind} onOpen={open} />
      ))}
    </div>
  );
}
