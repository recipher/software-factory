import { UserAvatar } from "~/components/user-avatar";
import { cn } from "~/lib/utils";
import { formatInboxTime } from "./inbox-time";
import { actorOf, text, type InboxItem, type NotificationKind } from "./types";

/**
 * One Notification in the Inbox: icon or avatar, wording, excerpt, relative
 * time and an unread dot. Everything type-specific comes from `kind`.
 */
export function NotificationRow({
  item,
  kind,
  onOpen,
}: {
  item: InboxItem;
  kind: NotificationKind;
  onOpen: (item: InboxItem) => void;
}) {
  const actor = actorOf(item);
  const excerpt = text(item, "excerpt");
  const { Headline } = kind;

  return (
    <button
      type="button"
      onClick={() => onOpen(item)}
      className="flex w-full gap-3 px-5 py-3 text-left text-sm hover:bg-muted"
    >
      <RowIcon kind={kind} actor={actor} />
      <div className="min-w-0 flex-1">
        <div className="leading-snug">
          <Headline item={item} actor={actor} />
        </div>
        {excerpt && (
          <div className="mt-1 line-clamp-2 rounded-md bg-muted px-2 py-1.5 text-xs text-muted-foreground">
            {excerpt}
          </div>
        )}
        <div className="mt-1 text-xs text-muted-foreground">
          {formatInboxTime(item.inserted_at)}
        </div>
      </div>
      {!item.read_at && (
        <span
          aria-label="Unread"
          className="mt-1.5 size-2 shrink-0 rounded-full bg-primary"
        />
      )}
    </button>
  );
}

/** The actor's avatar with the type icon on its corner, or the icon alone. */
function RowIcon({
  kind,
  actor,
}: {
  kind: NotificationKind;
  actor: ReturnType<typeof actorOf>;
}) {
  const Icon = kind.icon;

  if (!actor) {
    return (
      <div
        className={cn(
          "flex size-8 shrink-0 items-center justify-center rounded-full",
          kind.tone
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
          kind.tone
        )}
      >
        <Icon className="size-2.5" />
      </div>
    </div>
  );
}
