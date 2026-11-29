# A Refund deletes the Enrollment and keeps progress

Approving a Refund Request on a single Purchase deletes the Buyer's Enrollment in that course, but keeps their lesson progress, quiz attempts and watch history. A refunded Buyer isn't a Learner any more, so dropping the Enrollment removes them from access checks, student lists and enrollment counts with no extra code; progress belongs to the user rather than to a Purchase, so if they buy again they pick up where they left off, and the record of what they watched survives as evidence for the decision.

## Considered Options

- **Mark the Enrollment revoked instead of deleting it.** Rejected: every access check, student list and analytics query would have to learn to skip revoked rows, and missing one leaks access.
- **Delete progress along with the Enrollment.** Rejected: it destroys the evidence an Admin decided on, and it would reset the watching and completion counts that limit repeat Refunds (ADR-0003).

## Consequences

- The deleted Enrollment's `enrolledAt` and `completedAt` are lost. Anything that needs "when did this person first enrol" or "did they ever complete" must not rely on `enrollments` alone.
- Progress can exist for a user with no Enrollment; code reading progress must not assume one exists.
