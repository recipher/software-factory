import { describe, it, expect, beforeEach, vi } from "vitest";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import { setCurrentUserId } from "~/lib/session";

let testDb: ReturnType<typeof createTestDb>;

vi.mock("~/db", () => ({
  get db() {
    return testDb;
  },
}));

import { loader, action } from "./admin.refunds";

let buyerId: number;
let courseId: number;
let adminId: number;

beforeEach(() => {
  testDb = createTestDb();
  const base = seedBaseData(testDb);
  buyerId = base.user.id;
  courseId = base.course.id;
  adminId = makeAdmin("Ada Admin", "ada@example.com").id;
});

function makeAdmin(name: string, email: string) {
  return testDb
    .insert(schema.users)
    .values({ name, email, role: schema.UserRole.Admin })
    .returning()
    .get();
}

async function signedInAs(userId: number, url: string, init?: RequestInit) {
  const cookie = await setCurrentUserId(new Request(url), userId);
  return new Request(url, {
    ...init,
    headers: { Cookie: cookie.split(";")[0] },
  });
}

async function loadPage(query = "") {
  const request = await signedInAs(
    adminId,
    `http://localhost/admin/refunds${query}`
  );
  return loader({ request, params: {}, context: {} } as Parameters<
    typeof loader
  >[0]);
}

async function decide(
  asAdminId: number,
  intent: "approve" | "decline",
  refundRequestId: number
) {
  const request = await signedInAs(
    asAdminId,
    "http://localhost/admin/refunds",
    {
      method: "POST",
      body: new URLSearchParams({
        intent,
        refundRequestId: String(refundRequestId),
      }),
    }
  );
  return action({ request, params: {}, context: {} } as Parameters<
    typeof action
  >[0]);
}

function buy(createdAt = "2026-11-20T10:00:00.000Z") {
  testDb.insert(schema.enrollments).values({ userId: buyerId, courseId }).run();
  return testDb
    .insert(schema.purchases)
    .values({
      userId: buyerId,
      courseId,
      amountPaid: 7900,
      country: "US",
      createdAt,
    })
    .returning()
    .get();
}

function requestRefund(purchaseId: number) {
  return testDb
    .insert(schema.refundRequests)
    .values({ purchaseId, reason: "Not for me." })
    .returning()
    .get();
}

function addLessons(count: number) {
  const module = testDb
    .insert(schema.modules)
    .values({ courseId, title: "Basics", position: 1 })
    .returning()
    .get();
  return Array.from(
    { length: count },
    (_, index) =>
      testDb
        .insert(schema.lessons)
        .values({
          moduleId: module.id,
          title: `Lesson ${index + 1}`,
          position: index + 1,
        })
        .returning()
        .get().id
  );
}

function complete(lessonId: number) {
  testDb
    .insert(schema.lessonProgress)
    .values({
      userId: buyerId,
      lessonId,
      status: schema.LessonProgressStatus.Completed,
    })
    .run();
}

function watch(lessonId: number, positionSeconds: number) {
  testDb
    .insert(schema.videoWatchEvents)
    .values({
      userId: buyerId,
      lessonId,
      eventType: "progress",
      positionSeconds,
    })
    .run();
}

describe("the Admin's list of Requested Refund Requests", () => {
  it("shows when the Purchase was made, and the Buyer's progress across every Purchase of the course", async () => {
    const [first, second] = addLessons(4);
    // Watched under an earlier Purchase that was refunded.
    const earlier = buy("2026-10-01T10:00:00.000Z");
    testDb
      .insert(schema.refundRequests)
      .values({
        purchaseId: earlier.id,
        reason: "Changed my mind.",
        status: schema.RefundRequestStatus.Approved,
      })
      .run();
    watch(first, 1800);
    complete(first);
    testDb.delete(schema.enrollments).run();

    const purchase = buy("2026-11-20T10:00:00.000Z");
    watch(second, 600);
    requestRefund(purchase.id);

    const { refundRequests } = await loadPage();

    expect(refundRequests).toHaveLength(1);
    expect(refundRequests[0]).toMatchObject({
      purchasedAt: "2026-11-20T10:00:00.000Z",
      progress: {
        lessonsCompleted: 1,
        lessonCount: 4,
        secondsWatched: 2400,
        overLimit: false,
      },
    });
  });

  async function warned() {
    const { refundRequests } = await loadPage();
    return refundRequests[0].progress.overLimit;
  }

  it("warns once 2 hours have been watched, and not a second before", async () => {
    const [first, second] = addLessons(4);
    requestRefund(buy().id);
    watch(first, 3600);
    watch(second, 3599);

    expect(await warned()).toBe(false);

    watch(second, 3600);

    expect(await warned()).toBe(true);
  });

  it("warns once half the lessons are completed, and not before", async () => {
    const [first, second] = addLessons(4);
    requestRefund(buy().id);
    complete(first);

    expect(await warned()).toBe(false);

    complete(second);

    expect(await warned()).toBe(true);
  });

  it("still lets an Admin approve a Refund Request that carries a warning", async () => {
    const [first, second] = addLessons(2);
    const refundRequest = requestRefund(buy().id);
    complete(first);
    complete(second);

    expect(await warned()).toBe(true);
    await decide(adminId, "approve", refundRequest.id);

    const { refundRequests } = await loadPage("?status=approved");
    expect(refundRequests.map((row) => row.id)).toEqual([refundRequest.id]);
  });
});

describe("the Admin's list filtered by status", () => {
  it("shows only Refund Requests with that status, with the Admin who decided each and when", async () => {
    const approved = requestRefund(buy().id);
    const declined = requestRefund(buy().id);
    const requested = requestRefund(buy().id);
    const bob = makeAdmin("Bob Admin", "bob@example.com");
    await decide(adminId, "approve", approved.id);
    await decide(bob.id, "decline", declined.id);

    const approvedPage = await loadPage("?status=approved");
    const declinedPage = await loadPage("?status=declined");
    const requestedPage = await loadPage();

    expect(approvedPage.status).toBe("approved");
    expect(approvedPage.refundRequests).toEqual([
      expect.objectContaining({
        id: approved.id,
        resolvedByName: "Ada Admin",
        resolvedAt: expect.any(String),
      }),
    ]);
    expect(declinedPage.refundRequests).toEqual([
      expect.objectContaining({ id: declined.id, resolvedByName: "Bob Admin" }),
    ]);
    expect(requestedPage.status).toBe("requested");
    expect(requestedPage.refundRequests.map((row) => row.id)).toEqual([
      requested.id,
    ]);
  });

  it("refuses a status that does not exist", async () => {
    await expect(loadPage("?status=pending")).rejects.toMatchObject({
      init: { status: 400 },
    });
  });
});

describe("deciding a Refund Request another Admin already decided", () => {
  it("is refused with a message naming the Admin and their decision, and changes nothing", async () => {
    const refundRequest = requestRefund(buy().id);
    const bob = makeAdmin("Bob Admin", "bob@example.com");
    await decide(adminId, "decline", refundRequest.id);

    await expect(
      decide(bob.id, "approve", refundRequest.id)
    ).rejects.toMatchObject({
      data: "Ada Admin already declined this refund request.",
      init: { status: 409 },
    });

    const { refundRequests } = await loadPage("?status=declined");
    expect(refundRequests).toEqual([
      expect.objectContaining({
        id: refundRequest.id,
        resolvedByName: "Ada Admin",
      }),
    ]);
    expect(testDb.select().from(schema.enrollments).all()).toHaveLength(1);
  });
});
