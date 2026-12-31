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
  - siteyeti-dashboard/functions/invoice-items.js
  - siteyeti-dashboard/functions/amounts.js
  - siteyeti-dashboard/functions/stripe-worker.js
  - siteyeti-dashboard/functions/stripe-mode.js
last_reviewed: 2026-12-31
---

# Paying an invoice

## Purpose

A client can pay a current bill in full and check an unresolved payment in Billing.

## How it works

The client reviews an open bill, chooses a method and completes any bank or card check. Billing shows the latest status while the provider confirms the payment.

## Business rules

| # | Rule |
| --- | --- |
| R1 | The client profile must be active. A verified Google address must match the profile email, or a password login must match the linked account. Staff access alone gives no payment authority. [Hosted testing](../availability.md) has narrower access. |
| R2 | An open invoice must come from a plan or contract or carry both studio and client signatures. A failed payment or one awaiting client action remains outstanding. Processing blocks a second payment. A prior live settlement permits a fresh checkout only after a linked live failure. |
| R3 | Cards support USD, CAD, GBP, EUR, AUD, NZD, INR, ZAR, PHP and SGD. USD also allows a US bank account with instant verification. The total must be between 0.01 and 999,999.99 inclusive, with at most 180 lines, nonnegative net amounts and tax, and valid service quantities and prices. |
| R4 | Pay the latest stored invoice total in its original currency. A changed bill requires a fresh review. Each payment form works once. Manual payment and autopay compete for the same bill, so only one can start. |
| R5 | A retry must use the same Stripe customer. An existing payment still tied to an attempt requires its original payer. Only that payer can resume an inline challenge or abandon it while Stripe still requests action and has received no funds. |
| R6 | Live checkout requires an enabled account. When manual payment is suspended, clients can still check payment progress. A client who takes over a profile can view the current result, while authentication remains with the original payer. |
| R7 | If Stripe has no linked payment for an unchanged submission after three minutes, Billing marks the attempt failed. Check the latest outcome before paying again. |

## Acceptance scenarios

### S1 — Password owner (R1)
Given Ann has an active client profile linked to her password login
When she opens her signed bill
Then she can proceed to checkout.

### S2 — Verified owner (R1)
Given the verified Google email matches an active live client after release
When the client requests their eligible invoice
Then the profile grants payer access.

### S3 — Staff only (R1)
Given a staff account has no matching client profile
When staff attempt to pay Sam’s invoice
Then Sam’s bill remains untouched.

### S4 — Inactive client (R1)
Given Ann’s linked profile is inactive
When she requests an open bill
Then checkout is refused.

### S5 — Another client’s bill (R1)
Given a sandbox client owns profile A and requests a bill belonging to B
When the client submits payment
Then no payment is taken for B.

### S6 — Plan authorization (R2)
Given an open USD 10 scheduled invoice has no signatures
When its client checks eligibility
Then the schedule qualifies the invoice for payment.

### S7 — Contract authorization (R2)
Given an open contract bill lacks studio signature
When its client reviews payment options
Then the contract qualifies the bill.

### S8 — Missing signature (R2)
Given an independent invoice has only the client signature
When the client opens checkout
Then payment is unavailable.

### S9 — Both signatures (R2)
Given a standalone invoice has both signatures and an open balance
When the client reviews it
Then the invoice qualifies for payment.

### S10 — Bank processing (R2)
Given a signed invoice has a bank debit in progress
When the client tries to pay again
Then the bill remains outstanding without a second debit.

### S11 — Failed live payment (R2)
Given an open live bill has a linked failed card charge and the original owner
When the owner requests a fresh quote after release
Then the stored invoice is eligible for another attempt.

### S12 — Paid bill (R2)
Given a paid invoice has both signatures
When the client opens it
Then no new payment is available.

### S13 — Smallest total (R3)
Given a signed USD invoice totals USD 0.01
When the owner reviews checkout
Then the bill qualifies for card or US bank payment.

### S14 — Zero total (R3)
Given a fully discounted bill totals USD 0
When the client requests checkout
Then no charge is offered.

### S15 — Maximum checkout (R3)
Given 180 valid lines total CAD 999,999.99
When the client reviews the quote
Then card checkout is allowed without a US bank option.

### S16 — Above checkout limit (R3)
Given one service totals USD 1,000,000
When the client opens checkout
Then the amount is refused.

