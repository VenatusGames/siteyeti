---
title: Portal updates and payment reminders
type: capability
status: draft
sources:
  - siteyeti-dashboard/functions/notifications.js
  - siteyeti-dashboard/functions/billing-jobs.js
  - siteyeti-dashboard/functions/billing-core.js
  - siteyeti-dashboard/functions/group-billing.js
  - siteyeti-dashboard/functions/index.js
  - siteyeti-dashboard/functions/stripe-worker.js
last_reviewed: 2026-12-31
---

# Portal updates and payment reminders

## Purpose

Clients can receive messages about visible portal changes and outstanding invoices. The hosted development billing cycle does not send these emails.

## How it works

The portal sends clients a link to the relevant screen and their email settings. Staff replies include the message body. Document notices leave the financial details in the portal. Replies go to the team mailbox.

## Edge cases and exceptions

The examples below describe who qualifies when staff or a separate service evaluate a change. The hosted development cycle has no email delivery step.

## Business rules

| # | Rule |
| --- | --- |
| R1 | Use the active client’s current valid profile email. With no preference on file, delivery is allowed. An existing preference must explicitly enable email. Portal events expire after 23 hours. A later profile or preference change suppresses the earlier event. |
| R2 | Send a nonblank staff reply only while the message exists and its active conversation still matches the client and email. Client messages do not trigger staff-reply mail. |
| R3 | Open and paid invoices qualify. Failure, waiver, processing, full refund and dispute changes take priority. Otherwise send the first applicable notice for payment, new sharing, reopening, studio signature or changed invoice contents. Payment directs the client to the receipt in Billing. |
| R4 | Active sent, accepted, converted and declined proposals qualify on sharing or content changes. A client decision alone produces no update. Active sites and tools qualify on sharing or changes to their address, type or label. Routine health checks stay silent. |
| R5 | Removal of a visible item can trigger an availability notice. Reassignment skips the former client. Suppress stale notices when the current document has changed or reappeared. |
| R6 | Default reminders fall three days before the due date, on the date and 3, 7 and 14 days afterward. The five-day grace setting does not delay overdue wording. A blank schedule disables that plan’s reminders. Combined bills use all distinct selected days, with one delivery per invoice per day. |
| R7 | Reminders require a [payable invoice](billing/checkout.md) with a due date. Exclude test payments, processing payments and bills whose linked plans no longer match the client. Check the invoice, recipient and preferences again before sending. |
| R8 | A bank return, lost dispute or partial refund alone has no dedicated invoice email. Portal email and dated reminders follow separate rules. A paid invoice can trigger a receipt notice even though it no longer qualifies for reminders. |

## Acceptance scenarios

### S1 — No saved preference (R1)
Given a current active client has a valid email and no preference
When a newly shared bill is evaluated
Then the profile address qualifies for email.

### S2 — Opted out (R1)
Given an active client has disabled email
When a staff reply arrives
Then no portal email is sent.

### S3 — Event age (R1)
Given an unchanged proposal notice is 23 hours old
When delivery is considered
Then the notice is discarded.

### S4 — Within the window (R1)
Given an eligible site sharing notice is 22 hours and 59 minutes old
When delivery is considered
Then the current recipient qualifies.

### S5 — Account change (R1)
Given a staff reply predates a client email change
When delivery is considered
Then the new address receives no old reply.

### S6 — Reactivation (R1)
Given a client turned email back on after a site was shared
When staff process the old share
Then no backdated notice is sent.

### S7 — Inactive client (R1)
Given an inactive profile has a valid address and email enabled
When a portal update is reviewed
Then no email is addressed to the client.

### S8 — Staff reply (R2)
Given an active matching conversation contains a staff reply saying Ready
When the reply is reviewed
Then the email includes Ready and a conversation link.

### S9 — Client reply (R2)
Given a client posts Thanks in an active thread
When the portal checks the message
Then the client receives no staff-reply email.

### S10 — Blank reply (R2)
Given a staff reply contains three spaces
When the portal checks it
Then no email is prepared.

