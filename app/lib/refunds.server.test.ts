import { describe, it, expect, beforeEach, vi } from "vitest";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import { eq } from "drizzle-orm";
import { calls, failTriggersWith, flushNotifications } from "~/test/knock";

let testDb: ReturnType<typeof createTestDb>;

vi.mock("~/db", () => ({
  get db() {
    return testDb;
  },
}));

import {
  approveRefundRequest,
  checkRefundable,
  createRefundRequest,
  declineRefundRequest,
  notRefunded,
} from "./refunds.server";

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
        code: `SEAT-${purchase.id}-${seat}`,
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

describe("checkRefundable", () => {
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
          .values({
            moduleId: module.id,
            title: `Lesson ${position}`,
            position,
          })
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

function makeAdmin() {
  return testDb
    .insert(schema.users)
    .values({
      name: "Test Admin",
      email: "admin@example.com",
      role: schema.UserRole.Admin,
    })
    .returning()
    .get();
}

function enrollmentsOfBuyer() {
  return testDb
    .select()
    .from(schema.enrollments)
    .where(eq(schema.enrollments.userId, buyerId))
    .all();
}

function requestRefund(purchaseId: number) {
  return testDb
    .insert(schema.refundRequests)
    .values({ purchaseId, reason: "It was not what I expected." })
    .returning()
    .get();
}

describe("approveRefundRequest", () => {
  it("records the Refund of the amount paid, and which Admin approved it", () => {
    const purchase = buy(7900);
    const admin = makeAdmin();
    const refundRequest = requestRefund(purchase.id);

    const approved = approveRefundRequest(refundRequest.id, admin.id);

    expect(approved).toMatchObject({
      status: schema.RefundRequestStatus.Approved,
      amountRefunded: 7900,
      resolvedByUserId: admin.id,
    });
    expect(approved?.resolvedAt).toEqual(expect.any(String));
  });

  it("ends the Buyer's Enrollment in the course", () => {
    const purchase = buy(7900);
    const refundRequest = requestRefund(purchase.id);

    approveRefundRequest(refundRequest.id, makeAdmin().id);

    expect(enrollmentsOfBuyer()).toEqual([]);
  });

  it("withdraws the unclaimed Seats of a team Purchase, so their codes no longer work", () => {
    const purchase = buyForTeam(23700, 3);
    const refundRequest = requestRefund(purchase.id);

    approveRefundRequest(refundRequest.id, makeAdmin().id);

    expect(testDb.select().from(schema.coupons).all()).toEqual([]);
  });

  it("leaves a team Purchase's Buyer enrolled, since that Purchase never enrolled them", () => {
    const purchase = buyForTeam(23700, 3);
    enroll();
    const refundRequest = requestRefund(purchase.id);

    approveRefundRequest(refundRequest.id, makeAdmin().id);

    expect(enrollmentsOfBuyer()).toHaveLength(1);
  });
});

describe("deciding a Refund Request notifies the Buyer", () => {
  function workflowsFired() {
    return calls.map(({ workflow, idempotencyKey }) => ({
      workflow,
      idempotencyKey,
    }));
  }

  it("fires Refund Request Approved for the approved Refund Request", async () => {
    const refundRequest = requestRefund(buy(7900).id);

    approveRefundRequest(refundRequest.id, makeAdmin().id);
    await flushNotifications();

    expect(workflowsFired()).toEqual([
      {
        workflow: "refund-request-approved",
        idempotencyKey: `refund-request-approved:refund-request:${refundRequest.id}`,
      },
    ]);
  });

  it("fires Refund Request Declined for the declined Refund Request", async () => {
    const refundRequest = requestRefund(buy(7900).id);

    declineRefundRequest(refundRequest.id, makeAdmin().id);
    await flushNotifications();

    expect(workflowsFired()).toEqual([
      {
        workflow: "refund-request-declined",
        idempotencyKey: `refund-request-declined:refund-request:${refundRequest.id}`,
      },
    ]);
  });

  it("fires nothing when the Refund Request was already decided", async () => {
    const admin = makeAdmin();
    const refundRequest = requestRefund(buy(7900).id);
    declineRefundRequest(refundRequest.id, admin.id);
    await flushNotifications();
    calls.length = 0;

    approveRefundRequest(refundRequest.id, admin.id);
    declineRefundRequest(refundRequest.id, admin.id);
    await flushNotifications();

    expect(calls).toEqual([]);
  });

  it("still approves, and logs the error, when Knock fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    failTriggersWith(new Error("Knock is down"));
    const refundRequest = requestRefund(buy(7900).id);

    const approved = approveRefundRequest(refundRequest.id, makeAdmin().id);
    await flushNotifications();

    expect(approved?.status).toBe(schema.RefundRequestStatus.Approved);
    const stored = testDb
      .select()
      .from(schema.refundRequests)
      .where(eq(schema.refundRequests.id, refundRequest.id))
      .get();
    expect(stored?.status).toBe(schema.RefundRequestStatus.Approved);
    expect(error).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ message: "Knock is down" })
    );
  });
});

