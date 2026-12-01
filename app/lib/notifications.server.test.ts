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
  notifyNewRating,
  notifyRefundRequestRequested,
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

describe("notifyNewRating", () => {
  function rating(userId: number, stars: number) {
    return testDb
      .insert(schema.courseRatings)
      .values({ userId, courseId, rating: stars })
      .returning()
      .get();
  }

  it("tells the course's Instructor which Learner rated it, and how many stars", async () => {
    const courseRating = rating(buyer.id, 4);

    await notifyNewRating(courseRating.id);

    const instructor = testDb
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, "instructor@example.com"))
      .get();
    expect(calls).toEqual([
      {
        workflow: "new-rating",
        recipients: [
          {
            id: String(instructor?.id),
            name: "Test Instructor",
            email: "instructor@example.com",
            avatar: null,
          },
        ],
        actor: {
          id: String(buyer.id),
          name: "Test User",
          email: "test@example.com",
          avatar: "https://example.com/buyer.png",
        },
        data: {
          url: `/instructor/${courseId}`,
          course_title: "Test Course",
          stars: 4,
        },
        idempotencyKey: `new-rating:course-rating:${courseRating.id}`,
      },
    ]);
  });

  it("doesn't notify an Instructor who rated their own course", async () => {
    const course = testDb
      .select()
      .from(schema.courses)
      .where(eq(schema.courses.id, courseId))
      .get();
    const courseRating = rating(course?.instructorId ?? 0, 5);

    await notifyNewRating(courseRating.id);

    expect(calls).toEqual([]);
  });
});

describe("notifyRefundRequestRequested", () => {
  function makeUser(name: string, role: schema.UserRole) {
    return testDb
      .insert(schema.users)
      .values({
        name,
        email: `${name.toLowerCase()}@example.com`,
        role,
        avatarUrl: `https://example.com/${name.toLowerCase()}.png`,
      })
      .returning()
      .get();
  }

  function requestedRefundRequest(reason: string) {
    const purchase = testDb
      .insert(schema.purchases)
      .values({ userId: buyer.id, courseId, amountPaid: 7900, country: "US" })
      .returning()
      .get();
    return testDb
      .insert(schema.refundRequests)
      .values({
        purchaseId: purchase.id,
        reason,
        status: schema.RefundRequestStatus.Requested,
      })
      .returning()
      .get();
  }

  function makeBuyerAnAdmin() {
    testDb
      .update(schema.users)
      .set({ role: schema.UserRole.Admin })
      .where(eq(schema.users.id, buyer.id))
      .run();
  }

  it("tells every Admin who asked, for which course, and why", async () => {
    const ada = makeUser("Ada", schema.UserRole.Admin);
    const bea = makeUser("Bea", schema.UserRole.Admin);
    makeUser("Ivan", schema.UserRole.Instructor);
    const refundRequest = requestedRefundRequest("It was not what I expected.");

    await notifyRefundRequestRequested(refundRequest.id);

    expect(calls).toEqual([
      {
        workflow: "refund-request-requested",
        recipients: [
          {
            id: String(ada.id),
            name: "Ada",
            email: "ada@example.com",
            avatar: "https://example.com/ada.png",
          },
          {
            id: String(bea.id),
            name: "Bea",
            email: "bea@example.com",
            avatar: "https://example.com/bea.png",
          },
        ],
        actor: {
          id: String(buyer.id),
          name: "Test User",
          email: "test@example.com",
          avatar: "https://example.com/buyer.png",
        },
        data: {
          url: "/admin/refunds",
          course_title: "Test Course",
          excerpt: "It was not what I expected.",
        },
        idempotencyKey: `refund-request-requested:refund-request:${refundRequest.id}`,
      },
    ]);
  });

  it("never tells the Buyer when another Admin exists", async () => {
    const ada = makeUser("Ada", schema.UserRole.Admin);
    makeBuyerAnAdmin();
    const refundRequest = requestedRefundRequest("Changed my mind.");

    await notifyRefundRequestRequested(refundRequest.id);

    expect(calls.map((call) => call.recipients)).toEqual([
      [expect.objectContaining({ id: String(ada.id) })],
    ]);
  });

  it("tells the Buyer when they are the only Admin, just as any Admin is told", async () => {
    makeBuyerAnAdmin();
    const refundRequest = requestedRefundRequest("Changed my mind.");

    await notifyRefundRequestRequested(refundRequest.id);

    expect(calls).toMatchObject([
      {
        recipients: [{ id: String(buyer.id), name: "Test User" }],
        actor: { id: String(buyer.id), name: "Test User" },
        data: {
          url: "/admin/refunds",
          course_title: "Test Course",
          excerpt: "Changed my mind.",
        },
      },
    ]);
  });

  it("cuts a long reason at a word, to about 140 characters", async () => {
    makeUser("Ada", schema.UserRole.Admin);
    const refundRequest = requestedRefundRequest(
      `${"word ".repeat(27)}wordiest\n\nand more besides`
    );

    await notifyRefundRequestRequested(refundRequest.id);

    expect(calls[0]?.data).toMatchObject({
      excerpt: `${"word ".repeat(26)}word…`,
    });
  });
});
