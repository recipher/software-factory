import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  KnockFeedProvider,
  KnockProvider,
  useKnockFeed,
} from "@knocklabs/react";
import type { InboxConfig } from "~/lib/inbox.server";

/**
 * Connects the signed-in shell to the user's Knock feed. Key it on
 * `config.userId`, so a DevUI user switch remounts it with the new user's
 * feed, and unmount it on sign-out.
 */
export function InboxProvider({
  config,
  children,
}: {
  config: InboxConfig;
  children: ReactNode;
}) {
  // The layout loader signs a new token on every revalidation (after every
  // action). Keep the first one: a changed token would make Knock
  // re-authenticate and reconnect. `refreshToken` takes over before expiry.
  const [userToken] = useState(config.token);
  const user = useMemo(() => ({ id: config.userId }), [config.userId]);

  return (
    <KnockProvider
      apiKey={config.publicApiKey}
      user={user}
      // Users are identified inline on each trigger, from the server.
      identificationStrategy="skip"
      userToken={userToken}
      onUserTokenExpiring={refreshToken}
    >
      <KnockFeedProvider feedId={config.feedChannelId}>
        <FetchFeed />
        {children}
      </KnockFeedProvider>
    </KnockProvider>
  );
}

/** A fresh token for whoever is signed in now, or nothing if that fails. */
async function refreshToken() {
  try {
    const response = await fetch("/api/knock-token");
    if (!response.ok) return;
    const body: unknown = await response.json();
    if (
      typeof body === "object" &&
      body !== null &&
      "token" in body &&
      typeof body.token === "string"
    ) {
      return body.token;
    }
  } catch (error) {
    console.error("[inbox] Could not refresh the Knock user token:", error);
  }
}

/** KnockFeedProvider listens for new Notifications but doesn't load any. */
function FetchFeed() {
  const { feedClient } = useKnockFeed();
  useEffect(() => {
    void feedClient.fetch();
  }, [feedClient]);
  return null;
}
