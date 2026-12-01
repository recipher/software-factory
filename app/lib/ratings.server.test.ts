import { describe, it, expect, beforeEach, vi } from "vitest";
import { createTestDb, seedBaseData } from "~/test/setup";

let testDb: ReturnType<typeof createTestDb>;

vi.mock("~/db", () => ({
  get db() {
    return testDb;
  },
}));

import { rateCourse } from "./ratings.server";

let learnerId: number;
let courseId: number;

beforeEach(() => {
  testDb = createTestDb();
  const base = seedBaseData(testDb);
  learnerId = base.user.id;
  courseId = base.course.id;
});

describe("rateCourse", () => {
  it("inserts a Learner's first rating of a course", () => {
    const result = rateCourse(learnerId, courseId, 4);

    expect(result.outcome).toBe("inserted");
    expect(result.rating).toMatchObject({ userId: learnerId, courseId, rating: 4 });
  });

  it("updates the Learner's existing rating instead of adding another", () => {
    const first = rateCourse(learnerId, courseId, 4);
    const second = rateCourse(learnerId, courseId, 2);

    expect(second.outcome).toBe("updated");
    expect(second.rating).toMatchObject({ id: first.rating.id, rating: 2 });
  });

  it("rejects a rating outside 1 to 5", () => {
    expect(() => rateCourse(learnerId, courseId, 6)).toThrow(
      "Rating must be a whole number between 1 and 5"
    );
  });

  it("rejects a rating for a course that does not exist", () => {
    expect(() => rateCourse(learnerId, 9999, 3)).toThrow("Course not found");
  });
});
