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
  - siteyeti-dashboard/functions/stripe-local.js
  - siteyeti-dashboard/functions/stripe-settlement.js
  - siteyeti-dashboard/functions/stripe-mode.js
  - siteyeti-dashboard/functions/billing-jobs.js
  - siteyeti-dashboard/functions/amounts.js
  - siteyeti-dashboard/functions/invoice-items.js
last_reviewed: 2026-12-31
---

# Authorizing automatic payments

## Purpose

Clients choose which recurring services SiteYeti may charge to a saved method. A plan that allows autopay still needs the client’s explicit approval.

## How it works

1. The client selects 1 to 100 distinct, active recurring plans for the same client and currency. Each needs a next date, permission for autopay and supported first and ongoing charges.
2. The client accepts the current quoted services, frequency, start date, first price, later price and end date or continuation until cancellation. Test approval covers practice payments only.
3. Approval stays pending until Stripe confirms a supported method belonging to the customer. SiteYeti checks all selected plans and the owner again. Canceled or invalid setups revoke the pending approvals. Payment Methods shows the brand or US bank and last four digits.

## Business rules

| # | Rule |
| --- | --- |
| R1 | An existing approval blocks duplicate enrollment until revoked. An interrupted creation can be retried after three minutes. A late confirmation cannot restore revoked permission. |
| R2 | Collection runs only on the scheduled due date in New York. Early payment skips it. An overdue period, an existing attempt or an invoice already in settlement receives no fresh automatic charge. |
| R3 | The payer must still have an enabled account and match the active profile. Each plan must allow automatic payment and be active or have ended after issuing its final bill. The service name, client, source, currency, anchor, frequency, interval, price, tax and end date must match approval. Each line must equal the approved amount for that date, including any first-period discount. |
| R4 | A combined bill requires one shared approval, payer, Stripe customer and method across every service. Each line must match its name and tax. The bill must reflect the approved total. If one approval fails, automatic collection skips the whole bill. Check eligibility for [manual checkout](checkout.md). |
| R5 | In Billing under Payment Methods, a current owner may revoke a plan before collection starts. SiteYeti rechecks permission before sending the charge. Canceling permission leaves the service schedule in place. |
| R6 | Hosted and live billing reserve setup checks for the original approver. In local practice another owner of the same profile can also check progress. SiteYeti keeps the accepted wording, approver, terms and changes of permission for each service. Revoking one member while a group is pending prevents the others from activating together. |
| R7 | Payment schedules start with autopay allowed. One-time charges remain ineligible. A failed automatic attempt needs client attention. The next review will check its outcome without starting another debit. |
| R8 | Select 1 to 100 distinct services per approval. They must share a client and currency. Accept the current quote for every service together. |

## Edge cases and exceptions

The client agreement excludes already issued bills. The payment check compares the invoice’s last update with acceptance, and for a group also with activation. For one service, the last edit can qualify even if the invoice predates enrollment. See the open question below.

## Acceptance scenarios

### S1 — Duplicate setup (R1)
Given a plan already has active permission
When the client enrolls it again
Then the original permission remains in place.

### S2 — Interrupted setup (R1)
Given a setup started 179 seconds ago and is still being created
When the client retries
Then the second setup is blocked.

### S3 — Retry boundary (R1)
Given a setup has been in creation for exactly 180 seconds
When the owner repeats the same enrollment
Then setup can resume.

### S4 — Late success (R1)
Given the owner withdrew approval during setup
When Stripe later confirms the prior setup
Then permission stays revoked.

### S5 — Payment in advance (R2)
Given today’s bill was paid yesterday
When today’s review begins
Then no automatic charge starts.

### S6 — Missed day (R2)
Given a December 1 scheduled bill remains unpaid on December 2
When autopay runs
Then the overdue bill receives no automatic attempt.

### S7 — Before approval (R2)
Given an unchanged invoice was issued on May 1 and consent was accepted May 2
When the May 5 collection check runs
Then the invoice is skipped.

### S8 — Current invoice (R2)
Given a USD 20 approved bill has today’s period, no attempts and an open balance
When the scheduled review reaches it
Then one payment request goes to the authorization check.

### S9 — Later failure in another group (R2)
Given one client’s issuance fails and another has a valid approved bill due today
When the billing review runs
Then the other bill still receives its collection check.

