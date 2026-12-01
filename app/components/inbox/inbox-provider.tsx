import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  KnockFeedProvider,
  KnockProvider,
  useKnockFeed,
} from "@knocklabs/react";
import type { FeedClientOptions } from "@knocklabs/client";
import { z } from "zod";
import type { InboxConfig } from "~/lib/inbox.server";

/**
 * Connects the signed-in shell to the user's Inbox, which Knock keeps as an
 * in-app feed. Key it on `config.userId`, so a DevUI user switch remounts it
 * with the new user's Inbox, and unmount it on sign-out.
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
      <KnockFeedProvider
        feedId={config.feedChannelId}
        defaultFeedOptions={FEED_OPTIONS}
      >
        <LoadInbox />
        {children}
      </KnockFeedProvider>
    </KnockProvider>
  );
}

/** What `/api/knock-token` returns. */
const tokenResponse = z.object({ token: z.string() });

/** A fresh token for whoever is signed in now, or nothing if that fails. */
async function refreshToken() {
  try {
    const response = await fetch("/api/knock-token");
    if (!response.ok) return;
    const body = tokenResponse.safeParse(await response.json());
    if (body.success) return body.data.token;
  } catch (error) {
    console.error("[inbox] Could not refresh the Knock user token:", error);
  }
}

/**
 * Marking read in one tab makes Knock post to a BroadcastChannel; with this
 * flag the other tabs listen and refetch, so their badge and Inbox update.
 * New Notifications arrive live over Knock's socket (`new-message`) by default.
 */
const FEED_OPTIONS: FeedClientOptions = {
  __experimentalCrossBrowserUpdates: true,
};

const UNREAD_FEED_OPTIONS: FeedClientOptions = {
  ...FEED_OPTIONS,
  status: "unread",
};

/**
 * Narrows the Inbox to unread Notifications for `children`, loaded by Knock
 * with its `status: "unread"` filter, so the Unread tab lists every unread
 * Notification rather than the unread ones on the first page of all of them.
 * Must sit inside `InboxProvider`.
 *
 * Mark Notifications read through the whole Inbox's feed client, outside
 * this. Knock broadcasts the change to every feed client of the user, in this
 * browser tab too, and this one refetches without them.
 */
export function UnreadInbox({ children }: { children: ReactNode }) {
  const { feedClient } = useKnockFeed();
  return (
    <KnockFeedProvider
      feedId={feedClient.feedId}
      defaultFeedOptions={UNREAD_FEED_OPTIONS}
    >
      <LoadInbox />
      {children}
    </KnockFeedProvider>
  );
}

/**
 * KnockFeedProvider listens for new Notifications but doesn't load any, so
 * load the Inbox on mount. Knock drops the socket while the tab is hidden
 * (`disconnectOnPageHidden`, on by default) and reconnects when it's visible
 * again, but doesn't refetch what arrived meanwhile, so reload then too.
 */
function LoadInbox() {
  const { feedClient } = useKnockFeed();
  useEffect(() => {
    void feedClient.fetch();

    function catchUp() {
      if (document.visibilityState === "visible") void feedClient.fetch();
    }
    document.addEventListener("visibilitychange", catchUp);
    return () => document.removeEventListener("visibilitychange", catchUp);
  }, [feedClient]);
  return null;
}
