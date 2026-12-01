import { and, eq } from "drizzle-orm";
import { db } from "~/db";
import { courseRatings, courses } from "~/db/schema";
import {
  logNotificationError,
  notifyNewRating,
} from "~/lib/notifications.server";
import { MAX_RATING, MIN_RATING } from "~/lib/ratings";

export function findRating(userId: number, courseId: number) {
  return db
    .select()
    .from(courseRatings)
    .where(
      and(
        eq(courseRatings.userId, userId),
        eq(courseRatings.courseId, courseId)
      )
    )
    .get();
}

export type RateCourseResult = {
  rating: typeof courseRatings.$inferSelect;
  /** Whether this was the Learner's first rating of the course, or a change. */
  outcome: "inserted" | "updated";
};

/** A Learner rates a course, or changes the rating they already gave it. */
export function rateCourse(
  userId: number,
  courseId: number,
  rating: number
): RateCourseResult {
  if (!Number.isInteger(rating) || rating < MIN_RATING || rating > MAX_RATING) {
    throw new Error(
      `Rating must be a whole number between ${MIN_RATING} and ${MAX_RATING}`
    );
  }

  const course = db
    .select({ id: courses.id })
    .from(courses)
    .where(eq(courses.id, courseId))
    .get();

  if (!course) {
    throw new Error("Course not found");
  }

  const existing = findRating(userId, courseId);

  if (existing) {
    const updated = db
      .update(courseRatings)
      .set({ rating, updatedAt: new Date().toISOString() })
      .where(eq(courseRatings.id, existing.id))
      .returning()
      .get();
    return { rating: updated, outcome: "updated" };
  }

  const inserted = db
    .insert(courseRatings)
    .values({ userId, courseId, rating })
    .returning()
    .get();

  // Only a first rating notifies, and not awaited: a failing Knock never
  // fails the rating.
  notifyNewRating(inserted.id).catch(logNotificationError);

  return { rating: inserted, outcome: "inserted" };
}
