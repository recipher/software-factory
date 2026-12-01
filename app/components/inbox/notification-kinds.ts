import type { NotificationKind } from "./types";

// To add a Notification type to the Inbox, add one file to `./kinds/`, named
// after its workflow key, that exports `kind: NotificationKind`. It is picked
// up here; nothing else needs editing. Each type owns its icon, tone and
// wording, so types can be added in parallel without touching shared code.
// The row renders `data.excerpt` (muted, clamped to 2 lines) for any type.
const modules = import.meta.glob<{ kind: NotificationKind }>("./kinds/*.tsx", {
  eager: true,
});

const kinds = new Map(
  Object.values(modules).map(({ kind }) => [kind.workflow, kind])
);

/**
 * How to show a Notification from `workflow`, or undefined for a workflow the
 * Inbox doesn't know yet (its rows are left out).
 */
export function notificationKind(workflow: string) {
  return kinds.get(workflow);
}
