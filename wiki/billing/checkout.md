---
title: Paying an invoice
type: capability
status: draft
sources:
  - siteyeti-dashboard/functions/payment-policy.js
  - siteyeti-dashboard/functions/billing-core.js
  - siteyeti-dashboard/functions/stripe-payment.js
  - siteyeti-dashboard/functions/stripe-gateway.js
  - siteyeti-dashboard/functions/stripe-hosted.js
  - siteyeti-dashboard/functions/stripe-local.js
  - siteyeti-dashboard/functions/stripe-production.js
  - siteyeti-dashboard/functions/stripe-consent.js
  - siteyeti-dashboard/functions/stripe-settlement.js
last_reviewed: 2026-12-30
---

# Paying an invoice

## Purpose

A client can pay a current bill in full and check an unresolved payment in Billing.

## Business rules

1. **R1**. The client profile must be active. A verified Google address must match the profile email, or a password login must match the linked account. Staff access alone gives no payment authority. [Hosted testing](../availability.md) has narrower access.
2. **R2**. An open invoice must come from a plan or contract or carry both studio and client signatures. A failed payment or one awaiting client action remains outstanding. Processing blocks a second payment. A prior live settlement permits a fresh checkout only after a linked live failure.
3. **R3**. Cards support USD, CAD, GBP, EUR, AUD, NZD, INR, ZAR, PHP and SGD. USD also allows a US bank account with instant verification. The total must be between 0.01 and 999,999.99 inclusive, with at most 180 lines, nonnegative net amounts and tax, and valid service quantities and prices.
4. **R4**. Pay the latest stored invoice total in its original currency. A changed bill requires a fresh review. Each payment form works once. Manual payment and autopay compete for the same bill, so only one can start.
5. **R5**. A failed attempt requires the same customer. An existing payment still tied to an attempt requires its original payer. Only that payer can resume an inline challenge or abandon it while Stripe still requests action and has received no funds.

6. **R6**. Live checkout requires an enabled account. When manual payment is suspended, clients can still check payment progress. A client who takes over a profile can view the current result, while authentication remains with the original payer.

## Edge cases and exceptions

If the outcome is uncertain, check Billing before trying again. A submission with no linked Stripe payment becomes eligible for manual retry after three minutes if the bill and attempt still match. A payment already linked to Stripe follows its current result.

## Connections

[Prices](prices.md) · [Autopay](autopay.md) · [Receipts and reversals](outcomes.md)
