# Refundable counts all watching and completion, across every Purchase

A refunded Buyer may buy the same course again, and the new Purchase gets its own Refund Window, but the watching and completion limits that decide whether it is Refundable count everything the user has ever watched or completed in that course, not just since the latest Purchase. That is what stops a buy, watch, refund loop without a separate "no second Refund" rule, and it falls out of keeping progress per user rather than per Purchase (ADR-0002).

## Consequences

- Do not "fix" the watched-time or completed-lessons queries in `app/lib/refunds.server.ts` to filter by Purchase date: scoping them to the latest Purchase reopens the loop.
- A Buyer who was refunded and bought again can make another Refund Request, but only within whatever is left of those limits.
