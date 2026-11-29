import { describe, it, expect, beforeEach, vi } from "vitest";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import { eq } from "drizzle-orm";

let testDb: ReturnType<typeof createTestDb>;

vi.mock("~/db", () => ({
  get db() {
    return testDb;
  },
}));

import { checkRefundable } from "./refunds.server";

describe("checkRefundable", () => {
  let buyerId: number;
  let courseId: number;

  beforeEach(() => {
    testDb = createTestDb();
    const base = seedBaseData(testDb);
    buyerId = base.user.id;
    courseId = base.course.id;
  });

  function enroll() {
    testDb.insert(schema.enrollments).values({ userId: buyerId, courseId }).run();
  }

  function buy(amountPaid: number, country: string | null = "US") {
    enroll();
    return testDb
      .insert(schema.purchases)
      .values({ userId: buyerId, courseId, amountPaid, country })
      .returning()
      .get();
  }

  // A team Purchase does not enroll its Buyer: each Seat is claimed with a
  // coupon code instead.
  function buyForTeam(amountPaid: number, seats: number) {
    const purchase = testDb
      .insert(schema.purchases)
      .values({ userId: buyerId, courseId, amountPaid, country: "US" })
      .returning()
      .get();
    const team = testDb.insert(schema.teams).values({}).returning().get();
    for (let seat = 1; seat <= seats; seat++) {
      testDb
        .insert(schema.coupons)
        .values({
          teamId: team.id,
          courseId,
          code: `SEAT-${seat}`,
          purchaseId: purchase.id,
        })
        .run();
    }
    return purchase;
  }

  function amountOffered() {
    const result = checkRefundable(buyerId, courseId);
    return result.refundable ? result.amount : undefined;
  }

  it("offers the amount the Buyer paid, not the course's list price", () => {
    buy(7900);
    testDb
      .update(schema.courses)
      .set({ price: 9900 })
      .where(eq(schema.courses.id, courseId))
      .run();

    expect(amountOffered()).toBe(7900);
  });

  it("offers the discounted amount paid on a Purchase made at a purchasing-power price", () => {
    buy(3950, "IN");

    expect(amountOffered()).toBe(3950);
  });

  it("offers the whole team Purchase, not the price of one Seat", () => {
    buyForTeam(23700, 3);

    expect(amountOffered()).toBe(23700);
  });

  it("is not Refundable when the Buyer is no longer enrolled", () => {
    buy(7900);
    testDb.delete(schema.enrollments).run();

    expect(checkRefundable(buyerId, courseId)).toEqual({
      refundable: false,
      reason: "not-enrolled",
    });
  });

  it("is not Refundable once half the course's lessons are completed", () => {
    buy(7900);
    const module = testDb
      .insert(schema.modules)
      .values({ courseId, title: "Basics", position: 1 })
      .returning()
      .get();
    const lessonIds = [1, 2, 3, 4].map(
      (position) =>
        testDb
          .insert(schema.lessons)
          .values({ moduleId: module.id, title: `Lesson ${position}`, position })
          .returning()
          .get().id
    );
    for (const lessonId of lessonIds.slice(0, 2)) {
      testDb
        .insert(schema.lessonProgress)
        .values({
          userId: buyerId,
          lessonId,
          status: schema.LessonProgressStatus.Completed,
        })
        .run();
    }

    expect(checkRefundable(buyerId, courseId)).toEqual({
      refundable: false,
      reason: "completed-too-much",
    });
  });

  it("is Refundable for a team Purchase although its Buyer is not enrolled", () => {
    buyForTeam(23700, 3);

    expect(checkRefundable(buyerId, courseId).refundable).toBe(true);
  });

  it("is not Refundable when the Purchase is dated after today", () => {
    const purchase = buy(7900);
    const nextWeek = new Date();
    nextWeek.setDate(nextWeek.getDate() + 7);
    testDb
      .update(schema.purchases)
      .set({ createdAt: nextWeek.toISOString() })
      .where(eq(schema.purchases.id, purchase.id))
      .run();

    expect(checkRefundable(buyerId, courseId)).toEqual({
      refundable: false,
      reason: "outside-window",
    });
  });
});
