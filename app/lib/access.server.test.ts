import { describe, it, expect, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import { checkLessonContentAccess } from "./access.server";

type TestDb = ReturnType<typeof createTestDb>;

let db: TestDb;
let base: ReturnType<typeof seedBaseData>;
let lessonId: number;
let otherCourseLessonId: number;

function addLesson(courseId: number) {
  const module = db
    .insert(schema.modules)
    .values({ courseId, title: "Basics", position: 1 })
    .returning()
    .get();
  return db
    .insert(schema.lessons)
    .values({ moduleId: module.id, title: "Lesson", position: 1 })
    .returning()
    .get().id;
}

function enroll(userId: number, courseId: number) {
  db.insert(schema.enrollments).values({ userId, courseId }).run();
}

function addUser(email: string, role: schema.UserRole) {
  return db
    .insert(schema.users)
    .values({ name: email, email, role })
    .returning()
    .get().id;
}

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);
  lessonId = addLesson(base.course.id);

  const otherCourse = db
    .insert(schema.courses)
    .values({
      title: "Other Course",
      slug: "other-course",
      description: "Another course",
      salesCopy: "Other",
      instructorId: base.instructor.id,
      categoryId: base.category.id,
      status: schema.CourseStatus.Published,
    })
    .returning()
    .get();
  otherCourseLessonId = addLesson(otherCourse.id);
});

function check(
  userId: number | null,
  forLessonId = lessonId,
  country: string | null = null
) {
  return checkLessonContentAccess(
    db,
    userId,
    base.course.id,
    forLessonId,
    country
  );
}

describe("acting on a Lesson's content", () => {
  it("lets an enrolled Student through", () => {
    enroll(base.user.id, base.course.id);
    expect(check(base.user.id).ok).toBe(true);
  });

  it("refuses a signed-out visitor with 401", () => {
    expect(check(null)).toMatchObject({ ok: false, status: 401 });
  });

  it("refuses a session whose user no longer exists with 401", () => {
    expect(check(9999)).toMatchObject({ ok: false, status: 401 });
  });

  it("refuses a Student without an Enrollment with 403", () => {
    expect(check(base.user.id)).toMatchObject({ ok: false, status: 403 });
  });

  it("refuses a PPP-blocked Student with 403", () => {
    db.update(schema.courses)
      .set({ price: 5000, pppEnabled: true })
      .where(eq(schema.courses.id, base.course.id))
      .run();
    enroll(base.user.id, base.course.id);
    db.insert(schema.purchases)
      .values({
        userId: base.user.id,
        courseId: base.course.id,
        amountPaid: 2500,
        country: "IN",
      })
      .run();

    expect(check(base.user.id, lessonId, "IN").ok).toBe(true);
    expect(check(base.user.id, lessonId, "US")).toMatchObject({
      ok: false,
      status: 403,
    });
  });

  it("lets the owning Instructor and a Platform Admin through without an Enrollment", () => {
    const admin = addUser("admin@example.com", schema.UserRole.Admin);
    expect(check(base.instructor.id).ok).toBe(true);
    expect(check(admin).ok).toBe(true);
  });

  it("refuses an Instructor who doesn't own the course with 403", () => {
    const other = addUser("other@example.com", schema.UserRole.Instructor);
    expect(check(other)).toMatchObject({ ok: false, status: 403 });
  });

  it("refuses a Lesson from another course with 404, even with access to both", () => {
    enroll(base.user.id, base.course.id);
    expect(check(base.user.id, otherCourseLessonId)).toMatchObject({
      ok: false,
      status: 404,
    });
  });

  it("refuses a Lesson that doesn't exist with 404", () => {
    enroll(base.user.id, base.course.id);
    expect(check(base.user.id, 9999)).toMatchObject({ ok: false, status: 404 });
  });
});