### S11 — Closed thread (R2)
Given a staff reply was queued in a room since closed
When the portal checks delivery
Then no conversation email is released.

### S12 — Removed reply (R2)
Given staff delete a reply before delivery
When the portal checks the original event
Then no message is sent.

### S13 — Payment and document edit (R3)
Given a shared open bill changes its contents
When it becomes paid in the same edit
Then one receipt notice directs the client to Billing.

### S14 — Settlement priority (R3)
Given a client’s newly shared open bill starts processing
When the change is reviewed
Then the processing notice takes precedence over new sharing.

### S15 — Waiver (R3)
Given an open invoice is waived while still visible
When the portal evaluates the change
Then the client qualifies for an invoice waiver notice.

### S16 — Payment failure (R3)
Given a processing bill changes to failed
When the change is reviewed
Then the client qualifies for a failure notice.

### S17 — Full refund (R3)
Given a paid invoice changes to fully refunded
When the portal checks the change
Then the client qualifies for a refund notice.

### S18 — Payment disputed (R3)
Given a paid invoice enters dispute
When the portal checks the change
Then the client qualifies for a dispute notice.

### S19 — New bill (R3)
Given a draft invoice has no previous visible version
When staff open it
Then the client qualifies for an invoice review notice.

### S20 — Reopened invoice (R3)
Given staff return a paid bill to open status
When the portal checks the change
Then the client qualifies for a reopened bill notice.

### S21 — Studio signs (R3)
Given an open invoice lacks a studio signature
When staff sign and revise it
Then the signature notice takes priority over the revision.

### S22 — Edited invoice (R3)
Given an open shared invoice retains its status and signatures
When staff change the price
Then the client qualifies for an updated invoice notice.

### S23 — Proposal shared (R4)
Given a previously private proposal is active
When staff send it
Then the client qualifies for a review notice.

### S24 — Client accepts (R4)
Given a sent proposal keeps its content
When the client accepts it
Then no update email is prepared.

### S25 — Proposal revision (R4)
Given an active declined proposal remains visible
When staff revise its description
Then a proposal update qualifies.

### S26 — Draft conversion (R4)
Given a hidden draft becomes an inactive converted proposal
When the portal checks the conversion
Then the draft stays silent.

### S27 — Routine monitoring (R4)
Given a shared site keeps its address, type and label
When a health check finishes
Then no portal notice qualifies.

### S28 — Tool update (R4)
Given a shared tool keeps its name
When staff change its address
Then the client qualifies for an updated link notice.

### S29 — New site (R4)
Given a private site has a client
When staff activate it
Then a new site notice qualifies.

### S30 — Withdrawal (R5)
Given an active visible proposal is removed and stays absent
When delivery is evaluated
Then the client qualifies for an availability notice.

### S31 — Reassignment (R5)
Given an active site moves from Sam to Lee
When the portal considers the change
Then Lee qualifies for a new share and Sam receives no withdrawal.

### S32 — Restored record (R5)
Given a deleted proposal has since reappeared
When its old removal is reviewed
Then no withdrawal goes out.

### S33 — Superseded revision (R5)
Given a queued invoice is revision 4 and the current invoice is revision 5
When the older update reaches delivery
Then only the newer revision remains eligible.

### S34 — Before the due date (R6)
Given a payable bill is due May 10
When the May 7 reminder review runs
Then the client qualifies for an upcoming notice.

### S35 — Due today (R6)
Given a payable bill is due May 10
When the May 10 reminder review runs
Then the notice says payment is due today.

### S36 — Inside grace (R6)
Given a bill due May 10 has five grace days
When the May 13 review runs
Then the reminder calls the payment overdue.

### S37 — Final default day (R6)
Given a payable bill was due May 10
When the May 24 review runs
Then an overdue notice qualifies.

### S38 — Off schedule (R6)
Given a payable bill was due May 10
When the May 25 review runs
Then no reminder qualifies.

