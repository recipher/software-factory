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
 * or data that doesn't fit its workflow (such rows are left out, with a
 * warning in development).
 */
export function inboxRow(item: InboxItem): InboxRow | undefined {
  const workflow = item.source.key;
  const kind = isWorkflow(workflow) ? kinds.get(workflow) : undefined;
  if (!kind) {
    warnLeftOut(item, `no kind file for workflow "${workflow}"`);
    return undefined;
  }
  const result = kind.row(item);
  if ("issues" in result) {
    warnLeftOut(
      item,
      `its data doesn't fit workflow "${workflow}" (${result.issues})`
    );
    return undefined;
  }
  return result.row;
}

/** Notifications already warned about, so each re-render doesn't repeat it. */
const warnedLeftOut = new Set<string>();

/**
 * In development, says why `item` is left out of the Inbox, since the badge
 * still counts it. Silent in production.
 */
function warnLeftOut(item: InboxItem, reason: string) {
  if (!import.meta.env.DEV || warnedLeftOut.has(item.id)) return;
  warnedLeftOut.add(item.id);
  console.warn(`[inbox] Left out Notification ${item.id}: ${reason}.`);
}
