import { and, eq } from "drizzle-orm";
import { db } from "~/db";
import { coupons, enrollments, purchases } from "~/db/schema";
import {
  logNotificationError,
  notifySeatClaimed,
} from "~/lib/notifications.server";

export function getCouponByCode(code: string) {
  return db.select().from(coupons).where(eq(coupons.code, code)).get();
}

export type RedeemResult =
  | {
      ok: true;
      coupon: typeof coupons.$inferSelect;
      enrollment: typeof enrollments.$inferSelect;
    }
  | { ok: false; error: string };

/** A Learner claims a Seat in a team Purchase with its coupon code. */
export function redeemCoupon(
  code: string,
  userId: number,
  userCountry: string
): RedeemResult {
  const coupon = getCouponByCode(code);
  if (!coupon) {
    return { ok: false, error: "Coupon not found" };
  }

  if (coupon.redeemedByUserId !== null) {
    return { ok: false, error: "Coupon has already been redeemed" };
  }

  const existingEnrollment = db
    .select()
    .from(enrollments)
    .where(
      and(
        eq(enrollments.userId, userId),
        eq(enrollments.courseId, coupon.courseId)
      )
    )
    .get();

  if (existingEnrollment) {
    return { ok: false, error: "You are already enrolled in this course" };
  }

  const purchase = db
    .select()
    .from(purchases)
    .where(eq(purchases.id, coupon.purchaseId))
    .get();

  if (purchase?.country && purchase.country !== userCountry) {
    return {
      ok: false,
      error:
        "This coupon can only be redeemed from the same country as the purchaser",
    };
  }

  const redeemed = db
    .update(coupons)
    .set({
      redeemedByUserId: userId,
      redeemedAt: new Date().toISOString(),
    })
    .where(eq(coupons.id, coupon.id))
    .returning()
    .get();

  const enrollment = db
    .insert(enrollments)
    .values({ userId, courseId: coupon.courseId })
    .returning()
    .get();

  notifySeatClaimed(redeemed.id).catch(logNotificationError);

  return { ok: true, coupon: redeemed, enrollment };
}
