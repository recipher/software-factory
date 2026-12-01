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

// The missing-config warning is logged once per server process, so each test
// loads the route afresh.
let loader: typeof import("./layout.app").loader;

let userId: number;

beforeEach(async () => {
  testDb = createTestDb();
  userId = seedBaseData(testDb).user.id;
  vi.resetModules();
  ({ loader } = await import("./layout.app"));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function load(request: Request) {
  return loader({ request, params: {}, context: {} } as Parameters<
    typeof loader
  >[0]);
}

describe("layout loader: Inbox config", () => {
  it("gives a signed-in user a token and config for their own id", async () => {
    const { publicKey } = stubInboxConfig();

    const { inboxConfig } = await load(await signedInAs(userId));

    expect(inboxConfig).toEqual({
      userId: String(userId),
      token: expect.any(String),
      publicApiKey: "pk_test_public",
      feedChannelId: "00000000-0000-4000-8000-000000000001",
    });
    expect(tokenSubject(inboxConfig?.token ?? "", publicKey)).toBe(String(userId));
  });

  it("gives a signed-out request no config", async () => {
    stubInboxConfig();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const { inboxConfig } = await load(signedOut());

    expect(inboxConfig).toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });

  it.each(["KNOCK_PUBLIC_API_KEY", "KNOCK_FEED_CHANNEL_ID", "KNOCK_SIGNING_KEY"])(
    "gives no config and warns once when %s is missing",
    async (name) => {
      stubInboxConfig();
      vi.stubEnv(name, "");
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

      const first = await load(await signedInAs(userId));
      const second = await load(await signedInAs(userId));

      expect(first.inboxConfig).toBeNull();
      expect(second.inboxConfig).toBeNull();
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0]?.[0])).toContain(name);
    }
  );
});
