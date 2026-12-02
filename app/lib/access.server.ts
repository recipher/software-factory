import { data } from "react-router";
import { eq, and } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { db } from "~/db";
import * as schema from "~/db/schema";
import {
  UserRole,
  users,
  courses,
  enrollments,
  lessons,
  modules,
  purchases,
} from "~/db/schema";
import { getCurrentUserId } from "~/lib/session";
import { resolveCountry } from "~/lib/country.server";
import { checkPppAccess } from "~/lib/ppp";

type Db = BetterSQLite3Database<typeof schema>;

function getUserById(database: Db, id: number) {
  return database.select().from(users).where(eq(users.id, id)).get();
}

function getCourseById(database: Db, id: number) {
  return database.select().from(courses).where(eq(courses.id, id)).get();
}

function isUserEnrolled(database: Db, userId: number, courseId: number) {
  return !!database
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(
      and(eq(enrollments.userId, userId), eq(enrollments.courseId, courseId))
    )
    .get();
}

function findPurchase(database: Db, userId: number, courseId: number) {
  return database
    .select()
    .from(purchases)
    .where(and(eq(purchases.userId, userId), eq(purchases.courseId, courseId)))
    .get();
}

// ─── Access Resolution ───
// One place that answers "who is this, and what may they do with this course?".
//
// getAccess never throws — the lesson page needs to render a paywall preview for
// signed-out and unenrolled visitors rather than erroring. The require* wrappers
// are built on it for the routes that should just reject.
//
// Uses positional parameters (project convention).

export type Access = {
  userId: number | null;
  user: ReturnType<typeof getUserById>;
  isAdmin: boolean;
  /** The instructor who owns this specific course. */
  isOwningInstructor: boolean;
  /** Owning instructor or admin — the people who speak for the course. */
  isStaff: boolean;
  enrolled: boolean;
  pppBlocked: boolean;
  pppBlockedCountry: string | null;
  pppPurchaseCountry: string | null;
  /**
   * May they read the course's content (lesson bodies, comments)?
   * Staff always can. Students need an enrollment that isn't PPP-blocked.
   */
  canViewContent: boolean;
};

const SIGNED_OUT: Access = {
  userId: null,
  user: undefined,
  isAdmin: false,
  isOwningInstructor: false,
  isStaff: false,
  enrolled: false,
  pppBlocked: false,
  pppBlockedCountry: null,
  pppPurchaseCountry: null,
  canViewContent: false,
};

export async function getAccess(
  request: Request,
  courseId: number
): Promise<Access> {
  const userId = await getCurrentUserId(request);
  if (!userId) return SIGNED_OUT;
  return resolveAccess(db, userId, courseId, await resolveCountry(request));
}

/**
 * getAccess without the request: the caller supplies who is signed in and the
 * country they're in. Takes the database first so tests can hand in their own.
 */
export function resolveAccess(
  database: Db,
  userId: number,
  courseId: number,
  currentCountry: string | null
): Access {
  const user = getUserById(database, userId);
  if (!user) return SIGNED_OUT;

  const course = getCourseById(database, courseId);
  const isAdmin = user.role === UserRole.Admin;
  const isOwningInstructor = course?.instructorId === userId;
  const isStaff = isAdmin || isOwningInstructor;
  const enrolled = isUserEnrolled(database, userId, courseId);

  // PPP only restricts students who bought at a discount — staff are exempt.
  let ppp = {
    blocked: false,
    blockedCountry: null as string | null,
    purchaseCountry: null as string | null,
  };

  if (enrolled && !isStaff && course) {
    const purchase = findPurchase(database, userId, courseId);
    ppp = checkPppAccess(
      course.price,
      course.pppEnabled,
      purchase?.country ?? null,
      currentCountry
    );
  }

  return {
    userId,
    user,
    isAdmin,
    isOwningInstructor,
    isStaff,
    enrolled,
    pppBlocked: ppp.blocked,
    pppBlockedCountry: ppp.blockedCountry,
    pppPurchaseCountry: ppp.purchaseCountry,
    canViewContent: isStaff || (enrolled && !ppp.blocked),
  };
}

