import { data } from "react-router";
import type { Route } from "./+types/api.knock-token";
import { requireUserId } from "~/lib/access.server";
import { getInboxConfig } from "~/lib/inbox.server";

/**
 * A fresh Inbox token for whoever is in the session now. The browser's Knock
 * client calls this shortly before its token expires.
 */
export async function loader({ request }: Route.LoaderArgs) {
  const userId = await requireUserId(request);
  const config = await getInboxConfig(userId);
  if (!config) {
    throw data("The Inbox is not configured.", { status: 404 });
  }
  return { token: config.token };
}
