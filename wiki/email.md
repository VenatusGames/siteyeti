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
last_reviewed: 2026-12-30
---

# Portal updates and payment reminders

## Purpose

Clients can receive messages about visible portal changes and outstanding invoices. The hosted development billing cycle does not send these emails.

## How it works

The portal sends clients a link to the relevant screen and their email settings. Staff replies include the message body. Document notices leave the financial details in the portal. Replies go to the team mailbox.

## Business rules

1. **R1**. Use the active client’s current valid profile email. With no preference on file, delivery is allowed. An existing preference must explicitly enable email. Portal events expire after 23 hours. A later profile or preference change suppresses the earlier event.
2. **R2**. Send a nonblank staff reply only while the message exists and its active conversation still matches the client and email. Client messages do not trigger staff-reply mail.
3. **R3**. Open and paid invoices qualify. Failure, waiver, processing, full refund and dispute changes take priority. Otherwise send the first applicable notice for payment, new sharing, reopening, studio signature or changed invoice contents. Payment directs the client to the receipt in Billing.
4. **R4**. Active sent, accepted, converted and declined proposals qualify on sharing or content changes. A client decision alone produces no update. Active sites and tools qualify on sharing or changes to their address, type or label. Routine health checks stay silent.
5. **R5**. Removal of a visible item can trigger an availability notice. Reassignment skips the former client. Suppress stale notices when the current document has changed or reappeared.
6. **R6**. Default reminders fall three days before the due date, on the date and 3, 7 and 14 days afterward. The five-day grace setting does not delay overdue wording. A blank schedule disables that plan’s reminders. Combined bills use all distinct selected days, with one delivery per invoice per day.
7. **R7**. Reminders require a [payable invoice](billing/checkout.md) with a due date. Exclude test payments, processing payments and bills whose linked plans no longer match the client. Check the invoice, recipient and preferences again before sending.
8. **R8**. A bank return, lost dispute or partial refund alone has no dedicated invoice email. Portal email and dated reminders follow separate rules. A paid invoice can trigger a receipt notice even though it no longer qualifies for reminders.

## Connections

[Service availability](availability.md) · [Scheduled bills](billing/schedules.md)

## Open questions

Who runs the reminder schedule? The billing cycle issues invoices and checks payments without requesting reminder delivery.
