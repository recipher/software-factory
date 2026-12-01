# Cadence

An online course platform where Buyers pay for courses and Learners take them. This glossary currently covers buying a course, getting money back for it, discussing lessons, and telling users about what happened.

## Language

### Buying

**Buyer**:
The user who made a Purchase.
_Avoid_: Customer, purchaser, student

**Learner**:
A user who is enrolled in a course.
_Avoid_: Student, customer

**Purchase**:
A single payment by a Buyer for a course, covering one or more Seats.
_Avoid_: Order, enrollment (for the act of buying)

**Seat**:
One person's place in a course, bought as part of a team Purchase and claimed with a coupon code.
_Avoid_: Licence

**Enrollment**:
A Learner's access to a course. A PPP Block can stop a Learner opening the course for a while without ending their Enrollment.
_Avoid_: Purchase (for the access itself)

**PPP Block**:
A temporary restriction that stops a Learner opening a course they bought at a PPP discount while they are in a different country from the one they bought it in. It ends when they return, and doesn't end their Enrollment: a blocked Learner still has the course and is still notified about it.
_Avoid_: Lost access, revoked access

### Refunds

**Refund**:
The full amount paid for a Purchase, returned to its Buyer, which also ends the access that the Purchase granted. A Refund always covers the whole Purchase.
_Avoid_: Cancellation, cancel a purchase, reversal, chargeback, money back

**Refund Request**:
A Buyer's request for a Refund on a Purchase, which an Admin approves or declines. After a decline the Buyer may make another one while the Purchase is still Refundable, but a Purchase has at most one Requested Refund Request at a time.
_Avoid_: Cancellation, reversal request, chargeback

**Requested**:
The status of a Refund Request that no Admin has decided yet.
_Avoid_: Pending, open, raised

**Approved**:
The status of a Refund Request that an Admin has accepted, so the Refund is given.

**Declined**:
The status of a Refund Request that an Admin has turned down, so no Refund is given.
_Avoid_: Rejected, denied

**Refund Window**:
The period after a Purchase during which a Refund Request can be made.
_Avoid_: Cancel window, cancellation period

**Refundable**:
Describes a Purchase on which a Refund Request can be made: it is inside its Refund Window, its Buyer is still enrolled (unless it is a team Purchase), not too much of the course has been watched or completed, and none of its Seats has been claimed.
_Avoid_: Cancellable, eligible for cancellation, cancellation offer

**Admin**:
The user who approves or declines Refund Requests.
_Avoid_: Our team, someone, the instructor

### Discussion

**Comment**:
A post on a lesson by a Learner or staff, either top-level or a Reply.
_Avoid_: Post, message

**Question**:
A top-level Comment from someone who isn't staff, waiting for the course's Instructor or an Admin to reply.
_Avoid_: Quiz Question (a different thing), query, ticket

**Reply**:
A Comment answering a top-level Comment. Replies are one level deep.
_Avoid_: Response

### Notifications

**Notification**:
A message Cadence sends a user about something that happened that concerns them, shown inside Cadence.
_Avoid_: Alert, message, activity

**Inbox**:
Where a user reads their Notifications inside Cadence, opened from the bell in the sidebar. A Notification is unread until the user opens it or marks all as read.
_Avoid_: Notification Feed, feed, notification centre, activity
