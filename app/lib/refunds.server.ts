import {
  and,
  eq,
  inArray,
  isNotNull,
  isNull,
  notExists,
  sql,
} from "drizzle-orm";
import { db } from "~/db";
import {
  coupons,
  enrollments,
  lessonProgress,
  lessons,
  modules,
  purchases,
  refundRequests,
  videoWatchEvents,
  LessonProgressStatus,
  RefundRequestStatus,
} from "~/db/schema";
import {
  logNotificationError,
  notifyRefundRequestApproved,
  notifyRefundRequestDeclined,
  notifyRefundRequestRequested,
} from "~/lib/notifications.server";

// The rules that decide whether a Purchase is Refundable. See GLOSSARY.md.
export const REFUND_WINDOW_DAYS = 14;
export const REFUND_WATCH_LIMIT_SECONDS = 2 * 60 * 60;
export const REFUND_COMPLETION_LIMIT = 0.5;

export function getLatestPurchase(userId: number, courseId: number) {
  return db
    .select()
    .from(purchases)
    .where(and(eq(purchases.userId, userId), eq(purchases.courseId, courseId)))
    .orderBy(sql`${purchases.createdAt} desc`)
    .get();
}

/** The Purchase's Refund Request that is still Requested, if there is one. */
export function getRequestedRefundRequest(purchaseId: number) {
  return db
    .select({ id: refundRequests.id })
    .from(refundRequests)
    .where(
      and(
        eq(refundRequests.purchaseId, purchaseId),
        eq(refundRequests.status, RefundRequestStatus.Requested)
      )
    )
    .get();
}

export function hasClaimedSeat(purchaseId: number) {
  const claimedSeat = db
    .select({ id: coupons.id })
    .from(coupons)
    .where(
      and(eq(coupons.purchaseId, purchaseId), isNotNull(coupons.redeemedAt))
    )
    .get();

  return claimedSeat !== undefined;
}

/** A team Purchase is one that bought Seats rather than enrolling its Buyer. */
function isTeamPurchase(purchaseId: number) {
  const seat = db
    .select({ id: coupons.id })
    .from(coupons)
    .where(eq(coupons.purchaseId, purchaseId))
    .get();

  return seat !== undefined;
}

export function getSecondsWatched(userId: number, lessonIds: number[]) {
  if (lessonIds.length === 0) return 0;

  const furthestPerLesson = db
    .select({
      furthest: sql<number>`max(${videoWatchEvents.positionSeconds})`,
    })
    .from(videoWatchEvents)
    .where(
      and(
        eq(videoWatchEvents.userId, userId),
        inArray(videoWatchEvents.lessonId, lessonIds)
      )
    )
    .groupBy(videoWatchEvents.lessonId)
    .all();

  return furthestPerLesson.reduce((total, row) => total + row.furthest, 0);
}

// The Refund Window is counted in whole days, not hours — someone who buys at
// 23:00 should still get the whole of their last day.
export function calendarDay(when: Date): string {
  const month = String(when.getMonth() + 1).padStart(2, "0");
  const day = String(when.getDate()).padStart(2, "0");
  return `${when.getFullYear()}-${month}-${day}`;
}

export function lastDayOfRefundWindow(purchasedAtIso: string): string {
  const deadline = new Date(purchasedAtIso);
  deadline.setDate(deadline.getDate() + REFUND_WINDOW_DAYS);
  return calendarDay(deadline);
}

export function getLessonIdsForCourse(courseId: number): number[] {
  return db
    .select({ id: lessons.id })
    .from(lessons)
    .innerJoin(modules, eq(lessons.moduleId, modules.id))
    .where(eq(modules.courseId, courseId))
    .all()
    .map((row) => row.id);
}

function getCompletedLessonCount(userId: number, lessonIds: number[]) {
  if (lessonIds.length === 0) return 0;

  const result = db
    .select({ count: sql<number>`count(*)` })
    .from(lessonProgress)
    .where(
      and(
        eq(lessonProgress.userId, userId),
        eq(lessonProgress.status, LessonProgressStatus.Completed),
        inArray(lessonProgress.lessonId, lessonIds)
      )
    )
    .get();

  return result?.count ?? 0;
}

/**
 * How far a user has got through a course, measured against the Refundable
 * limits. Counts all their watching and completion of the course, whichever
 * Purchase it happened under (ADR-0003).
 */
export function getRefundProgress(userId: number, courseId: number) {
  const lessonIds = getLessonIdsForCourse(courseId);
  const lessonsCompleted = getCompletedLessonCount(userId, lessonIds);
  const secondsWatched = getSecondsWatched(userId, lessonIds);

  const completedTooMuch =
    lessonIds.length > 0 &&
    lessonsCompleted / lessonIds.length >= REFUND_COMPLETION_LIMIT;
  const watchedTooMuch = secondsWatched >= REFUND_WATCH_LIMIT_SECONDS;

  return {
    lessonsCompleted,
    lessonCount: lessonIds.length,
    secondsWatched,
    completedTooMuch,
    watchedTooMuch,
    overLimit: completedTooMuch || watchedTooMuch,
  };
}

export type NotRefundableReason =
  | "not-enrolled"
  | "not-bought"
  | "already-requested"
  | "outside-window"
  | "completed-too-much"
  | "watched-too-much"
  | "seat-claimed";

export type Refundability =
  | {
      refundable: true;
      purchase: NonNullable<ReturnType<typeof getLatestPurchase>>;
      amount: number;
      lastDayInWindow: string;
    }
  | { refundable: false; reason: NotRefundableReason };

