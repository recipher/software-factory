import type { ComponentType, ReactNode } from "react";
import type { FeedItem, User } from "@knocklabs/client";
import type { NotificationData, Workflow } from "~/lib/notification-data";

/** One Notification in the Inbox, as Knock's feed returns it. */
export type InboxItem = FeedItem;

/** The type icon and its colours. */
interface KindLook {
  /** The type icon: on the actor's avatar corner, or in its place. */
  icon: ComponentType<{ className?: string }>;
  /** Tailwind colour classes for the icon's circle, light and dark. */
  tone: string;
}

/**
 * How one Notification type looks in the Inbox. Each lives in its own file
 * under `./kinds/`, named after its workflow key.
 */
export interface NotificationKind<W extends Workflow> extends KindLook {
  workflow: W;
  /** The catalogue wording, built from `actor` and the workflow's `data`. */
  headline: (data: NotificationData[W], actor: User | undefined) => ReactNode;
}

/** A Notification the Inbox knows how to show, ready to render. */
export interface InboxRow extends InboxItem, KindLook {
  actor: User | undefined;
  headline: ReactNode;
  /** Where opening it goes, inside Cadence. */
  url: string;
  excerpt: string | undefined;
}
