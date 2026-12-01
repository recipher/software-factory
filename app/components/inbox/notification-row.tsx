import { UserAvatar } from "~/components/user-avatar";
import { cn } from "~/lib/utils";
import { formatInboxTime } from "./inbox-time";
import type { InboxRow } from "./types";

/**
 * One Notification in the Inbox: icon or avatar, wording, excerpt, relative
 * time and an unread dot. Everything type-specific comes from its kind.
 */
export function NotificationRow({
  row,
  onOpen,
}: {
  row: InboxRow;
  onOpen: (row: InboxRow) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onOpen(row)}
      className="flex w-full gap-3 px-5 py-3 text-left text-sm hover:bg-muted"
    >
      <RowIcon row={row} />
      <div className="min-w-0 flex-1">
        <div className="leading-snug">{row.headline}</div>
        {row.excerpt && (
          <div className="mt-1 line-clamp-2 rounded-md bg-muted px-2 py-1.5 text-xs text-muted-foreground">
            {row.excerpt}
          </div>
        )}
        <div className="mt-1 text-xs text-muted-foreground">
          {formatInboxTime(row.inserted_at)}
        </div>
      </div>
      {!row.read_at && (
        <span
          aria-label="Unread"
          className="mt-1.5 size-2 shrink-0 rounded-full bg-primary"
        />
      )}
    </button>
  );
}

/** The actor's avatar with the type icon on its corner, or the icon alone. */
function RowIcon({ row }: { row: InboxRow }) {
  const { icon: Icon, tone, actor } = row;

  if (!actor) {
    return (
      <div
        className={cn(
          "flex size-8 shrink-0 items-center justify-center rounded-full",
          tone
        )}
      >
        <Icon className="size-4" />
      </div>
    );
  }

  return (
    <div className="relative shrink-0">
      <UserAvatar name={actor.name ?? ""} avatarUrl={actor.avatar} />
      <div
        className={cn(
          "absolute -right-1 -bottom-1 flex size-4 items-center justify-center rounded-full ring-2 ring-background",
          tone
        )}
      >
        <Icon className="size-2.5" />
      </div>
    </div>
  );
}