### S17 — Too many lines (R3)
Given 181 lines total USD 181
When the owner submits the invoice
Then checkout is refused.

### S18 — Unsupported currency (R3)
Given an invoice totals JPY 100
When the client tries to pay
Then no supported checkout appears.

### S19 — Negative tax (R3)
Given a USD 50 invoice includes negative USD 1 tax
When the client attempts checkout
Then the bill requires correction.

### S20 — US bank payment (R3)
Given an owner selects a US bank for a USD 50 bill
When they begin verification
Then the bank requires immediate verification.

### S21 — Current signed amount (R4)
Given a signed EUR 50 bill is current and the client has a fresh card form
When the owner submits the current payment form
Then Stripe receives EUR 50.

### S22 — Changed bill (R4)
Given the client reviewed revision 2 and staff saved revision 3
When the client submits the earlier form
Then collection waits for a current review.

### S23 — Reused form (R4)
Given a payment form has been used on another invoice
When the payer submits it again
Then a fresh form is required.

### S24 — Competing payments (R4)
Given autopay reserved today’s invoice first
When the client submits manual payment
Then only the automatic attempt proceeds.

### S25 — Challenge canceled (R5)
Given the initiating owner has the current USD 50 challenge with zero received
When they cancel and Stripe confirms cancellation
Then the invoice remains open with a failed attempt.

### S26 — Concurrent success (R5)
Given Stripe has already collected USD 50 while the portal still shows a challenge
When the payer requests cancellation
Then the payment posts instead of being abandoned.

### S27 — Original challenge (R5)
Given the original owner with manual payment enabled needs an inline card challenge with the same enabled login
When they refresh payment status
Then they can continue authentication.

### S28 — Different payer (R5)
Given a failed attempt still has its original uncanceled payment reference and the client has switched users
When the new user retries
Then the prior attempt needs review.

### S29 — Paused authentication (R6)
Given manual charges are disabled after release and a bill needs verification
When its owner checks progress
Then only the status is returned.

### S30 — Disabled login (R6)
Given a disabled user still has a matching live profile after release
When they open live Billing
Then access is refused.

### S31 — New owner (R6)
Given a replacement owner has an active profile and manual access after release
When they check the prior owner’s challenge
Then they see the status without the original payer’s authentication option.

### S32 — Just before timeout (R7)
Given an unlinked submission is 179 seconds old
When the owner checks payment
Then the attempt stays locked.

### S33 — Timeout boundary (R7)
Given an unchanged submission has no Stripe payment at 180 seconds
When the owner checks payment
Then the attempt fails and manual retry becomes available.

### S34 — Linked submission (R7)
Given a USD 20 payment is linked and still processing after four minutes
When staff review it
Then the bill stays in processing.

### S35 — Authentication pending (R2)
Given an open signed live bill has a linked challenge and manual access is enabled
When the payer checks the payment options
Then Billing offers authentication for the existing attempt.

### S36 — Opposite environment (R2)
Given a test invoice has a linked practice attempt
When a live user views its payment options
Then the live view has no collection action.

### S37 — Practice payment (R4)
Given an active linked practice client has reviewed a current signed USD 20 bill and a new test card
When the owner submits the test payment
Then the practice service sends the bill for test collection.

### S38 — Different actor cancels (R5)
Given a replacement login owns the client profile during an unpaid challenge
When that user tries to cancel the original challenge
Then the challenge stays with the original payer.

### S39 — Challenge has funds (R5)
Given the original payer has an outstanding challenge with USD 0.01 received
When they attempt cancellation
Then the payment is held for review.

### S40 — Uncertain cancellation (R5)
Given the original payer has an open verification step and the bank’s response is unknown
When the payer requests cancellation
Then the bill remains locked until Stripe confirms the result.

### S41 — Collection suspended (R6)
Given live billing is released with manual payment disabled
When a client submits a new charge
Then the invoice receives no new charge.

### S42 — Expired login (R6)
Given a live payer’s access has been revoked after release
When they request a payment quote
Then the portal requires a new sign-in.

### S43 — Unchanged challenge (R7)
Given a linked payment still requires the original payer’s approval after five minutes
When the owner checks status
Then the challenge stays available to the original payer.

## Connections

[Prices](prices.md) · [Autopay](autopay.md) · [Receipts and reversals](outcomes.md)
