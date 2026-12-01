import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createTestDb, seedBaseData } from "~/test/setup";
import {
  signedInAs,
  signedOut,
  stubInboxConfig,
  tokenSubject,
} from "~/test/inbox";

let testDb: ReturnType<typeof createTestDb>;

vi.mock("~/db", () => ({
  get db() {
    return testDb;
  },
}));

import { loader } from "./api.knock-token";

let learnerId: number;
let instructorId: number;

beforeEach(() => {
  testDb = createTestDb();
  const base = seedBaseData(testDb);
  learnerId = base.user.id;
  instructorId = base.instructor.id;
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function refresh(request: Request) {
  return loader({ request, params: {}, context: {} } as Parameters<
    typeof loader
  >[0]);
}

describe("api/knock-token", () => {
  it("signs a fresh token for whoever is in the session now", async () => {
    const { publicKey } = stubInboxConfig();

    const asLearner = await refresh(await signedInAs(learnerId));
    // A DevUI switch changes the session; the next refresh follows it.
    const asInstructor = await refresh(await signedInAs(instructorId));

    expect(tokenSubject(asLearner.token, publicKey)).toBe(String(learnerId));
    expect(tokenSubject(asInstructor.token, publicKey)).toBe(
      String(instructorId)
    );
  });

  it("refuses a signed-out request", async () => {
    stubInboxConfig();

    await expect(refresh(signedOut())).rejects.toMatchObject({
      init: { status: 401 },
    });
  });

  it("refuses when the Inbox is not configured", async () => {
    stubInboxConfig();
    vi.stubEnv("KNOCK_SIGNING_KEY", "");
    vi.spyOn(console, "warn").mockImplementation(() => {});

    await expect(refresh(await signedInAs(learnerId))).rejects.toMatchObject({
      init: { status: 404 },
    });
  });
});
