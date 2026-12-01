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

import {
  notifyRefundRequestApproved,
  notifyRefundRequestDeclined,
} from "./notifications.server";

let buyer: typeof schema.users.$inferSelect;
let courseId: number;

beforeEach(() => {
  testDb = createTestDb();
  const base = seedBaseData(testDb);
  buyer = testDb
    .update(schema.users)
    .set({ avatarUrl: "https://example.com/buyer.png" })
    .where(eq(schema.users.id, base.user.id))
    .returning()
    .get();
  courseId = base.course.id;
});

function decidedRefundRequest(
  status: schema.RefundRequestStatus,
  amountRefunded: number | null
) {
  const purchase = testDb
    .insert(schema.purchases)
    .values({ userId: buyer.id, courseId, amountPaid: 7900, country: "US" })
    .returning()
    .get();
  return testDb
    .insert(schema.refundRequests)
    .values({
      purchaseId: purchase.id,
      reason: "It was not what I expected.",
      status,
      amountRefunded,
    })
    .returning()
    .get();
}

describe("notifyRefundRequestApproved", () => {
  it("tells the Buyer, with no actor, which course was refunded and how much", async () => {
    const refundRequest = decidedRefundRequest(
      schema.RefundRequestStatus.Approved,
      7900
    );

    await notifyRefundRequestApproved(refundRequest.id);

    expect(calls).toEqual([
      {
        workflow: "refund-request-approved",
        recipients: [
          {
            id: String(buyer.id),
            name: "Test User",
            email: "test@example.com",
            avatar: "https://example.com/buyer.png",
          },
        ],
        actor: undefined,
        data: {
          url: "/courses/test-course",
          course_title: "Test Course",
          amount: "$79.00",
        },
        idempotencyKey: `refund-request-approved:refund-request:${refundRequest.id}`,
      },
    ]);
  });
});

describe("notifyRefundRequestDeclined", () => {
  it("tells the Buyer, with no actor, which course's Refund Request was declined", async () => {
    const refundRequest = decidedRefundRequest(
      schema.RefundRequestStatus.Declined,
      null
    );

    await notifyRefundRequestDeclined(refundRequest.id);

    expect(calls).toEqual([
      {
        workflow: "refund-request-declined",
        recipients: [
          {
            id: String(buyer.id),
            name: "Test User",
            email: "test@example.com",
            avatar: "https://example.com/buyer.png",
          },
        ],
        actor: undefined,
        data: {
          url: "/courses/test-course",
          course_title: "Test Course",
        },
        idempotencyKey: `refund-request-declined:refund-request:${refundRequest.id}`,
      },
    ]);
  });
});
