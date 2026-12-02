import { describe, it, expect, beforeEach, vi } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, seedBaseData } from "~/test/setup";
import { calls } from "~/test/knock";
import * as schema from "~/db/schema";

let testDb: ReturnType<typeof createTestDb>;

vi.mock("~/db", () => ({
  get db() {
    return testDb;
  },
}));

import { notifyNewQuestion, notifyNewReply } from "./notifications.server";

type User = typeof schema.users.$inferSelect;

let learner: User;
let instructor: User;
let courseId: number;
let lessonId: number;

beforeEach(() => {
  testDb = createTestDb();
  const base = seedBaseData(testDb);
  learner = testDb
    .update(schema.users)
    .set({ name: "Priya", avatarUrl: "https://example.com/priya.png" })
    .where(eq(schema.users.id, base.user.id))
    .returning()
    .get();
  instructor = base.instructor;
  courseId = base.course.id;
  testDb
    .insert(schema.enrollments)
    .values({ userId: learner.id, courseId })
    .run();
  const module = testDb
    .insert(schema.modules)
    .values({ courseId, title: "Basics", position: 1 })
    .returning()
    .get();
  lessonId = testDb
    .insert(schema.lessons)
    .values({ moduleId: module.id, title: "Hooks in depth", position: 1 })
    .returning()
    .get().id;
});

function makeUser(name: string, role: schema.UserRole) {
  return testDb
    .insert(schema.users)
    .values({ name, email: `${name.toLowerCase()}@example.com`, role })
    .returning()
    .get();
}

function comment(userId: number, body: string, parentId: number | null = null) {
  return testDb
    .insert(schema.comments)
    .values({ userId, lessonId, parentId, body })
    .returning()
    .get();
}

describe("notifyNewQuestion", () => {
  it("tells the course's Instructor, and no Admin, who asked what on which lesson", async () => {
    makeUser("Ada", schema.UserRole.Admin);
    const question = comment(learner.id, "How do I use useEffect?");

    await notifyNewQuestion(question.id);

    expect(calls).toEqual([
      {
        workflow: "new-question",
        recipients: [
          {
            id: String(instructor.id),
            name: "Test Instructor",
            email: "instructor@example.com",
            avatar: null,
          },
        ],
        actor: {
          id: String(learner.id),
          name: "Priya",
          email: "test@example.com",
          avatar: "https://example.com/priya.png",
        },
        data: {
          url: `/courses/test-course/lessons/${lessonId}#comment-${question.id}`,
          lesson_title: "Hooks in depth",
          excerpt: "How do I use useEffect?",
        },
        idempotencyKey: `new-question:comment:${question.id}`,
      },
    ]);
  });

  it("cuts a long Question at a word, within 140 characters, on one line", async () => {
    const body = `First line\n\n${"word ".repeat(60)}`;
    const question = comment(learner.id, body);

    await notifyNewQuestion(question.id);

    const { data } = calls[0] as { data: { excerpt: string } };
    expect(data.excerpt).toBe(`First line ${"word ".repeat(24)}word…`);
  });

  it("doesn't fire for a top-level Comment from the course's Instructor", async () => {
    const note = comment(instructor.id, "A note for everyone.");

    await notifyNewQuestion(note.id);

    expect(calls).toEqual([]);
  });

  it("doesn't fire for a top-level Comment from an Admin", async () => {
    const admin = makeUser("Ada", schema.UserRole.Admin);
    const note = comment(admin.id, "A note for everyone.");

    await notifyNewQuestion(note.id);

    expect(calls).toEqual([]);
  });

  it("doesn't fire for a Reply", async () => {
    const question = comment(learner.id, "How do I use useEffect?");
    const reply = comment(learner.id, "Never mind.", question.id);

    await notifyNewQuestion(reply.id);

    expect(calls).toEqual([]);
  });
});

describe("notifyNewReply", () => {
  it("tells the top-level Comment's author who replied what, linking to the thread", async () => {
    const sam = makeUser("Sam", schema.UserRole.Student);
    testDb
      .insert(schema.enrollments)
      .values({ userId: sam.id, courseId })
      .run();
    const question = comment(learner.id, "How do I use useEffect?");
    const reply = comment(sam.id, "Pass it a function.", question.id);

    await notifyNewReply(reply.id);

    expect(calls).toEqual([
      {
        workflow: "new-reply",
        recipients: [
          {
            id: String(learner.id),
            name: "Priya",
            email: "test@example.com",
            avatar: "https://example.com/priya.png",
          },
        ],
        actor: {
          id: String(sam.id),
          name: "Sam",
          email: "sam@example.com",
          avatar: null,
        },
        data: {
          url: `/courses/test-course/lessons/${lessonId}#comment-${question.id}`,
          lesson_title: "Hooks in depth",
          excerpt: "Pass it a function.",
        },
        idempotencyKey: `new-reply:comment:${reply.id}`,
      },
    ]);
  });

  it("tells the author when the Instructor replies, worded the same", async () => {
    const question = comment(learner.id, "How do I use useEffect?");
    const reply = comment(instructor.id, "Pass it a function.", question.id);

    await notifyNewReply(reply.id);

    expect(calls).toMatchObject([
      {
        workflow: "new-reply",
        recipients: [{ id: String(learner.id) }],
        actor: { id: String(instructor.id) },
      },
    ]);
  });

  it("doesn't notify when the top-level Comment has been deleted", async () => {
    const question = comment(learner.id, "How do I use useEffect?");
    testDb
      .update(schema.comments)
      .set({ deletedAt: new Date().toISOString() })
      .where(eq(schema.comments.id, question.id))
      .run();
    const reply = comment(instructor.id, "Pass it a function.", question.id);

    await notifyNewReply(reply.id);

    expect(calls).toEqual([]);
  });

  it("doesn't notify an author who no longer has access to the lesson", async () => {
    const question = comment(learner.id, "How do I use useEffect?");
    testDb
      .delete(schema.enrollments)
      .where(eq(schema.enrollments.userId, learner.id))
      .run();
    const reply = comment(instructor.id, "Pass it a function.", question.id);

    await notifyNewReply(reply.id);

    expect(calls).toEqual([]);
  });

  it("doesn't notify someone replying to their own Comment", async () => {
    const question = comment(learner.id, "How do I use useEffect?");
    const reply = comment(
      learner.id,
      "Never mind, I worked it out.",
      question.id
    );

    await notifyNewReply(reply.id);

    expect(calls).toEqual([]);
  });

  it("doesn't fire for a top-level Comment", async () => {
    const question = comment(learner.id, "How do I use useEffect?");

    await notifyNewReply(question.id);

    expect(calls).toEqual([]);
  });
});
