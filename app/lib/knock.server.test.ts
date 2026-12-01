import { afterEach, describe, expect, it, vi } from "vitest";
import { knock } from "./knock.server";
import { fakeKnockClient } from "~/test/knock";

// The real module, not the global fake: these tests build no network calls.
async function loadRealKnockModule() {
  vi.resetModules();
  return vi.importActual<typeof import("./knock.server")>("./knock.server");
}

const PEM =
  "-----BEGIN PRIVATE KEY-----\nMIIBVQIBADANBgkqhkiG9w0BAQEFAASC\n-----END PRIVATE KEY-----\n";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the Knock client", () => {
  it("is null when KNOCK_API_KEY is unset", async () => {
    vi.stubEnv("KNOCK_API_KEY", "");

    const { knock } = await loadRealKnockModule();

    expect(knock).toBeNull();
  });

  it("is built when KNOCK_API_KEY is set", async () => {
    vi.stubEnv("KNOCK_API_KEY", "sk_test_not_a_real_key");

    const { knock } = await loadRealKnockModule();

    expect(knock).not.toBeNull();
  });
});

describe("in tests", () => {
  it("is always the fake, whatever KNOCK_API_KEY is", () => {
    expect(knock).toBe(fakeKnockClient());
  });
});

describe("decodeSigningKey", () => {
  it("decodes a base64-encoded PEM", async () => {
    const { decodeSigningKey } = await loadRealKnockModule();

    expect(decodeSigningKey(Buffer.from(PEM).toString("base64"))).toBe(PEM);
  });

  it("leaves a raw PEM as it is", async () => {
    const { decodeSigningKey } = await loadRealKnockModule();

    expect(decodeSigningKey(PEM)).toBe(PEM);
  });

  it("gives undefined when there is no key", async () => {
    const { decodeSigningKey } = await loadRealKnockModule();

    expect(decodeSigningKey(undefined)).toBeUndefined();
    expect(decodeSigningKey("")).toBeUndefined();
  });
});
