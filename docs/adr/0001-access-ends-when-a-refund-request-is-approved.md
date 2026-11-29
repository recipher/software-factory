# Access ends when a Refund Request is Approved

A Buyer keeps full access to a course while their Refund Request is Requested, and loses it the moment an Admin approves it — not when they ask, and not when the money is confirmed as sent. Tying access to the money would mean nobody ever loses access while there is no tracking of the Refund after approval, and would leave access hanging on a payment provider's timing even once there is; cutting access at the ask would punish Buyers whose Refund Requests are later Declined.

## Consequences

- If we later track Refunds whose money couldn't be sent, the Buyer has already lost access by then. Restoring it would be a new decision, not a bug.
- Because a Buyer can keep watching while their Refund Request is Requested, a Purchase that was Refundable when they asked may not be by the time an Admin looks. The Admin should see live progress and a warning, but the warning does not block approval.
