import { isWorkflow } from "~/lib/notification-data";
import type { RegisteredKind } from "./define-kind";
import type { InboxItem, InboxRow } from "./types";

// To add a Notification type to the Inbox, add its `data` to
// `~/lib/notification-data` and one file to `./kinds/`, named after its
// workflow key, that exports `kind = defineKind({...})`. It is picked up
// here. Each type owns its icon, tone and wording. The row renders
// `data.excerpt` (muted, clamped to 2 lines) for any type that sends one.
const modules = import.meta.glob<{ kind: RegisteredKind }>("./kinds/*.tsx", {
  eager: true,
});

const kinds = new Map(
  Object.values(modules).map(({ kind }) => [kind.workflow, kind])
);

/**
 * How to show `item`, or undefined for a workflow the Inbox doesn't know yet
 * or data that doesn't fit its workflow (such rows are left out).
 */
export function inboxRow(item: InboxItem): InboxRow | undefined {
  const workflow = item.source.key;
  if (!isWorkflow(workflow)) return undefined;
  return kinds.get(workflow)?.row(item);
}
