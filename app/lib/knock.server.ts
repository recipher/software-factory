import Knock from "@knocklabs/node";

/**
 * The signing key as PEM. Accepts it base64-encoded on one line (easy to paste
 * into a secret store) or as raw PEM.
 */
export function decodeSigningKey(value: string | undefined) {
  if (!value) return undefined;
  if (value.startsWith("-----BEGIN")) return value;
  return Buffer.from(value, "base64").toString("utf8");
}

/**
 * The only Knock client in Cadence, or null when `KNOCK_API_KEY` is unset (a
 * fresh clone, CI). Only the notifications module may use it. In tests it is
 * always the fake from `~/test/knock`.
 */
export const knock: Knock | null = process.env.KNOCK_API_KEY
  ? new Knock({ apiKey: process.env.KNOCK_API_KEY })
  : null;

/** The key that signs user tokens for the Inbox, as PEM. */
export const knockSigningKey = decodeSigningKey(process.env.KNOCK_SIGNING_KEY);
