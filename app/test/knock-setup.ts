// Registered in vitest.config.ts `setupFiles`, so it runs before every test
// file: the Knock client is always the fake in `~/test/knock`.
import { beforeEach, vi } from "vitest";
import { resetKnockFake } from "~/test/knock";

vi.mock("~/lib/knock.server", async (importOriginal) => {
  const { fakeKnockClient } = await import("~/test/knock");
  const original = await importOriginal<typeof import("~/lib/knock.server")>();
  return {
    ...original,
    get knock() {
      return fakeKnockClient();
    },
  };
});

beforeEach(() => {
  resetKnockFake();
});
