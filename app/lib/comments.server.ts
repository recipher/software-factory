import { and, eq, gte, isNull } from "drizzle-orm";
import { db } from "~/db";
import { comments, courses, lessons, modules } from "~/db/schema";
import {
  DUPLICATE_COMMENT_WINDOW_SECONDS,
  MAX_COMMENT_LENGTH,
  MIN_COMMENT_LENGTH,
} from "~/lib/comments";
import {
  logNotificationError,
  notifyNewQuestion,
  notifyNewReply,
} from "~/lib/notifications.server";

export function getCommentById(commentId: number) {
  return db.select().from(comments).where(eq(comments.id, commentId)).get();
}

export function getCourseForLesson(lessonId: number) {
  return db
    .select({
      courseId: courses.id,
      courseTitle: courses.title,
      courseSlug: courses.slug,
      instructorId: courses.instructorId,
    })
    .from(lessons)
    .innerJoin(modules, eq(lessons.moduleId, modules.id))
    .innerJoin(courses, eq(modules.courseId, courses.id))
    .where(eq(lessons.id, lessonId))
    .get();
}

/** The Comment body as it will be stored, or an error a user can correct. */
export function assertValidCommentBody(body: string) {
  const trimmed = body.trim();
  if (trimmed.length < MIN_COMMENT_LENGTH) {
    throw new Error("Comment cannot be empty");
  }
  if (trimmed.length > MAX_COMMENT_LENGTH) {
    throw new Error(
      `Comment must be ${MAX_COMMENT_LENGTH} characters or fewer`
    );
  }
  return trimmed;
}

/**
 * Posts a Comment on a lesson: a top-level Comment when `parentId` is null,
 * otherwise a Reply to that top-level Comment. The one place Comments are
 * created, wherever they are posted from. Throws an Error with a message the
 * user can act on when the Comment is not allowed. Once posted, fires New
 * Question or New Reply without waiting for it.
 *
 * A duplicate submit returns the Comment already posted and notifies no one:
 * the same body from the same user, on the same lesson under the same parent,
 * within DUPLICATE_COMMENT_WINDOW_SECONDS, that has not been deleted. The form
 * disables submit while pending, but that cannot stop a double post before
 * hydration, a retried request, or a reload and repost.
 */
export function createComment(
  userId: number,
  lessonId: number,
  parentId: number | null,
  body: string
) {
  const trimmed = assertValidCommentBody(body);

  const course = getCourseForLesson(lessonId);
  if (!course) {
    throw new Error("Lesson not found");
  }

  if (parentId !== null) {
    const parent = getCommentById(parentId);
    if (!parent) {
      throw new Error("Parent comment not found");
    }
    if (parent.lessonId !== lessonId) {
      throw new Error("Parent comment belongs to a different lesson");
    }
    if (parent.parentId !== null) {
      throw new Error("Replies can only be one level deep");
    }
  }

  const duplicate = db
    .select()
    .from(comments)
    .where(
      and(
        eq(comments.userId, userId),
        eq(comments.lessonId, lessonId),
        parentId === null
          ? isNull(comments.parentId)
          : eq(comments.parentId, parentId),
        eq(comments.body, trimmed),
        isNull(comments.deletedAt),
        gte(
          comments.createdAt,
          new Date(
            Date.now() - DUPLICATE_COMMENT_WINDOW_SECONDS * 1000
          ).toISOString()
        )
      )
    )
    .get();
  if (duplicate) {
    return duplicate;
  }

  const comment = db
    .insert(comments)
    .values({ userId, lessonId, parentId, body: trimmed })
    .returning()
    .get();

  const notify = parentId === null ? notifyNewQuestion : notifyNewReply;
  notify(comment.id).catch(logNotificationError);

  return comment;
}