/**
 * Throws 401 unless someone is signed in. Returns their user id.
 */
export async function requireUserId(request: Request): Promise<number> {
  const userId = await getCurrentUserId(request);
  if (!userId) {
    throw data("Select a user from the DevUI panel.", { status: 401 });
  }
  return userId;
}

/**
 * Throws 401 when signed out, 403 when the user can't see the course's content.
 * Use in actions — loader guards don't protect actions.
 */
export async function requireContentAccess(
  request: Request,
  courseId: number
): Promise<Access> {
  const access = await getAccess(request, courseId);

  if (!access.userId) {
    throw data("Select a user from the DevUI panel.", { status: 401 });
  }

  if (!access.canViewContent) {
    throw data("You must be enrolled in this course.", { status: 403 });
  }

  return access;
}

export type LessonContentAccess =
  | { ok: true; access: Access }
  | { ok: false; status: 401 | 403 | 404; message: string };

/**
 * May this user act on this Lesson's content (Bookmark it, write a Note on it)?
 * 401 when signed out, 403 without content access, 404 when the Lesson isn't
 * in the course, so access to one course can't reach another course's Lessons.
 */
export function checkLessonContentAccess(
  database: Db,
  userId: number | null,
  courseId: number,
  lessonId: number,
  currentCountry: string | null
): LessonContentAccess {
  if (!userId) {
    return {
      ok: false,
      status: 401,
      message: "Select a user from the DevUI panel.",
    };
  }

  const access = resolveAccess(database, userId, courseId, currentCountry);
  if (!access.userId) {
    return {
      ok: false,
      status: 401,
      message: "Select a user from the DevUI panel.",
    };
  }
  if (!access.canViewContent) {
    return {
      ok: false,
      status: 403,
      message: "You must be enrolled in this course.",
    };
  }

  const inCourse = database
    .select({ id: lessons.id })
    .from(lessons)
    .innerJoin(modules, eq(modules.id, lessons.moduleId))
    .where(and(eq(lessons.id, lessonId), eq(modules.courseId, courseId)))
    .get();
  if (!inCourse) {
    return {
      ok: false,
      status: 404,
      message: "Lesson not found in this course",
    };
  }

  return { ok: true, access };
}

/**
 * Throws the checkLessonContentAccess failure as a response. Use in actions
 * that change a Lesson's per-Student data: loader guards don't protect actions.
 */
export async function requireLessonContentAccess(
  request: Request,
  courseId: number,
  lessonId: number
): Promise<Access> {
  const result = checkLessonContentAccess(
    db,
    await getCurrentUserId(request),
    courseId,
    lessonId,
    await resolveCountry(request)
  );
  if (!result.ok) throw data(result.message, { status: result.status });
  return result.access;
}

/**
 * Throws unless the user is the course's own instructor, or an admin.
 */
export async function requireStaff(
  request: Request,
  courseId: number
): Promise<Access> {
  const access = await getAccess(request, courseId);

  if (!access.userId) {
    throw data("Select a user from the DevUI panel.", { status: 401 });
  }

  if (!access.isStaff) {
    throw data("Only this course's instructor can do that.", { status: 403 });
  }

  return access;
}

/**
 * Throws unless the user is an instructor or an admin, without tying them to a
 * particular course — for pages that span all of someone's courses.
 */
export async function requireInstructorOrAdmin(request: Request) {
  const userId = await requireUserId(request);
  const user = getUserById(db, userId);

  if (
    !user ||
    (user.role !== UserRole.Instructor && user.role !== UserRole.Admin)
  ) {
    throw data("Only instructors can access this page.", { status: 403 });
  }

  return { userId, user, isAdmin: user.role === UserRole.Admin };
}
