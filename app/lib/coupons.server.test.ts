import { describe, it, expect, beforeEach, vi } from "vitest";
import { createTestDb, seedBaseData } from "~/test/setup";
import { calls, flushNotifications } from "~/test/knock";
import * as schema from "~/db/schema";

let testDb: ReturnType<typeof createTestDb>;

vi.mock("~/db", () => ({
  get db() {
    return testDb;
  },
}));

import { redeemCoupon } from "./coupons.server";

let buyerId: number;
let learnerId: number;
let courseId: number;

beforeEach(() => {
  testDb = createTestDb();
  const base = seedBaseData(testDb);
  buyerId = base.instructor.id;
  learnerId = base.user.id;
  courseId = base.course.id;
});

// A team Purchase made from the given country, with one unclaimed Seat.
function buySeat(country: string | null = "US") {
  const purchase = testDb
    .insert(schema.purchases)
    .values({ userId: buyerId, courseId, amountPaid: 7900, country })
    .returning()
    .get();
  const team = testDb.insert(schema.teams).values({}).returning().get();
  return testDb
    .insert(schema.coupons)
    .values({
      teamId: team.id,
      courseId,
      code: "SEAT-1",
      purchaseId: purchase.id,
    })
    .returning()
    .get();
}

describe("redeemCoupon", () => {
  it("claims the Seat and enrolls the Learner in the course", () => {
    const coupon = buySeat();

    const result = redeemCoupon(coupon.code, learnerId, "US");

    expect(result).toMatchObject({
      ok: true,
      enrollment: { userId: learnerId, courseId },
      coupon: { id: coupon.id, redeemedByUserId: learnerId },
    });
  });

  it("refuses an unknown code", () => {
    expect(redeemCoupon("NOPE", learnerId, "US")).toEqual({
      ok: false,
      error: "Coupon not found",
    });
  });

  it("refuses a Seat that has already been claimed", () => {
    const coupon = buySeat();
    redeemCoupon(coupon.code, learnerId, "US");

    expect(redeemCoupon(coupon.code, buyerId, "US")).toEqual({
      ok: false,
      error: "Coupon has already been redeemed",
    });
  });

  it("refuses a Learner who is already enrolled, leaving the Seat unclaimed", () => {
    const coupon = buySeat();
    testDb
      .insert(schema.enrollments)
      .values({ userId: learnerId, courseId })
      .run();

    expect(redeemCoupon(coupon.code, learnerId, "US")).toEqual({
      ok: false,
      error: "You are already enrolled in this course",
    });
    expect(redeemCoupon(coupon.code, buyerId, "US").ok).toBe(true);
  });

  it("refuses a redemption from a different country to the Purchase", () => {
    const coupon = buySeat("US");

    expect(redeemCoupon(coupon.code, learnerId, "IN")).toEqual({
      ok: false,
      error:
        "This coupon can only be redeemed from the same country as the purchaser",
    });
  });

  it("tells the Buyer that a Seat was claimed", async () => {
    const coupon = buySeat();

    redeemCoupon(coupon.code, learnerId, "US");
    await flushNotifications();

    expect(calls).toMatchObject([
      {
        workflow: "seat-claimed",
        idempotencyKey: `seat-claimed:coupon:${coupon.id}`,
      },
    ]);
  });
});
