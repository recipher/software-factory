import { describe, it, expect, beforeEach, vi } from "vitest";
import { createTestDb, seedBaseData } from "~/test/setup";
import { calls } from "~/test/knock";
import * as schema from "~/db/schema";
import { eq } from "drizzle-orm";

let testDb: ReturnType<typeof createTestDb>;

vi.mock("~/db", () => ({
  get db() {
    return testDb;
  },
}));

import { notifySeatClaimed } from "./notifications.server";

let buyer: typeof schema.users.$inferSelect;
let redeemer: typeof schema.users.$inferSelect;
let courseId: number;

beforeEach(() => {
  testDb = createTestDb();
  const base = seedBaseData(testDb);
  buyer = base.instructor;
  redeemer = testDb
    .update(schema.users)
    .set({ avatarUrl: "https://example.com/jo.png" })
    .where(eq(schema.users.id, base.user.id))
    .returning()
    .get();
  courseId = base.course.id;
});

// A team Purchase by the Buyer with `seats` Seats, none claimed yet.
function buySeats(seats: number) {
  const purchase = testDb
    .insert(schema.purchases)
    .values({
      userId: buyer.id,
      courseId,
      amountPaid: 7900 * seats,
      country: "US",
    })
    .returning()
    .get();
  const team = testDb.insert(schema.teams).values({}).returning().get();
  return Array.from({ length: seats }, (_, i) =>
    testDb
      .insert(schema.coupons)
      .values({
        teamId: team.id,
        courseId,
        code: `SEAT-${i + 1}`,
        purchaseId: purchase.id,
      })
      .returning()
      .get()
  );
}

function claim(coupon: typeof schema.coupons.$inferSelect, userId: number) {
  testDb
    .update(schema.coupons)
    .set({ redeemedByUserId: userId, redeemedAt: new Date().toISOString() })
    .where(eq(schema.coupons.id, coupon.id))
    .run();
}

describe("notifySeatClaimed", () => {
  it("tells only the Buyer who claimed a Seat, and how many of the Seats are claimed", async () => {
    const seats = buySeats(5);
    const otherLearner = testDb
      .insert(schema.users)
      .values({
        name: "Other",
        email: "other@example.com",
        role: schema.UserRole.Student,
      })
      .returning()
      .get();
    claim(seats[0], otherLearner.id);
    claim(seats[1], buyer.id);
    claim(seats[2], redeemer.id);

    await notifySeatClaimed(seats[2].id);

    expect(calls).toEqual([
      {
        workflow: "seat-claimed",
        recipients: [
          {
            id: String(buyer.id),
            name: "Test Instructor",
            email: "instructor@example.com",
            avatar: null,
          },
        ],
        actor: {
          id: String(redeemer.id),
          name: "Test User",
          email: "test@example.com",
          avatar: "https://example.com/jo.png",
        },
        data: {
          url: "/team",
          course_title: "Test Course",
          claimed: 3,
          total: 5,
        },
        idempotencyKey: `seat-claimed:coupon:${seats[2].id}`,
      },
    ]);
  });

  it("sends nothing when the Buyer claims a Seat in their own Purchase", async () => {
    const [seat] = buySeats(2);
    claim(seat, buyer.id);

    await notifySeatClaimed(seat.id);

    expect(calls).toEqual([]);
  });
});
