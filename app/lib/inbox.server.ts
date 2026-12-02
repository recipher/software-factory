import { signUserToken } from "@knocklabs/node";
import { decodeSigningKey } from "~/lib/knock.server";

/** What the browser needs to open a user's Inbox. */
export interface InboxConfig {
  userId: string;
  /** A 1-hour RS256 user token (Knock enhanced security). */
  token: string;
  publicApiKey: string;
  feedChannelId: string;
}

const TOKEN_LIFETIME_SECONDS = 60 * 60;

let warnedIncomplete = false;

/**
 * The Inbox variables, read at call time, or null (with one warning per
 * process) when any is missing. Without them the app runs with no bell.
 */
function readConfig() {
  const publicApiKey = process.env.KNOCK_PUBLIC_API_KEY;
  const feedChannelId = process.env.KNOCK_FEED_CHANNEL_ID;
  const signingKey = decodeSigningKey(process.env.KNOCK_SIGNING_KEY);

  if (publicApiKey && feedChannelId && signingKey) {
    return { publicApiKey, feedChannelId, signingKey };
  }

  if (!warnedIncomplete) {
    warnedIncomplete = true;
    const missing = Object.entries({
      KNOCK_PUBLIC_API_KEY: publicApiKey,
      KNOCK_FEED_CHANNEL_ID: feedChannelId,
      KNOCK_SIGNING_KEY: signingKey,
    })
      .filter(([, value]) => !value)
      .map(([name]) => name);
    console.warn(
      `[inbox] ${missing.join(", ")} not set, so the Inbox is hidden.`
    );
  }
  return null;
}

/**
 * The Inbox config for a signed-in user, with a fresh token, or null when the
 * Inbox is off. A signing key Knock can't use is logged and turns the Inbox
 * off, rather than breaking every page.
 */
export async function getInboxConfig(
  userId: number
): Promise<InboxConfig | null> {
  const config = readConfig();
  if (!config) return null;

  try {
    const token = await signUserToken(String(userId), {
      signingKey: config.signingKey,
      expiresInSeconds: TOKEN_LIFETIME_SECONDS,
    });
    return {
      userId: String(userId),
      token,
      publicApiKey: config.publicApiKey,
      feedChannelId: config.feedChannelId,
    };
  } catch (error) {
    console.error("[inbox] Could not sign a Knock user token:", error);
    return null;
  }
}
