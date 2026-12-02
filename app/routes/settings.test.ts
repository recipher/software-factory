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

import { loader } from "./settings";

let buyerId: number;
let courseId: number;

beforeEach(() => {
  testDb = createTestDb();
  const base = seedBaseData(testDb);
  buyerId = base.user.id;
  courseId = base.course.id;
});

async function loadSettings() {
  const url = "http://localhost/settings";
  const cookie = await setCurrentUserId(new Request(url), buyerId);
  const request = new Request(url, {
    headers: { Cookie: cookie.split(";")[0] },
  });
  return loader({ request, params: {}, context: {} } as Parameters<
    typeof loader
  >[0]);
}

function refundRequestWithStatus(status: schema.RefundRequestStatus) {
  const purchase = testDb
    .insert(schema.purchases)
    .values({ userId: buyerId, courseId, amountPaid: 7900, country: "US" })
    .returning()
    .get();
  return testDb
    .insert(schema.refundRequests)
    .values({
      purchaseId: purchase.id,
      reason: "Not for me.",
      status,
      resolvedAt:
        status === schema.RefundRequestStatus.Requested
          ? null
          : "2026-11-25T10:00:00.000Z",
    })
    .returning()
    .get();
}

describe("the Buyer's Settings page", () => {
  it("lists Approved and Declined Refund Requests with their outcome, as well as Requested ones", async () => {
    const requested = refundRequestWithStatus(
      schema.RefundRequestStatus.Requested
    );
    const approved = refundRequestWithStatus(
      schema.RefundRequestStatus.Approved
    );
    const declined = refundRequestWithStatus(
      schema.RefundRequestStatus.Declined
    );

    const { refundRequests } = await loadSettings();

    expect(refundRequests).toHaveLength(3);
    expect(refundRequests).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: requested.id,
          status: "requested",
          resolvedAt: null,
        }),
        expect.objectContaining({
          id: approved.id,
          status: "approved",
          resolvedAt: "2026-11-25T10:00:00.000Z",
        }),
        expect.objectContaining({
          id: declined.id,
          status: "declined",
          courseSlug: "test-course",
        }),
      ])
    );
  });
});
