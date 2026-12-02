import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import { calls, failTriggersWith, flushNotifications } from "~/test/knock";

let testDb: ReturnType<typeof createTestDb>;

vi.mock("~/db", () => ({
  get db() {
    return testDb;
  },
}));

import { createComment } from "./comments.server";

let learnerId: number;
let instructorId: number;
let courseId: number;
let lessonId: number;
let otherLessonId: number;

beforeEach(() => {
  testDb = createTestDb();
  const base = seedBaseData(testDb);
  learnerId = base.user.id;
  instructorId = base.instructor.id;
  courseId = base.course.id;
  const module = testDb
    .insert(schema.modules)
    .values({ courseId: base.course.id, title: "Basics", position: 1 })
    .returning()
    .get();
  [lessonId, otherLessonId] = [1, 2].map(
    (position) =>
      testDb
        .insert(schema.lessons)
        .values({ moduleId: module.id, title: `Lesson ${position}`, position })
        .returning()
        .get().id
  );
});

describe("createComment", () => {
  it("posts a top-level Comment on the lesson, trimmed", () => {
    const comment = createComment(
      learnerId,
      lessonId,
      null,
      "  How does this work?  "
    );

    expect(comment).toMatchObject({
      userId: learnerId,
      lessonId,
      parentId: null,
      body: "How does this work?",
    });
  });

  it("posts a Reply to a top-level Comment", () => {
    const question = createComment(
      learnerId,
      lessonId,
      null,
      "How does this work?"
    );

    const reply = createComment(
      instructorId,
      lessonId,
      question.id,
      "Like this."
    );

    expect(reply).toMatchObject({
      userId: instructorId,
      lessonId,
      parentId: question.id,
      body: "Like this.",
    });
  });

  it("refuses an empty Comment", () => {
    expect(() => createComment(learnerId, lessonId, null, "   ")).toThrow(
      "Comment cannot be empty"
    );
  });

  it("refuses a Comment over 5000 characters", () => {
    expect(() =>
      createComment(learnerId, lessonId, null, "a".repeat(5001))
    ).toThrow("Comment must be 5000 characters or fewer");
  });

  it("refuses a Comment on a lesson that does not exist", () => {
    expect(() => createComment(learnerId, 9999, null, "Hello")).toThrow(
      "Lesson not found"
    );
  });

  it("refuses a Reply to a Comment that does not exist", () => {
    expect(() => createComment(learnerId, lessonId, 9999, "Hello")).toThrow(
      "Parent comment not found"
    );
  });

  it("refuses a Reply to a Comment on a different lesson", () => {
    const question = createComment(learnerId, otherLessonId, null, "Question");

    expect(() =>
      createComment(instructorId, lessonId, question.id, "Answer")
    ).toThrow("Parent comment belongs to a different lesson");
  });

  it("refuses a Reply to a Reply", () => {
    const question = createComment(learnerId, lessonId, null, "Question");
    const reply = createComment(instructorId, lessonId, question.id, "Answer");

    expect(() =>
      createComment(learnerId, lessonId, reply.id, "Thanks")
    ).toThrow("Replies can only be one level deep");
  });
});

describe("createComment Notifications", () => {
  beforeEach(() => {
    testDb
      .insert(schema.enrollments)
      .values({ userId: learnerId, courseId })
      .run();
  });

  it("fires New Question for a Learner's top-level Comment", async () => {
    const question = createComment(learnerId, lessonId, null, "How?");
    await flushNotifications();

    expect(calls).toMatchObject([
      {
        workflow: "new-question",
        idempotencyKey: `new-question:comment:${question.id}`,
      },
    ]);
  });

  it("fires nothing for the Instructor's top-level Comment", async () => {
    createComment(instructorId, lessonId, null, "Welcome, everyone.");
    await flushNotifications();

    expect(calls).toEqual([]);
  });

  it("fires New Reply, and not New Question, for a Reply to someone else", async () => {
    const question = createComment(learnerId, lessonId, null, "How?");
    await flushNotifications();
    calls.length = 0;

    const reply = createComment(
      instructorId,
      lessonId,
      question.id,
      "Like this."
    );
    await flushNotifications();

    expect(calls).toMatchObject([
      {
        workflow: "new-reply",
        idempotencyKey: `new-reply:comment:${reply.id}`,
      },
    ]);
  });

  it("fires nothing for a Reply to your own Comment", async () => {
    const question = createComment(learnerId, lessonId, null, "How?");
    await flushNotifications();
    calls.length = 0;

    createComment(learnerId, lessonId, question.id, "Worked it out.");
    await flushNotifications();

    expect(calls).toEqual([]);
  });

  it("still posts the Comment, and logs the error, when Knock fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    failTriggersWith(new Error("Knock is down"));

    const question = createComment(learnerId, lessonId, null, "How?");
    await flushNotifications();

    expect(question.body).toBe("How?");
    expect(error).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ message: "Knock is down" })
    );
    error.mockRestore();
  });
});

describe("createComment duplicate submits", () => {
  beforeEach(() => {
    testDb
      .insert(schema.enrollments)
      .values({ userId: learnerId, courseId })
      .run();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-15T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns the first Comment, and notifies once, when the same post arrives twice", async () => {
    const first = createComment(
      learnerId,
      lessonId,
      null,
      "How does this work?"
    );
    vi.setSystemTime(new Date("2026-06-15T12:00:02.000Z"));
    const second = createComment(
      learnerId,
      lessonId,
      null,
      "  How does this work?  "
    );
    await flushNotifications();

    expect(second.id).toBe(first.id);
    expect(calls).toMatchObject([
      {
        workflow: "new-question",
        idempotencyKey: `new-question:comment:${first.id}`,
      },
    ]);
  });

  it("posts a new Comment when the same text comes more than 60 seconds later", () => {
    const first = createComment(learnerId, lessonId, null, "Still stuck.");
    vi.setSystemTime(new Date("2026-06-15T12:01:01.000Z"));
    const second = createComment(learnerId, lessonId, null, "Still stuck.");

    expect(second.id).not.toBe(first.id);
  });

  it("posts a new Comment for the same text from a different user", () => {
    const first = createComment(learnerId, lessonId, null, "Same here.");
    const second = createComment(instructorId, lessonId, null, "Same here.");

    expect(second.id).not.toBe(first.id);
  });

  it("posts a new Comment for the same text on a different lesson", () => {
    const first = createComment(learnerId, lessonId, null, "Thanks!");
    const second = createComment(learnerId, otherLessonId, null, "Thanks!");

    expect(second.id).not.toBe(first.id);
  });

  it("posts a new Reply for the same text under a different Comment", () => {
    const one = createComment(instructorId, lessonId, null, "Question one");
    const two = createComment(instructorId, lessonId, null, "Question two");

    const first = createComment(learnerId, lessonId, one.id, "Thanks!");
    const second = createComment(learnerId, lessonId, two.id, "Thanks!");

    expect(second.id).not.toBe(first.id);
  });

  it("posts a new Comment when the earlier identical one was deleted", () => {
    const first = createComment(learnerId, lessonId, null, "Typo in here?");
    testDb
      .update(schema.comments)
      .set({ deletedAt: new Date().toISOString() })
      .where(eq(schema.comments.id, first.id))
      .run();

    const second = createComment(learnerId, lessonId, null, "Typo in here?");

    expect(second.id).not.toBe(first.id);
  });
});
