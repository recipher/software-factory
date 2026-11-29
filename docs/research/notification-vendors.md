# Hosted notification services for Cadence's in-app inbox

Research for [#15](https://github.com/recipher/software-factory/issues/15), part of map [#14](https://github.com/recipher/software-factory/issues/14).

**Checked:** 2026-11-29. Sources are the vendors' own pricing pages, docs, READMEs in their official GitHub repos, and the npm registry. Pricing and free tiers change often, so check them again before signing up.

**Question:** Which hosted services with a free tier can back a **Notification** inbox in Cadence (React Router 8 + SQLite)? We build the UI ourselves with shadcn/Tailwind, so we need a headless feed API or React hooks. Email has to be possible later on the same workflows.

> **"SuppleNow":** I found no product with this name (web search, 2026-11-29). It is most likely **SuprSend**, an in-app and multi-channel notification service of the same kind, so SuprSend is assessed in its place. If "SuppleNow" is a different product, this entry needs redoing.

## Summary table

| | Knock | Novu Cloud | Courier | SuprSend | MagicBell | Stream Feeds |
|---|---|---|---|---|---|---|
| Free volume | 10k messages/mo | 10k workflow runs/mo, **max 5 workflows** | 10k sends/mo (Test sends count) | 10k notifications/mo | **1k deliveries/mo** | 5k activities, 125k API calls/mo; Maker eligibility |
| Users/MAU cap | None stated (unlimited profiles) | Unlimited subscribers | None stated | None stated | Unlimited users | None stated |
| Retention | Feed: unlimited; logs: 30 days | Activity feed: 24 h | Not stated | Logs: 30 days | Not stated | Not stated |
| Headless React | `@knocklabs/react` hooks + `@knocklabs/client` | `@novu/react` hooks | `useCourier()` in `@trycourier/courier-react` | `@suprsend/react` headless hooks | `magicbell-js` user client + realtime (no current React hooks package documented) | `@stream-io/feeds-react-sdk` |
| States | seen, read, interacted, archived (+ un-) | read, unread, archive | read, unread, opened, clicked, archived (+ un-) | seen, read, archive | read, unread, archive (no "seen" documented) | seen, read |
| Real-time | WebSocket | Real-time events (WebSocket) | Real-time connection (`listenForUpdates`) | Socket | WebSocket | WebSocket |
| Email later on same workflow | Yes (workflow channel steps) | Yes (all channels on free) | Yes (routing: inbox + email) | Yes | Yes (broadcast email override) | **No email channel** |
| Client auth | RS256 JWT (`signUserToken`), "enhanced security mode" | HMAC-SHA256 `subscriberHash` | JWT from `auth.issueToken` with scopes | ES256 JWT | HS256 user JWT | User token signed with API secret |
| Separate dev env | Yes, dev → prod promote | Yes, Dev + Prod, publish | Yes, Test + Production keys | "Multiple environments" | 1 project on free; environments not documented | Not stated |

## Per vendor

### Knock

- **Free tier:** 10,000 messages/month, 30-day log retention, **unlimited feed retention**, unlimited profiles, workflows, environments and team members. Knock "doesn't hard cap your messages" and contacts you about billing if you go over. Knock branding cannot be removed on free. ([pricing](https://knock.app/pricing))
- **Headless feed:** `@knocklabs/react` provides `KnockProvider`, `useKnockClient()`, `useNotifications(knockClient, channelId)` and `useNotificationStore(feedClient)`, which return `items` and `metadata` (`unseen_count`, `unread_count`). ([headless feed](https://docs.knock.app/in-app-ui/react/headless/feed))
- **State:** each feed item has `seen_at`, `read_at`, `link_clicked_at` and `archived_at`, and archived items are left out of the feed by default ([API overview](https://docs.knock.app/in-app-ui/api-overview)). The client has `markAsSeen/Read/Archived` and `markAsUnseen/Unread/Unarchived` ([knocklabs/javascript client README](https://github.com/knocklabs/javascript/tree/main/packages/client)).
- **Real-time:** a WebSocket `new-message` event carries updated badge counts. The docs say events "might be throttled", and the CSP may need to allow WebSockets ([API overview](https://docs.knock.app/in-app-ui/api-overview)). The client can disconnect sockets in inactive tabs (`auto_manage_socket_connection`).
- **Email later:** a workflow adds channel steps. Supported email providers include SES, Resend, SendGrid and Postmark ([email overview](https://docs.knock.app/integrations/email/overview)).
- **Identity:** the recipient ID is our user ID. Users can be identified inline in the trigger (a full `Recipient` object is upserted before the run) or ahead of time ([trigger API](https://docs.knock.app/send-notifications/triggering-workflows/api)). In the browser, the public key alone "can act as any user" until **enhanced security mode** is turned on. After that, the client needs an RS256 JWT with a `sub` claim, signed on the server by `signUserToken` from `@knocklabs/node` (default expiry 3600 s, `KNOCK_SIGNING_KEY`), and refreshed via `onUserTokenExpiring` ([security](https://docs.knock.app/in-app-ui/security-and-authentication)).
- **Environments:** development and production, each with its own API keys and data. Changes are committed in dev and promoted to prod ([environments](https://docs.knock.app/concepts/environments)).
- **Node SDK:** `@knocklabs/node` v1.41.1 (npm, 2026-11-10). It is Stainless-generated, with typed errors and 2 automatic retries ([README](https://github.com/knocklabs/knock-node)):

  ```ts
  import Knock from "@knocklabs/node";
  const knock = new Knock(); // reads KNOCK_API_KEY
  await knock.workflows.trigger("refund-request-decided", {
    recipients: [{ id: String(buyer.id), name: buyer.name, email: buyer.email }],
    data: { courseTitle },
  }); // optional Idempotency-Key header, retried within 24h
  ```

### Novu Cloud

- **Free tier:** 10,000 workflow runs/month, **up to 5 workflows**, 2 environments (Dev, Prod), **24-hour activity-feed retention**, 3 team members, unlimited subscribers, 60 events/s. Email, in-app, SMS, chat and push are all included. Removing Novu branding needs a paid plan ([pricing](https://novu.co/pricing)). On free, the branding shows in the Inbox UI and in emails ([prepare for production](https://docs.novu.co/platform/inbox/prepare-for-production)).
- **Headless feed:** `@novu/react` (v3.21.0) has `useNotifications` (pagination with `hasMore`/`fetchMore`, real-time updates), `useCounts` (unread/unseen/total) and `useNovu`. The client has `novu.notifications.read()/archive()`, and marking unread is also documented. Manual events include `notifications.notification_received` and `notifications.unread_count_changed` ([headless mode](https://docs.novu.co/platform/inbox/headless-mode)). The page does not document seen or snooze actions.
- **Email later:** the same workflow can include an email step. All channels are available on free.
- **Identity:** `subscriberId` is our stable user ID. Subscribers are created and updated inline on every trigger ("Novu upserts subscriber details on every trigger") or created ahead of time ([subscribers](https://docs.novu.co/platform/concepts/subscribers)). For security, turn on **HMAC** for the In-App integration and pass `subscriberHash = HMAC-SHA256(secretKey, subscriberId)` (hex), computed on the server ([prepare for production](https://docs.novu.co/platform/inbox/prepare-for-production)). The hash never expires, so no token refresh is needed.
- **Environments:** Development (editable) and Production (view-only for workflows), with separate secret keys. Changes are published per workflow ([environments](https://docs.novu.co/platform/concepts/environments)).
- **Node SDK:** `@novu/api` v3.21.0 ([TypeScript SDK](https://docs.novu.co/platform/sdks/server/typescript)):

  ```ts
  import { Novu } from "@novu/api";
  const novu = new Novu({ secretKey: process.env.NOVU_SECRET_KEY });
  await novu.trigger({
    workflowId: "refund-request-decided",
    to: { subscriberId: String(buyer.id), email: buyer.email, firstName: buyer.name },
    payload: { courseTitle },
  });
  ```
- **Caveat:** 5 workflows is tight if each kind of Notification in the catalogue becomes its own workflow.

### Courier

- **Free (Developer):** 10,000 sends/month. Retention, users and environment counts are not on the pricing page ([pricing](https://www.courier.com/pricing)). A multi-channel template counts as one send. Inbox has no separate fee. **Sends made with Test keys count the same as Production** ([billing](https://www.courier.com/docs/workspaces/billing)).
- **Headless feed:** `@trycourier/courier-react` v9 (React 18+) has `useCourier()`, which returns `{ auth, inbox, toast, preferences }`. It is meant for building "your own UI". Nothing loads on its own: you call `registerFeeds(defaultFeeds())`, `listenForUpdates()`, then `load()` ([React SDK](https://www.courier.com/docs/platform/inbox/web/react-sdk)). Actions are `readMessage`, `unreadMessage`, `openMessage`, `archiveMessage`, `unarchiveMessage`, `readAllMessages` and `fetchNextPageOfMessages`. Feeds and tabs are keyed by `datasetId`, with unread counts per tab ([custom inbox](https://www.courier.com/docs/in-app/build-a-custom-inbox)).
- **Email later:** add `inbox` and email to a message's routing. Opening the email can mark the inbox copy read (needs open tracking) ([inbox overview](https://www.courier.com/docs/platform/inbox/inbox-overview)).
- **Identity:** the server mints a JWT via `POST /auth/issue-token` with scopes `user_id:<id> inbox:read:messages inbox:write:events`, and the client calls `signIn({ userId, jwt })`. Without `expires_in` the token **never expires**, and the SDK does not refresh tokens on its own ([authentication](https://www.courier.com/docs/platform/inbox/authentication)). Profiles are set with `profiles.create`.
- **Environments:** "A workspace has several environments and each has its own keys… Start with Test" ([llms.txt](https://www.courier.com/docs/llms.txt)).
- **Node SDK:** `@trycourier/courier` (Node 20+), which reads `COURIER_API_KEY` ([README](https://github.com/trycourier/courier-node)). It has `client.send.message({ message: { to: { user_id }, template | content } })` and `client.auth.issueToken({ scope, expires_in })`.

### SuprSend (assessed in place of "SuppleNow")

- **Free:** 10,000 notifications/month, 30-day log retention, "Multiple Environments", unlimited channels. On free, the **in-app feed carries SuprSend branding**. These are not on free: batching/digest, user preferences, i18n, multi-tenant, webhooks, provider fallback and email support ([pricing](https://www.suprsend.com/pricing)).
- **Headless feed:** `@suprsend/react` has headless `useFeedClient`, `useFeedData` and `useFeed`, plus `markAsSeen`, `markAsRead` and archive. The socket keeps the state live ([headless feed](https://docs.suprsend.com/docs/react-sdk-headless-feed)). The older `@suprsend/react-inbox` is deprecated on npm ([inbox-react](https://docs.suprsend.com/docs/inbox-react)).
- **Identity:** ES256 JWT with `entity_type: "subscriber"`, `entity_id`, `scope.tenant_id`, `iat` and `exp`, signed on the server with a key generated in the dashboard. The client refreshes via `refreshUserToken` ([client authentication](https://docs.suprsend.com/docs/client-authentication)).
- **Node SDK:** `@suprsend/node-sdk` uses `new Suprsend(workspace_key, workspace_secret)`, then `workflows.trigger(new WorkflowTriggerRequest(body))`. It takes up to 100 recipients per trigger, which can be identified inline ([README](https://github.com/suprsend/suprsend-node-sdk)).
- **Why it isn't shortlisted:** it does everything needed, but free puts branding in the feed and leaves out digest and preferences. For our needs it has no advantage over Knock or Novu.

### MagicBell

- **Free (Builder):** **1,000 deliveries/month**, unlimited users, **1 project**, all integrations. Retention is not stated ([pricing](https://www.magicbell.com/pricing)).
- **Headless:** `magicbell-js` v2 (npm 2026-11-26) has a `user-client` (`listNotifications`, `markNotificationRead/Unread`, `archiveNotification`, `markAllNotificationsRead`) and a `realtime` WebSocket client with `listen()`. The docs do not list a "seen" method ([magicbell-js](https://www.magicbell.com/docs/libraries/magicbell-js)). The documented React package `@magicbell/react` is component-based ([React docs](https://www.magicbell.com/docs/libraries/magicbell-react)). `@magicbell/react-headless` is still on npm (v5.5.1), but the current docs do not mention it.
- **Identity:** HS256 user JWT signed with the project secret, with claims `user_external_id` and/or `user_email` and `api_key` ([user JWT](https://www.magicbell.com/docs/api/authentication/user)).
- **Server:** `magicbell-js/project-client` `broadcasts.createBroadcast({ title, content, recipients })`, with per-channel overrides for in-app and email ([broadcast](https://www.magicbell.com/docs/primitive/broadcast)). There are no workflow or template steps like the other vendors have.
- **Why it isn't shortlisted:** it has 10x less free volume, one project (no separate dev environment is documented), and no React hooks.

### Stream Activity Feeds (v3)

- **Free (Build):** 5,000 activities and 125,000 API calls/month. Free only for "less than 5 team members and less than $10k in monthly revenue". The first paid tier is $499/mo, billed annually ([pricing](https://getstream.io/activity-feeds/pricing/)).
- **Feed:** a `notification` feed group with aggregation, `track_seen`/`track_read`, `markActivity({ mark_all_read | mark_seen … })`, and real-time WebSocket events. **Unread/unseen counts never go above 100** ([notification feeds](https://getstream.io/activity-feeds/docs/node/notification-feeds/)). React: `@stream-io/feeds-react-sdk` (`useFeedActivities`). Server: `@stream-io/node-sdk` `client.feeds.addActivity(...)` ([Node docs](https://getstream.io/activity-feeds/docs/node/)).
- **Why it isn't shortlisted:** it is a feed database, not a notification workflow engine. There is **no email channel** on the pricing page or in the feed docs, so "add email later on the same workflow" would mean building it ourselves. The paid tier is also a big jump.

## Shortlist (no pick — that is #17)

### 1. Knock

- **For:** the free tier fits Cadence best. It has unlimited feed retention, unlimited workflows and environments, and a full state model (seen/read/archived/interacted) with headless hooks and a WebSocket. Typed Node SDK with retries and idempotency keys. Proper short-lived signed tokens.
- **Against:** enhanced security needs RS256 JWT signing on the server, plus a token refresh path, which interacts with DevUI user switching: the token has to be re-minted whenever the session's user changes. Branding stays on free (this mostly matters for email, since we build our own feed UI). It doesn't hard-cap messages; going over prompts a billing conversation.

### 2. Novu Cloud

- **For:** the simplest identity of the three. `subscriberHash` is a one-line HMAC with no expiry or refresh, and DevUI switching just means a new hash. Subscribers are upserted inline on each trigger. All channels are on free. Clear Dev → Prod publishing. Good React hooks (`useNotifications`, `useCounts`).
- **Against:** **max 5 workflows on free**, which caps the Notification catalogue unless several kinds share one workflow. 24-hour activity-feed retention makes debugging harder. Novu branding in emails on free (matters once email arrives). The headless docs don't cover a "seen" state.

### 3. Courier

- **For:** a mature multi-channel routing model (inbox + email in one send, and opening the email marks the inbox message read). A real headless `useCourier()` with read/unread/opened/archived. JWT with explicit scopes. Test and Production environments.
- **Against:** Test sends count toward the 10k free quota, so dev and CI usage eats into it. Free-tier retention is undocumented. Tokens never expire unless you set `expires_in`, and nothing refreshes them, so we would write the refresh logic. The custom-UI wiring is more manual (`registerFeeds` → `listenForUpdates` → `load`).

### Trade-offs in one line

Knock gives the most room on free and the richest state model, at the cost of RS256 token signing and refresh. Novu is the easiest to wire (HMAC, inline upsert), but caps us at 5 workflows and 24 h of logs. Courier's routing model suits adding email later, but Test traffic uses the free quota and we have to manage token lifetimes ourselves.
