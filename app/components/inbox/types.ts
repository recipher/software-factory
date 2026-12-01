import type { ComponentType } from "react";
import type { FeedItem, User } from "@knocklabs/client";

/**
 * A Notification's `data`, as the notifiers in `~/lib/notifications.server`
 * send it. Every field but `url` depends on the workflow.
 */
export type InboxData = Record<string, unknown> & { url?: unknown };

/** One Notification in the Inbox, as Knock's feed returns it. */
export type InboxItem = FeedItem<InboxData>;

/**
 * How one Notification type looks in the Inbox. Each lives in its own file
 * under `./kinds/`, named after its workflow key.
 */
export interface NotificationKind {
  /** The Knock workflow key, e.g. "refund-request-approved". */
  workflow: string;
  /** The type icon: on the actor's avatar corner, or in its place. */
  icon: ComponentType<{ className?: string }>;
  /** Tailwind colour classes for the icon's circle, light and dark. */
  tone: string;
  /** The catalogue wording, built from `actor` and `item.data`. */
  Headline: ComponentType<{ item: InboxItem; actor: User | undefined }>;
}

/** The first actor, when it's a user. Approved/Declined have none. */
export function actorOf(item: InboxItem): User | undefined {
  const actor = item.actors[0];
  if (!actor || "collection" in actor) return undefined;
  return actor;
}

/** A `data` field as text, or "" when Knock didn't send it. */
export function text(item: InboxItem, field: string): string {
  const value = item.data?.[field];
  return typeof value === "string" || typeof value === "number"
    ? String(value)
    : "";
}
