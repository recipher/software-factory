import { and, count, eq, isNotNull, ne } from "drizzle-orm";
import { db } from "~/db";
import {
  comments,
  coupons,
  courseRatings,
  courses,
  lessons,
  modules,
  purchases,
  refundRequests,
  users,
  UserRole,
} from "~/db/schema";
import { getUserCourseAccess } from "~/lib/access.server";
import { knock } from "~/lib/knock.server";
import { formatPrice } from "~/lib/utils";

// One notifier per Notification type, each triggering its Knock workflow.
// Cadence decides who gets a Notification; Knock only delivers it. Callers
// fire notifiers after their write commits, without awaiting them, and log
// any error, so a slow or failing Knock never fails the user's action.

type Workflow =
  | "refund-request-approved"
  | "refund-request-declined"
  | "refund-request-requested"
  | "new-rating"
  | "seat-claimed"
  | "new-question"
  | "new-reply";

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

/**
 * Tells every Admin, except the Buyer, that the Buyer made a Refund Request,
 * with an excerpt of their reason.
 */
export async function notifyRefundRequestRequested(refundRequestId: number) {
  const loaded = loadRefundRequest(refundRequestId);
  if (!loaded) return;

  const admins = db
    .select()
    .from(users)
    .where(and(eq(users.role, UserRole.Admin), ne(users.id, loaded.buyer.id)))
    .orderBy(users.id)
    .all();
  if (admins.length === 0) return;

  await trigger("refund-request-requested", {
    recipients: admins.map(asRecipient),
    actor: asRecipient(loaded.buyer),
    data: {
      url: "/admin/refunds",
      course_title: loaded.course.title,
      excerpt: refundReasonExcerpt(loaded.refundRequest.reason),
    },
    idempotencyKey: `refund-request-requested:refund-request:${refundRequestId}`,
  });
}

const REFUND_REASON_EXCERPT_LENGTH = 140;

/** The reason on one line, cut at a word boundary to about 140 characters. */
function refundReasonExcerpt(reason: string) {
  const oneLine = reason.replace(/\s+/g, " ").trim();
  if (oneLine.length <= REFUND_REASON_EXCERPT_LENGTH) return oneLine;

  let cut = oneLine.slice(0, REFUND_REASON_EXCERPT_LENGTH);
  const endsMidWord = oneLine[REFUND_REASON_EXCERPT_LENGTH] !== " ";
  const lastSpace = cut.lastIndexOf(" ");
  if (endsMidWord && lastSpace > 0) cut = cut.slice(0, lastSpace);
  return `${cut.trimEnd()}…`;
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

/**
 * Tells the Buyer of a team Purchase that someone claimed one of its Seats,
 * and how many are now claimed. Nobody is told when the Buyer claims a Seat
 * in their own Purchase.
 */
export async function notifySeatClaimed(couponId: number) {
  const seat = db
    .select({ coupon: coupons, purchase: purchases, course: courses })
    .from(coupons)
    .innerJoin(purchases, eq(coupons.purchaseId, purchases.id))
    .innerJoin(courses, eq(coupons.courseId, courses.id))
    .where(eq(coupons.id, couponId))
    .get();
  const redeemerId = seat?.coupon.redeemedByUserId;
  if (!seat || redeemerId == null || redeemerId === seat.purchase.userId) {
    return;
  }

  const buyer = loadUser(seat.purchase.userId);
  const redeemer = loadUser(redeemerId);
  if (!buyer || !redeemer) return;

  const seatsOfPurchase = eq(coupons.purchaseId, seat.purchase.id);
  const total = db
    .select({ n: count() })
    .from(coupons)
    .where(seatsOfPurchase)
    .get();
  const claimed = db
    .select({ n: count() })
    .from(coupons)
    .where(and(seatsOfPurchase, isNotNull(coupons.redeemedByUserId)))
    .get();

  await trigger("seat-claimed", {
    recipients: [asRecipient(buyer)],
    actor: asRecipient(redeemer),
    data: {
      url: "/team",
      course_title: seat.course.title,
      claimed: claimed?.n ?? 0,
      total: total?.n ?? 0,
    },
    idempotencyKey: `seat-claimed:coupon:${couponId}`,
  });
}

// ─── Comments: New Question and New Reply ───

const EXCERPT_LENGTH = 140;

/** A Comment on one line, cut at a word to fit in ~140 characters. */
function commentExcerpt(body: string) {
  const oneLine = body.replace(/\s+/g, " ").trim();
  if (oneLine.length <= EXCERPT_LENGTH) return oneLine;

  const cut = oneLine.slice(0, EXCERPT_LENGTH);
  const lastSpace = cut.lastIndexOf(" ");
  const words = lastSpace > 0 ? cut.slice(0, lastSpace) : cut;
  return `${words.slice(0, EXCERPT_LENGTH - 1)}…`;
}

/** A Comment with its author, lesson and course. */
function loadComment(commentId: number) {
  return db
    .select({
      comment: comments,
      author: users,
      lesson: lessons,
      course: courses,
    })
    .from(comments)
    .innerJoin(users, eq(comments.userId, users.id))
    .innerJoin(lessons, eq(comments.lessonId, lessons.id))
    .innerJoin(modules, eq(lessons.moduleId, modules.id))
    .innerJoin(courses, eq(modules.courseId, courses.id))
    .where(eq(comments.id, commentId))
    .get();
}

/** The lesson page, scrolled to the Comment `anchorId`. */
function commentUrl(courseSlug: string, lessonId: number, anchorId: number) {
  return `/courses/${courseSlug}/lessons/${lessonId}#comment-${anchorId}`;
}

/**
 * Tells the course's Instructor about a Question: a top-level Comment from
 * someone who isn't staff. Admins are not told.
 */
export async function notifyNewQuestion(commentId: number) {
  const loaded = loadComment(commentId);
  if (!loaded || loaded.comment.parentId !== null) return;
  const { comment, author, lesson, course } = loaded;
  if (getUserCourseAccess(author.id, course.id).isStaff) return;

  const instructor = loadUser(course.instructorId);
  if (!instructor) return;

  await trigger("new-question", {
    recipients: [asRecipient(instructor)],
    actor: asRecipient(author),
    data: {
      url: commentUrl(course.slug, lesson.id, comment.id),
      lesson_title: lesson.title,
      excerpt: commentExcerpt(comment.body),
    },
    idempotencyKey: `new-question:comment:${comment.id}`,
  });
}

/**
 * Tells a top-level Comment's author about a Reply to it, worded the same
 * whoever replied. Nobody else in the thread is told. Skipped when the
 * top-level Comment has been deleted, when its author can no longer open the
 * lesson, or when they are the one replying.
 */
export async function notifyNewReply(commentId: number) {
  const loaded = loadComment(commentId);
  if (!loaded || loaded.comment.parentId === null) return;
  const { comment: reply, author: replier, lesson, course } = loaded;

  const parent = loadComment(loaded.comment.parentId);
  if (!parent || parent.comment.deletedAt !== null) return;
  const { comment: topLevel, author } = parent;

  if (author.id === replier.id) return;
  if (!getUserCourseAccess(author.id, course.id).canViewContent) return;

  await trigger("new-reply", {
    recipients: [asRecipient(author)],
    actor: asRecipient(replier),
    data: {
      url: commentUrl(course.slug, lesson.id, topLevel.id),
      lesson_title: lesson.title,
      excerpt: commentExcerpt(reply.body),
    },
    idempotencyKey: `new-reply:comment:${reply.id}`,
  });
}
