// Its own file, so the notifications module starts fresh and has not warned yet.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { createTestDb, seedBaseData } from "~/test/setup";
import { calls, removeKnockClient } from "~/test/knock";
import * as schema from "~/db/schema";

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

let refundRequestId: number;

beforeEach(() => {
  removeKnockClient();
  testDb = createTestDb();
  const { user, course } = seedBaseData(testDb);
  const purchase = testDb
    .insert(schema.purchases)
    .values({ userId: user.id, courseId: course.id, amountPaid: 7900 })
    .returning()
    .get();
  refundRequestId = testDb
    .insert(schema.refundRequests)
    .values({ purchaseId: purchase.id, reason: "Not for me." })
    .returning()
    .get().id;
});

describe("with no KNOCK_API_KEY", () => {
  it("triggers nothing and warns once", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await notifyRefundRequestApproved(refundRequestId);
    await notifyRefundRequestDeclined(refundRequestId);

    expect(calls).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