function isEnrolled(userId: number, courseId: number) {
  const enrollment = db
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(
      and(eq(enrollments.userId, userId), eq(enrollments.courseId, courseId))
    )
    .get();

  return enrollment !== undefined;
}

function notRefundable(reason: NotRefundableReason): Refundability {
  return { refundable: false, reason };
}

/**
 * Whether the user's latest Purchase of the course is Refundable — the one
 * place every Refundable rule is checked. When it is, also gives the Refund
 * they can request.
 */
export function checkRefundable(
  userId: number,
  courseId: number
): Refundability {
  const purchase = getLatestPurchase(userId, courseId);

  if (!purchase) return notRefundable("not-bought");
  if (!isTeamPurchase(purchase.id) && !isEnrolled(userId, courseId)) {
    return notRefundable("not-enrolled");
  }
  if (getRequestedRefundRequest(purchase.id)) {
    return notRefundable("already-requested");
  }

  const purchasedDay = calendarDay(new Date(purchase.createdAt));
  const lastDayInWindow = lastDayOfRefundWindow(purchase.createdAt);
  const today = calendarDay(new Date());

  if (today < purchasedDay || today > lastDayInWindow) {
    return notRefundable("outside-window");
  }

  const progress = getRefundProgress(userId, courseId);
  if (progress.completedTooMuch) return notRefundable("completed-too-much");
  if (progress.watchedTooMuch) return notRefundable("watched-too-much");

  if (hasClaimedSeat(purchase.id)) return notRefundable("seat-claimed");

  // A Refund is always the amount paid for the Purchase, never the course's
  // current list price.
  return {
    refundable: true,
    purchase,
    amount: purchase.amountPaid,
    lastDayInWindow,
  };
}

/**
 * A Buyer makes a Refund Request for a Purchase. Check the Purchase is
 * Refundable with `checkRefundable` first.
 */
export function createRefundRequest(purchaseId: number, reason: string) {
  const refundRequest = db
    .insert(refundRequests)
    .values({
      purchaseId,
      status: RefundRequestStatus.Requested,
      reason,
    })
    .returning()
    .get();

  notifyRefundRequestRequested(refundRequest.id).catch(logNotificationError);

  return refundRequest;
}

/** Only a Refund Request that no Admin has decided yet can be decided. */
function whereStillRequested(refundRequestId: number) {
  return and(
    eq(refundRequests.id, refundRequestId),
    eq(refundRequests.status, RefundRequestStatus.Requested)
  );
}

/**
 * An Admin approves a Requested Refund Request: the Buyer gets back the amount
 * paid for the Purchase.
 */
export function approveRefundRequest(refundRequestId: number, adminId: number) {
  const refundRequest = db
    .select({ purchase: purchases })
    .from(refundRequests)
    .innerJoin(purchases, eq(refundRequests.purchaseId, purchases.id))
    .where(whereStillRequested(refundRequestId))
    .get();

  if (!refundRequest) return undefined;

  const { purchase } = refundRequest;
  const teamPurchase = isTeamPurchase(purchase.id);

  const approved = db.transaction((tx) => {
    // Decided first, so a Refund Request that another Admin decided in the
    // meantime is left alone and takes no access away.
    const approved = tx
      .update(refundRequests)
      .set({
        status: RefundRequestStatus.Approved,
        amountRefunded: purchase.amountPaid,
        resolvedAt: new Date().toISOString(),
        resolvedByUserId: adminId,
      })
      .where(whereStillRequested(refundRequestId))
      .returning()
      .get();

    if (!approved) return undefined;

    // A Refund ends the access the Purchase granted: the Buyer's Enrollment
    // for a single Purchase, the unclaimed Seats for a team Purchase.
    if (teamPurchase) {
      tx.delete(coupons)
        .where(
          and(eq(coupons.purchaseId, purchase.id), isNull(coupons.redeemedAt))
        )
        .run();
    } else {
      tx.delete(enrollments)
        .where(
          and(
            eq(enrollments.userId, purchase.userId),
            eq(enrollments.courseId, purchase.courseId)
          )
        )
        .run();
    }

    return approved;
  });

  // After the transaction commits, and not awaited: a failing Knock never
  // undoes or fails the approval.
  if (approved) {
    notifyRefundRequestApproved(approved.id).catch(logNotificationError);
  }

  return approved;
}

/**
 * An Admin declines a Requested Refund Request: no Refund is given, and the
 * Buyer may make another Refund Request while the Purchase is Refundable.
 */
export function declineRefundRequest(refundRequestId: number, adminId: number) {
  const declined = db
    .update(refundRequests)
    .set({
      status: RefundRequestStatus.Declined,
      resolvedAt: new Date().toISOString(),
      resolvedByUserId: adminId,
    })
    .where(whereStillRequested(refundRequestId))
    .returning()
    .get();

  if (declined) {
    notifyRefundRequestDeclined(declined.id).catch(logNotificationError);
  }

  return declined;
}

/**
 * A condition on `purchases` that holds unless the Purchase has been
 * refunded. A Refund is always the whole amount paid, so a refunded Purchase
 * drops out of revenue entirely.
 */
export function notRefunded() {
  return notExists(
    db
      .select({ one: sql`1` })
      .from(refundRequests)
      .where(
        and(
          eq(refundRequests.purchaseId, purchases.id),
          eq(refundRequests.status, RefundRequestStatus.Approved)
        )
      )
  );
}