describe("a Refund Request that an Admin has already decided", () => {
  it("cannot be approved after it was declined", () => {
    const purchase = buy(7900);
    const admin = makeAdmin();
    const refundRequest = requestRefund(purchase.id);
    declineRefundRequest(refundRequest.id, admin.id);

    expect(approveRefundRequest(refundRequest.id, admin.id)).toBeUndefined();
    expect(enrollmentsOfBuyer()).toHaveLength(1);
  });

  it("cannot be declined after it was approved", () => {
    const purchase = buy(7900);
    const admin = makeAdmin();
    const refundRequest = requestRefund(purchase.id);
    approveRefundRequest(refundRequest.id, admin.id);

    expect(declineRefundRequest(refundRequest.id, admin.id)).toBeUndefined();
  });
});

describe("declineRefundRequest", () => {
  it("records which Admin declined it, refunds nothing, and leaves the Purchase Refundable", () => {
    const purchase = buy(7900);
    const admin = makeAdmin();
    const refundRequest = requestRefund(purchase.id);

    const declined = declineRefundRequest(refundRequest.id, admin.id);

    expect(declined).toMatchObject({
      status: schema.RefundRequestStatus.Declined,
      amountRefunded: null,
      resolvedByUserId: admin.id,
    });
    expect(declined?.resolvedAt).toEqual(expect.any(String));
    expect(checkRefundable(buyerId, courseId).refundable).toBe(true);
  });
});

describe("notRefunded", () => {
  function revenue() {
    return testDb
      .select({ amountPaid: schema.purchases.amountPaid })
      .from(schema.purchases)
      .where(notRefunded())
      .all()
      .map((row) => row.amountPaid);
  }

  it("leaves out a Purchase whose Refund Request was Approved, and keeps one still Requested or Declined", () => {
    const admin = makeAdmin();
    const refunded = buy(7900);
    approveRefundRequest(requestRefund(refunded.id).id, admin.id);
    const declined = buyForTeam(23700, 3);
    declineRefundRequest(requestRefund(declined.id).id, admin.id);
    const requested = buyForTeam(4900, 1);
    requestRefund(requested.id);

    expect(revenue().sort((a, b) => a - b)).toEqual([4900, 23700]);
  });
});

describe("createRefundRequest", () => {
  it("makes a Requested Refund Request for the Purchase, with the Buyer's reason", () => {
    const purchase = buy(7900);

    const refundRequest = createRefundRequest(
      purchase.id,
      "It was not what I expected."
    );

    expect(refundRequest).toMatchObject({
      purchaseId: purchase.id,
      status: schema.RefundRequestStatus.Requested,
      reason: "It was not what I expected.",
      amountRefunded: null,
      resolvedAt: null,
    });
    expect(checkRefundable(buyerId, courseId)).toEqual({
      refundable: false,
      reason: "already-requested",
    });
  });

  it("fires Refund Request Requested for the new Refund Request", async () => {
    makeAdmin();

    const refundRequest = createRefundRequest(buy(7900).id, "Changed my mind.");
    await flushNotifications();

    expect(
      calls.map(({ workflow, idempotencyKey }) => ({
        workflow,
        idempotencyKey,
      }))
    ).toEqual([
      {
        workflow: "refund-request-requested",
        idempotencyKey: `refund-request-requested:refund-request:${refundRequest.id}`,
      },
    ]);
  });
});
