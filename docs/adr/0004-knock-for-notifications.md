# Knock for Notifications

Cadence's in-app Notifications run on Knock's hosted service, on its free tier, with one Knock workflow per Notification type, named after the type (`new-question`, `refund-request-approved`, …). We build the inbox UI ourselves on Knock's headless hooks. Knock was the only shortlisted service whose free tier holds the whole catalogue without bending it: no cap on workflows, a feed kept forever, a seen state separate from read, and email can be added later as a step on the same workflows. The price is signing short-lived RS256 user tokens on the server and refreshing them, including when DevUI switches users.

## Considered Options

- **Novu Cloud** has the simplest identity (an HMAC hash that never expires), but its free tier allows at most 5 workflows against our 7 types. Fitting under the cap would mean merging types into shared workflows because of a vendor limit. It also keeps activity logs for only 24 hours.
- **Courier**'s routing suits adding email later, but sends made with Test keys count toward the free quota, so development and CI traffic would use it up. Its retention isn't documented, and we would have to write token refresh ourselves.
