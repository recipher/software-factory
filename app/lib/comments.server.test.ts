import { describe, it, expect, beforeEach, vi } from "vitest";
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
    const comment = createComment(learnerId, lessonId, null, "  How does this work?  ");

    expect(comment).toMatchObject({
      userId: learnerId,
      lessonId,
      parentId: null,
      body: "How does this work?",
    });
  });

  it("posts a Reply to a top-level Comment", () => {
    const question = createComment(learnerId, lessonId, null, "How does this work?");

    const reply = createComment(instructorId, lessonId, question.id, "Like this.");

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

    const reply = createComment(instructorId, lessonId, question.id, "Like this.");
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
