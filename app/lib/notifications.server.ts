import { eq } from "drizzle-orm";
import { db } from "~/db";
import {
  courseRatings,
  courses,
  purchases,
  refundRequests,
  users,
} from "~/db/schema";
import { knock } from "~/lib/knock.server";
import { formatPrice } from "~/lib/utils";

// One notifier per Notification type, each triggering its Knock workflow.
// Cadence decides who gets a Notification; Knock only delivers it. Callers
// fire notifiers after their write commits, without awaiting them, and log
// any error, so a slow or failing Knock never fails the user's action.

type Workflow =
  "refund-request-approved" | "refund-request-declined" | "new-rating";

// A type alias rather than an interface, so it fits Knock's open-ended
// inline-identify shape.
type Recipient = {
  id: string;
  name: string;
  email: string;
  avatar: string | null;
};

interface Trigger {
  recipients: Recipient[];
  actor?: Recipient;
  data: Record<string, string | number>;
  /** `<workflow>:<record>:<id>`, so a retried trigger never notifies twice. */
  idempotencyKey: string;
}

let warnedNoClient = false;

async function trigger(workflow: Workflow, trigger: Trigger) {
  if (!knock) {
    if (!warnedNoClient) {
      warnedNoClient = true;
      console.warn(
        "[notifications] KNOCK_API_KEY is not set, so no Notifications are sent."
      );
    }
    return;
  }

  const { idempotencyKey, ...body } = trigger;
  await knock.workflows.trigger(workflow, body, { idempotencyKey });
}

/** Logs a notifier's failure. The action that fired it has already succeeded. */
export function logNotificationError(error: unknown) {
  console.error("[notifications] Failed to trigger a Notification:", error);
}

function asRecipient(user: typeof users.$inferSelect): Recipient {
  return {
    id: String(user.id),
    name: user.name,
    email: user.email,
    avatar: user.avatarUrl,
  };
}

function loadRefundRequest(refundRequestId: number) {
  return db
    .select({
      refundRequest: refundRequests,
      buyer: users,
      course: courses,
    })
    .from(refundRequests)
    .innerJoin(purchases, eq(refundRequests.purchaseId, purchases.id))
    .innerJoin(users, eq(purchases.userId, users.id))
    .innerJoin(courses, eq(purchases.courseId, courses.id))
    .where(eq(refundRequests.id, refundRequestId))
    .get();
}

/** Tells the Buyer their Refund Request was Approved. No Admin is named. */
export async function notifyRefundRequestApproved(refundRequestId: number) {
  const loaded = loadRefundRequest(refundRequestId);
  if (!loaded) return;

  await trigger("refund-request-approved", {
    recipients: [asRecipient(loaded.buyer)],
    data: {
      url: `/courses/${loaded.course.slug}`,
      course_title: loaded.course.title,
      amount: formatPrice(loaded.refundRequest.amountRefunded),
    },
    idempotencyKey: `refund-request-approved:refund-request:${refundRequestId}`,
  });
}

/** Tells the Buyer their Refund Request was Declined. No Admin is named. */
export async function notifyRefundRequestDeclined(refundRequestId: number) {
  const loaded = loadRefundRequest(refundRequestId);
  if (!loaded) return;

  await trigger("refund-request-declined", {
    recipients: [asRecipient(loaded.buyer)],
    data: {
      url: `/courses/${loaded.course.slug}`,
      course_title: loaded.course.title,
    },
    idempotencyKey: `refund-request-declined:refund-request:${refundRequestId}`,
  });
}

function loadUser(userId: number) {
  return db.select().from(users).where(eq(users.id, userId)).get();
}

/**
 * Tells a course's Instructor that a Learner rated it for the first time.
 * Callers fire it only when a rating is inserted, never when one changes.
 */
export async function notifyNewRating(courseRatingId: number) {
  const loaded = db
    .select({ courseRating: courseRatings, learner: users, course: courses })
    .from(courseRatings)
    .innerJoin(users, eq(courseRatings.userId, users.id))
    .innerJoin(courses, eq(courseRatings.courseId, courses.id))
    .where(eq(courseRatings.id, courseRatingId))
    .get();
  if (!loaded) return;

  const { courseRating, learner, course } = loaded;
  if (course.instructorId === learner.id) return;

  const instructor = loadUser(course.instructorId);
  if (!instructor) return;

  await trigger("new-rating", {
    recipients: [asRecipient(instructor)],
    actor: asRecipient(learner),
    data: {
      url: `/instructor/${course.id}`,
      course_title: course.title,
      stars: courseRating.rating,
    },
    idempotencyKey: `new-rating:course-rating:${courseRating.id}`,
  });
}