### S10 — Last installment (R3)
Given an approved USD 40 service ended upon issuing today’s final period and all terms match
When collection runs on its due date
Then the final USD 40 qualifies for collection.

### S11 — Different line prices (R3)
Given approved USD 40 and USD 60 lines now show USD 41 and USD 59
When the combined bill falls due
Then the unchanged USD 100 total cannot be collected automatically.

### S12 — Changed tax (R3)
Given the approved tax rises from USD 4 to USD 5
When the revised service comes due
Then the old approval cannot collect the new amount.

### S13 — Discount ends (R3)
Given the client approved USD 35 first and USD 40 monthly thereafter
When the second matching monthly bill falls due
Then USD 40 qualifies for collection.

### S14 — Disabled payer (R3)
Given the owner of a current approval has a disabled login
When today’s unpaid bill is reviewed
Then no automatic charge starts.

### S15 — Different method (R4)
Given one of two approved lines points to a different card
When the combined bill falls due
Then the whole bill skips autopay.

### S16 — Adjusted invoice date (R3)
Given the approved monthly date is June 5 and the invoice is due June 6
When the June 5 review runs
Then collection is skipped.

### S17 — Paused service (R3)
Given a previously approved plan is now paused
When the invoice reaches its due date
Then no automatic debit occurs.

### S18 — First-price ceiling (R3)
Given a plan costs USD 1,000,000 after a USD 1 first discount expires
When the client tries to enroll
Then the recurring amount prevents enrollment.

### S19 — Reassigned client (R3)
Given the saved payer no longer matches the active profile
When the bill comes due
Then collection stops before charging the old payer.

### S20 — Changed cadence (R3)
Given a monthly plan has changed to quarterly at the same price
When its next invoice falls due
Then the monthly approval is insufficient.

### S21 — Autopay disabled (R3)
Given staff turn off automatic payments for an approved service
When that service comes due
Then the bill stays open for manual checkout.

### S22 — One combined debit (R4)
Given two jointly approved services of USD 40 and USD 60 have matching terms and dates
When their newly issued bill falls due
Then the client owes one automatic debit of USD 100.

### S23 — Missing permission (R4)
Given one service on a two-line bill has no active consent
When the bill comes due
Then neither line is collected automatically.

### S24 — Group still pending at issue (R4)
Given a combined bill was updated before the group activated
When the scheduled review runs on its due date
Then the group is skipped.

### S25 — Permission removed (R5)
Given an active owner has already revoked a monthly plan
When they revoke the same plan again after a successful revocation
Then permission remains revoked and the monthly schedule continues.

### S26 — Last-minute withdrawal (R5)
Given a USD 100 combined charge is reserved and the second service loses permission
When SiteYeti checks permission before sending
Then no charge is sent and the bill needs manual payment.

### S27 — Setup owner (R6)
Given a second portal user now owns the same sandbox client profile
When they request the first user’s setup progress
Then the request is refused.

### S28 — Local setup check (R6)
Given a second enabled demo owner shares the same client profile
When they check the first user’s pending setup locally
Then the demo permits a status check.

### S29 — Pending group revoked (R6)
Given one member of a pending pair has been revoked
When Stripe confirms the pair
Then the remaining pending member is revoked.

### S30 — Confirmation (R6)
Given the current owner accepted identical terms for two services and saved a supported card
When Stripe confirms setup
Then both approvals become active with a masked card label and individual histories.

### S31 — Incomplete verification (R6)
Given a client has accepted a plan but the bank is still checking it
When the owner refreshes setup
Then approval remains pending.

### S32 — Live progress after release (R6)
Given the original enabled owner has a pending group after release
When they check enrollment progress
Then the live account can refresh its own approval.

### S33 — Canceled setup (R6)
Given a single service is pending
When Stripe cancels verification
Then the pending approval becomes revoked.

### S34 — Mismatched card (R6)
Given a pending USD setup belongs to Lee but the card belongs to Sam
When Stripe reports success
Then Lee’s approval stays unconfirmed.

### S35 — Missed verification (R6)
Given a pending setup succeeded without a portal confirmation
When the regular review reaches that service
Then the team checks its current setup against Stripe.

### S36 — Provider confirmation (R6)
Given a practice setup belongs to the current service and practice account
When its Stripe setup update arrives
Then the service’s approval is checked against Stripe.

### S37 — Single charge (R7)
Given an active one-time plan permits autopay
When the owner selects it for enrollment
Then the service is ineligible.