### S39 — Shared date (R6)
Given two plans both select day 7 and one also selects day 10
When staff review the combined schedule
Then the bill has one reminder on each of days 7 and 10.

### S40 — Silent plans (R6)
Given both included plans have blank reminder schedules
When the due date arrives
Then no plan reminder qualifies.

### S41 — Repeated review (R6)
Given a reminder for invoice 42 has been accepted today
When the same day’s review repeats
Then no second delivery is requested.

### S42 — Practice payment (R7)
Given an open scheduled bill has a Stripe test attempt
When the reminder date arrives
Then the bill is skipped.

### S43 — Changed recipient (R7)
Given staff change the client address during reminder preparation
When the final delivery check runs
Then neither address is used for that reminder.

### S44 — Foreign plan (R7)
Given a combined invoice references another client’s plan
When the scheduled reminder review runs
Then the whole notice is suppressed.

### S45 — Delivery declined (R7)
Given the provider refuses today’s reminder
When staff review its delivery status
Then today remains eligible for another delivery attempt.

### S46 — Bank still processing (R7)
Given a scheduled debit is processing
When the reminder date arrives
Then no reminder qualifies.

### S47 — Missing date (R7)
Given a fully signed bill has no deadline
When the daily review runs
Then no dated notice qualifies.

### S48 — Partial refund (R8)
Given a paid invoice retains paid status and its original contents
When a USD 5 partial refund is recorded
Then no separate portal email qualifies.

### S49 — Hosted review (R8)
Given a client has a payable invoice due today with reminders enabled
When the hosted billing cycle runs
Then that cycle sends no scheduled email.

### S50 — Invalid address (R1)
Given an active profile has an empty email address
When a proposal is shared
Then no portal email is addressed.

### S51 — Wrong conversation (R2)
Given a staff reply belongs to a chat now associated with a different email
When the reply is considered for delivery
Then no chat content is sent.

### S52 — Invoice dispute ends in loss (R3)
Given a paid invoice keeps its document and changes from disputed to lost
When the portal reviews the change
Then no separate loss notice qualifies.

### S53 — Accepted proposal revised (R4)
Given an active accepted proposal is visible
When staff change its scope
Then a revision notice qualifies.

### S54 — Converted proposal (R4)
Given an active accepted proposal keeps its original content
When staff mark it converted
Then no extra proposal email qualifies.

### S55 — Website label (R4)
Given a client can see a shared tool
When staff rename it from Alpha to Bravo
Then an updated tool notice qualifies.

### S56 — Site category (R4)
Given a shared link keeps its address and label
When staff change its category from site to tool
Then an update notice qualifies.

### S57 — One week late (R6)
Given a signed open bill was due May 10
When the May 17 review runs
Then a payment overdue notice qualifies.

### S58 — Account opts out late (R7)
Given a client initially allows reminders
When they turn email off before the final send check
Then the prepared reminder is suppressed.

### S59 — Bill paid before sending (R7)
Given a reminder was prepared for an unpaid invoice
When payment posts before the last check
Then no reminder goes out.

### S60 — Action needed (R7)
Given a scheduled bill needs the client to authenticate and is due today
When the reminder review runs
Then the client qualifies for the due notice.

### S61 — Unapproved bill (R7)
Given an open invoice without a plan or contract lacks one signature
When the due date arrives
Then the bill receives no reminder.

### S62 — Nonexistent plan (R7)
Given one billed plan was deleted after invoice creation
When the reminder date arrives
Then the scheduled message is withheld.

### S63 — Ordinary due reminder (R7)
Given an active client has a valid address, no saved preference and a signed unpaid bill due today
When the daily reminder review accepts delivery
Then one dated reminder goes to the profile address.

### S64 — Bank return (R8)
Given a paid bank receipt stays paid with identical invoice contents
When the debit is returned
Then no dedicated return email qualifies.

## Connections

[Service availability](availability.md) · [Scheduled bills](billing/schedules.md)

## Open questions

Who runs the reminder schedule? The billing cycle issues invoices and checks payments without requesting reminder delivery.
