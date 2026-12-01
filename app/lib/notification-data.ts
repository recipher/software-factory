import { z } from "zod";

// The `data` each Notification type carries, keyed by its Knock workflow.
// The notifiers in `~/lib/notifications.server` send it and the Inbox reads
// it, so this module must stay free of server-only imports. Every type links
// somewhere inside Cadence with `url`.

const schemas = {
  "refund-request-approved": z.object({
    url: z.string(),
    course_title: z.string(),
    /** The refunded amount, formatted as a price. */
    amount: z.string(),
  }),
  "refund-request-declined": z.object({
    url: z.string(),
    course_title: z.string(),
  }),
  "refund-request-requested": z.object({
    url: z.string(),
    course_title: z.string(),
    /** The start of the Buyer's reason. */
    excerpt: z.string(),
  }),
  "new-rating": z.object({
    url: z.string(),
    course_title: z.string(),
    stars: z.number(),
  }),
  "seat-claimed": z.object({
    url: z.string(),
    course_title: z.string(),
    /** Seats of the Purchase claimed so far, including this one. */
    claimed: z.number(),
    total: z.number(),
  }),
  "new-question": z.object({
    url: z.string(),
    lesson_title: z.string(),
    /** The start of the Question. */
    excerpt: z.string(),
  }),
  "new-reply": z.object({
    url: z.string(),
    lesson_title: z.string(),
    /** The start of the Reply. */
    excerpt: z.string(),
  }),
};

/** A Knock workflow key: one per Notification type. */
export type Workflow = keyof typeof schemas;

/** Each workflow's `data`, by workflow key. */
export type NotificationData = {
  [W in Workflow]: z.infer<(typeof schemas)[W]>;
};

/**
 * Parsers for each workflow's `data`, for reading what Knock sends back.
 * Typed as a map so a generic workflow key indexes to its own schema.
 */
export const notificationData: {
  [W in Workflow]: z.ZodType<NotificationData[W], z.ZodTypeDef, unknown>;
} = schemas;

export function isWorkflow(key: string): key is Workflow {
  return Object.hasOwn(schemas, key);
}