### S38 — Failed collection (R7)
Given today’s USD 40 bill has a failed automatic payment
When the next scheduled review runs
Then the bill receives no second automatic attempt.

### S39 — New recurring plan (R7)
Given staff create a standard monthly service
When they check automatic billing eligibility
Then the plan allows enrollment but has no client approval yet.

### S40 — Dormant plan (R7)
Given an otherwise eligible recurring plan has no next date
When the owner requests automatic billing
Then enrollment is unavailable.

### S41 — Zero first charge (R7)
Given the discounted first price is USD 0 and later periods cost USD 20
When the owner selects automatic billing
Then enrollment is unavailable.

### S42 — Expired eligibility (R7)
Given the plan ended after its final invoice
When a client requests a new approval
Then new enrollment is refused.

### S43 — Separate approvals (R8)
Given USD 40 and USD 60 services were approved separately on the same card
When their combined bill comes due
Then the USD 100 invoice needs manual payment.

### S44 — Largest group (R8)
Given 100 distinct eligible monthly USD plans have current prices and explicit acceptance
When the owner submits the selection
Then one setup covers all 100 plans.

### S45 — Over the limit (R8)
Given 101 eligible USD services are due together
When the owner submits them together
Then no group approval starts.

### S46 — No selection (R8)
Given a client chooses zero plans
When they attempt enrollment
Then no approval starts.

### S47 — Duplicate selection (R8)
Given the same USD service appears twice
When the owner approves the list
Then setup is refused.

### S48 — Mixed currencies (R8)
Given one USD and one CAD plan are active
When the owner tries to approve both together
Then the plans need separate approvals.

### S49 — Outdated quote (R8)
Given the accepted price was USD 30 and staff changed it to USD 35
When the client submits the old selection
Then new approval is required.

### S50 — No acceptance (R8)
Given a current eligible plan costs USD 35
When the client submits without agreeing
Then no method is saved.

### S51 — One service (R8)
Given a single active USD monthly service has current accepted terms
When the client submits setup
Then a single service enters payment setup.

### S52 — Different owner (R8)
Given the first selection belongs to Ann and the second to Sam
When Ann submits a joint approval
Then both plans stay outside the proposed group.

### S53 — Terms changed (R8)
Given the approved wording describes USD 30 and the current quote is USD 31
When the owner submits the earlier wording with the current revision
Then the changed terms prevent enrollment.

### S54 — Practice withdrawal (R5)
Given a practice owner approved hosting and wants to stop collection
When the owner turns off permission in Billing
Then the approval is withdrawn without starting another setup.

### S55 — Local withdrawal (R5)
Given a linked demo client has one approval
When they turn off autopay locally
Then the demo approval becomes revoked.

### S56 — Quote changes during setup (R6)
Given a pending membership was quoted at USD 20 but now costs USD 22
When the bank confirms setup
Then the changed service loses its pending approval.

### S57 — US bank confirmation (R6)
Given the approved USD setup uses a supported bank account ending 6789
When the bank completes verification
Then the active label displays US bank and only the final four digits 6789.

### S58 — Prior approval superseded (R6)
Given a pending approval was replaced by a current approval on another card
When an earlier approval update arrives
Then the current card stays in effect.

### S59 — Exactly at activation (R4)
Given two correctly authorized services have an invoice last updated at the exact group activation time after acceptance
When the due date arrives
Then the shared approval passes the timing check.

### S60 — Bill-level discount (R4)
Given a USD 100 grouped bill has USD 100 approved lines and an extra USD 1 invoice discount
When automatic billing runs
Then the USD 99 debit is skipped.

### S61 — Approval end (R3)
Given an approved monthly service ends July 1
When a charge for August 1 is reviewed
Then the expired agreement gives no authority.

### S62 — Pending approval (R1)
Given a bank method awaits verification for one service
When the owner submits another enrollment after ten minutes
Then the original pending setup blocks a second approval.

### S63 — Confirmation denied (R8)
Given a service is canceled while Stripe prepares a group quote
When the portal rechecks the selected services before recording acceptance
Then no active group is created.

## Connections

[Scheduled bills](schedules.md) · [Manual checkout](checkout.md) · [Payment outcomes](outcomes.md)

## Open questions

- Should local practice also restrict setup checks to the original approver?
- Should a bill issued before approval always stay excluded if someone edits it later?
