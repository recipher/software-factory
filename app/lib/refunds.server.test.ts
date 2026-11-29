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

import { getRefundOffer } from "./refunds.server";

describe("getRefundOffer", () => {
  let buyerId: number;
  let courseId: number;

  beforeEach(() => {
    testDb = createTestDb();
    const base = seedBaseData(testDb);
    buyerId = base.user.id;
    courseId = base.course.id;
  });

  function buy(amountPaid: number, country: string | null = "US") {
    return testDb
      .insert(schema.purchases)
      .values({ userId: buyerId, courseId, amountPaid, country })
      .returning()
      .get();
  }

  it("offers the amount the Buyer paid, not the course's list price", () => {
    buy(7900);
    testDb
      .update(schema.courses)
      .set({ price: 9900 })
      .where(eq(schema.courses.id, courseId))
      .run();

    const offer = getRefundOffer(buyerId, courseId);

    expect(offer?.amount).toBe(7900);
  });

  it("offers the discounted amount paid on a Purchase made at a purchasing-power price", () => {
    buy(3950, "IN");

    const offer = getRefundOffer(buyerId, courseId);

    expect(offer?.amount).toBe(3950);
  });

  it("offers the whole team Purchase, not the price of one Seat", () => {
    const purchase = buy(23700);
    const team = testDb.insert(schema.teams).values({}).returning().get();
    for (const code of ["SEAT-1", "SEAT-2", "SEAT-3"]) {
      testDb
        .insert(schema.coupons)
        .values({ teamId: team.id, courseId, code, purchaseId: purchase.id })
        .run();
    }

    const offer = getRefundOffer(buyerId, courseId);

    expect(offer?.amount).toBe(23700);
  });
});
