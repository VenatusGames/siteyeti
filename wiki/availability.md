---
title: Service availability
type: capability
status: draft
sources:
  - siteyeti-dashboard/functions/index.js
  - siteyeti-dashboard/functions/stripe-hosted.js
  - siteyeti-dashboard/functions/stripe-local.js
  - siteyeti-dashboard/functions/stripe-production.js
  - siteyeti-dashboard/functions/stripe-release.js
  - siteyeti-dashboard/functions/stripe-gateway.js
  - siteyeti-dashboard/functions/stripe-mode.js
  - siteyeti-dashboard/functions/stripe-worker.js
  - siteyeti-dashboard/functions/build-files.mjs
  - siteyeti-dashboard/functions/stripe-consent.js
  - siteyeti-dashboard/functions/payment-policy.js
  - siteyeti-dashboard/functions/stripe-payment.js
  - siteyeti-dashboard/functions/stripe-settlement.js
last_reviewed: 2026-12-31
---

# Service availability

## Purpose

Staff can rehearse billing without collecting client funds. The hosted development service offers test checkout, payment updates and a billing review every 15 minutes. Files have a separate service. The development billing service excludes email delivery.

## How it works

Staff and clients use practice billing to rehearse checkout. The live examples below describe the conditions for a future release.

## Edge cases and exceptions

Each billing environment handles client requests, Stripe confirmations and a quarter-hour review. Hosted practice is the only billing service registered by the development entry point. Local practice needs the demo environment. All live examples assume a separately authorized release unless they illustrate the lock itself.

## Business rules

| # | Rule |
| --- | --- |
| R1 | Hosted testing requires a signed-in password user with a designated sandbox address and a matching active client profile on the SiteYeti portal. Local practice uses a separate demo environment. |
| R2 | Test and live payments keep separate customer records, saved methods and approvals. A bill linked to one environment cannot be collected in the other. Stripe updates must belong to the expected environment and account. |
| R3 | Live billing is locked in this revision. The live rules require a separate release, the designated production account, permission for manual payments and a Stripe account enabled for charges. Autopay also needs separate permission. |
| R4 | Under the live rules, manual billing enables daily invoice issuance. Payment checks continue with collection switched off. Clients can revoke permission even when new charges are disabled. |

## Acceptance scenarios

### S1 — Practice checkout (R1)
Given Mia signs in with her linked sandbox password and active profile on the portal
When she opens Billing
Then test checkout and test autopay are offered.

### S2 — Ordinary account (R1)
Given Mia uses her regular verified Google login
When she opens hosted practice billing
Then she cannot access the sandbox.

### S3 — Local practice (R1)
Given a developer uses the local demo with a linked enabled account
When the developer requests checkout settings
Then only a practice key is available.

### S4 — Practice outside the demo (R1)
Given a staff member opens local practice against the production project
When they request billing access
Then practice billing is refused.

### S5 — Test invoice in live billing (R2)
Given an invoice already has a test payment
When its owner requests live checkout after release
Then the test invoice is excluded.

### S6 — Live bill in practice (R2)
Given a client has a live bill
When they try to pay it in hosted practice
Then no practice payment starts.

### S7 — Separate approvals (R2)
Given Mia has saved a test card and approved a plan in practice
When she views that plan in live billing after release
Then the practice card and approval are absent.

### S8 — Wrong Stripe account (R2)
Given the practice account differs from the designated account
When Mia requests a test payment
Then the request stops before collection.

### S9 — Unrelated payment update (R2)
Given a practice bill is open
When a live payment update reaches the practice service
Then the practice bill stays open.

### S10 — Release locked (R3)
Given all collection permissions are enabled in the current development build
When staff start the hosted service
Then no live collection service is registered.

### S11 — Manual only (R3)
Given a future live release has charge approval and manual permission alone
When a client opens payment settings
Then manual checkout is enabled and autopay is disabled.

### S12 — Provider suspends charges (R3)
Given both permissions are granted after release but Stripe disables charges
When a client checks payment options
Then both collection methods are disabled.

### S13 — Both permissions (R3)
Given the designated live account can charge and both permissions are enabled after release
When an enabled owner checks billing settings
Then both live payment options are available.

### S14 — Hosted scope (R3)
Given staff start the development billing service
When they inspect its service list
Then only practice billing, payment updates and scheduled billing are registered.

### S15 — Daily issue (R4)
Given live manual billing is enabled and today’s review already issued invoices
When another review runs that afternoon
Then it skips the daily issuance and still checks payments.

### S16 — Collection paused (R4)
Given a live payment awaits confirmation with manual billing disabled
When the scheduled review runs after release
Then the existing payment is checked and no new invoice or debit starts.

### S17 — Withdraw during a pause (R4)
Given an enabled live client owns an approved plan and collection is paused
When the client revokes approval
Then the plan loses its payment permission.

### S18 — Practice payment update (R2)
Given a confirmed sandbox payment belongs to today’s test invoice
When Stripe sends a valid practice confirmation
Then the sandbox checks the payment while real client receipts stay untouched.

### S19 — Local payment update (R2)
Given a developer has a linked demo payment
When Stripe sends its signed test result to the local demo
Then the demo checks its own payment.

### S20 — Live payment update after release (R2)
Given a released live account has a matched receipt
When an authenticated Stripe refund arrives
Then the live service checks the current refund for that receipt.

### S21 — Forged update (R2)
Given a client has a USD 40 open invoice after release
When an unsigned notice claims payment
Then the invoice stays open.

### S22 — Account transfer (R2)
Given the studio has reassigned a live profile after release
When its former owner requests a billing quote
Then the former owner receives no quote.

### S23 — Account not designated (R3)
Given a live release is pointed at a different Stripe account with charges enabled
When a client opens payment options
Then live checkout stays unavailable.

### S24 — Scheduled practice (R4)
Given two quarterly services are due in practice today with one valid approval
When the hosted review runs
Then the services are billed together and the combined debit is considered after checking earlier payments.

### S25 — Local review (R4)
Given the demo is running on the developer’s machine and a plan is due
When the next quarter-hour review begins
Then the demo billing cycle reviews its own plans.

### S26 — Live review after release (R4)
Given the live release has manual permission and no automatic permission
When the first daily review runs
Then eligible invoices can open and existing payments are checked without a new automatic debit.

### S27 — Withdraw practice approval (R4)
Given an active practice owner has saved permission and the practice card service is unavailable
When the owner withdraws permission
Then the saved approval is revoked.

## Connections

See [billing](billing/index.md), [email](email.md) and [file delivery](files.md).

## Open questions

Which separately operated file and email services are currently available to clients?
