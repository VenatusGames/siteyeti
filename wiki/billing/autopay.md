---
title: Authorizing automatic payments
type: capability
status: draft
sources:
  - siteyeti-dashboard/functions/payment-policy.js
  - siteyeti-dashboard/functions/stripe-consent.js
  - siteyeti-dashboard/functions/stripe-payment.js
  - siteyeti-dashboard/functions/stripe-worker.js
  - siteyeti-dashboard/functions/stripe-gateway.js
  - siteyeti-dashboard/functions/stripe-production.js
  - siteyeti-dashboard/functions/stripe-hosted.js
  - siteyeti-dashboard/functions/group-billing.js
  - siteyeti-dashboard/functions/billing-core.js
last_reviewed: 2026-12-30
---

# Authorizing automatic payments

## Purpose

Clients choose which recurring services SiteYeti may charge to a saved method. A plan that allows autopay still needs the client’s explicit approval.

## How it works

1. The client selects 1 to 100 distinct, active recurring plans for the same client and currency. Each needs a next date, permission for autopay and supported first and ongoing charges.
2. The client accepts the current quoted services, frequency, start date, first price, later price and end date or continuation until cancellation. Test approval covers practice payments only.
3. Approval stays pending until Stripe confirms a supported method belonging to the customer. SiteYeti checks all selected plans and the owner again. Canceled or invalid setups revoke the pending approvals. Payment Methods shows the brand or US bank and last four digits.

## Business rules

1. **R1**. An existing approval blocks duplicate enrollment until revoked. An interrupted creation can be retried after three minutes. A late confirmation cannot restore revoked permission.
2. **R2**. Collection runs only on the scheduled due date in New York. Early payment skips it. An overdue period, an existing attempt or an invoice already in settlement receives no fresh automatic charge.
3. **R3**. The payer must still have an enabled account and match the active profile. Each plan must allow automatic payment and be active or have ended after issuing its final bill. The service name, client, source, currency, anchor, frequency, interval, price, tax and end date must match approval. Each line must equal the approved amount for that date, including any first-period discount.
4. **R4**. A combined bill requires one shared approval, payer, Stripe customer and method across every service. Each line must match its name and tax. The bill must reflect the approved total. If one service fails, the entire bill stays available for manual payment.
5. **R5**. In Billing under Payment Methods, a current owner may revoke a plan before collection starts. SiteYeti rechecks permission before sending the charge. Canceling permission leaves the service schedule in place.
6. **R6**. The client who started enrollment can check setup progress. SiteYeti keeps the accepted wording, approver, terms and changes of permission for each service. Revoking one member while a group is pending prevents the others from activating together.
7. **R7**. Payment schedules start with autopay allowed. One-time charges remain ineligible. A failed automatic attempt needs client attention. The next review will check its outcome without starting another debit.

8. **R8**. For example, two services of USD 40 and USD 60 approved separately cannot be collected together even if both use the same card. To combine them, revoke both approvals and approve the pair together before the next invoice. A group of 101 services exceeds the enrollment limit even though it fits on a single bill.

## Edge cases and exceptions

The agreement excludes already issued bills. The payment check compares the invoice’s last update with acceptance, and for a group also with activation. A single service lacks that second timing check.

## Open questions

Should an older invoice edited after enrollment remain excluded even when its revised details match the agreement?

## Connections

[Scheduled bills](schedules.md) · [Manual checkout](checkout.md) · [Payment outcomes](outcomes.md)
