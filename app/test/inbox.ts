import { generateKeyPairSync, verify } from "node:crypto";
import { vi } from "vitest";
import { setCurrentUserId } from "~/lib/session";

/**
 * Sets the three Inbox variables to working test values, with a throwaway
 * RS256 key, and returns the key pair so a test can verify the tokens.
 * Undo with `vi.unstubAllEnvs()`.
 */
export function stubInboxConfig() {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
    publicKeyEncoding: { type: "spki", format: "pem" },
  });
  vi.stubEnv("KNOCK_PUBLIC_API_KEY", "pk_test_public");
  vi.stubEnv("KNOCK_FEED_CHANNEL_ID", "00000000-0000-4000-8000-000000000001");
  // Base64 on one line, as it is pasted into a secret store.
  vi.stubEnv("KNOCK_SIGNING_KEY", Buffer.from(privateKey).toString("base64"));
  return { privateKey, publicKey };
}

/**
 * The `sub` of an RS256 token, after checking its signature against
 * `publicKey` and that it has not expired.
 */
export function tokenSubject(token: string, publicKey: string) {
  const [header, payload, signature] = token.split(".");
  if (!header || !payload || !signature) throw new Error("Not a JWT");
  const valid = verify(
    "RSA-SHA256",
    Buffer.from(`${header}.${payload}`),
    publicKey,
    Buffer.from(signature, "base64url")
  );
  if (!valid) throw new Error("Bad signature");
  const claims = JSON.parse(Buffer.from(payload, "base64url").toString()) as {
    sub: string;
    exp: number;
  };
  if (claims.exp * 1000 <= Date.now()) throw new Error("Expired");
  return claims.sub;
}

export async function signedInAs(userId: number, url = "http://localhost/") {
  const cookie = await setCurrentUserId(new Request(url), userId);
  return new Request(url, { headers: { Cookie: cookie.split(";")[0] ?? "" } });
}

export function signedOut(url = "http://localhost/") {
  return new Request(url);
}
