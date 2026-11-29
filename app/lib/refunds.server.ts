import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "~/db";
import {
  coupons,
  enrollments,
  lessonProgress,
  lessons,
  modules,
  purchases,
  refunds,
  videoWatchEvents,
  LessonProgressStatus,
  RefundStatus,
} from "~/db/schema";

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
    .select({ id: refunds.id })
    .from(refunds)
    .where(
      and(
        eq(refunds.purchaseId, purchaseId),
        eq(refunds.status, RefundStatus.Requested)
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

  const lessonIds = getLessonIdsForCourse(courseId);

  if (lessonIds.length > 0) {
    const completedCount = getCompletedLessonCount(userId, lessonIds);
    if (completedCount / lessonIds.length >= REFUND_COMPLETION_LIMIT) {
      return notRefundable("completed-too-much");
    }
  }

  if (getSecondsWatched(userId, lessonIds) >= REFUND_WATCH_LIMIT_SECONDS) {
    return notRefundable("watched-too-much");
  }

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
