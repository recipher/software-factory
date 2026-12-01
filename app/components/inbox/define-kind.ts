import type { User } from "@knocklabs/client";
import { notificationData, type Workflow } from "~/lib/notification-data";
import type { InboxItem, InboxRow, NotificationKind } from "./types";

/** A kind with its workflow's `data` type erased, so all fit one registry. */
export interface RegisteredKind {
  workflow: Workflow;
  /** The row for `item`, or its schema issues when its data doesn't fit. */
  row: (item: InboxItem) => { row: InboxRow } | { issues: string };
}

/**
 * Declares how a Notification type looks. Each file in `./kinds/` exports
 * `kind = defineKind({...})`, typed against its workflow's `data`.
 */
export function defineKind<W extends Workflow>(
  kind: NotificationKind<W>
): RegisteredKind {
  return {
    workflow: kind.workflow,
    row(item) {
      const parsed = notificationData[kind.workflow].safeParse(item.data);
      if (!parsed.success) {
        const issues = parsed.error.issues
          .map((issue) => `${issue.path.join(".") || "data"}: ${issue.message}`)
          .join("; ");
        return { issues };
      }

      const data = parsed.data;
      const actor = actorOf(item);
      const row: InboxRow = {
        ...item,
        icon: kind.icon,
        tone: kind.tone,
        actor,
        headline: kind.headline(data, actor),
        url: data.url,
        excerpt:
          "excerpt" in data && typeof data.excerpt === "string"
            ? data.excerpt
            : undefined,
      };
      return { row };
    },
  };
}

/** The first actor, when it's a user. Approved/Declined have none. */
function actorOf(item: InboxItem): User | undefined {
  const actor = item.actors[0];
  if (!actor || "collection" in actor) return undefined;
  return actor;
}
