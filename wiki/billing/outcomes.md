---
title: Receipts, refunds and bank returns
type: capability
status: draft
sources:
  - siteyeti-dashboard/functions/stripe-settlement.js
  - siteyeti-dashboard/functions/stripe-outcomes.js
  - siteyeti-dashboard/functions/stripe-worker.js
  - siteyeti-dashboard/functions/stripe-payment.js
  - siteyeti-dashboard/functions/stripe-mode.js
  - siteyeti-dashboard/functions/invoice-items.js
  - siteyeti-dashboard/functions/stripe-production.js
  - siteyeti-dashboard/functions/stripe-hosted.js
  - siteyeti-dashboard/functions/stripe-local.js
  - siteyeti-dashboard/functions/stripe-gateway.js
  - siteyeti-dashboard/functions/billing-core.js
  - siteyeti-dashboard/functions/payment-policy.js
  - siteyeti-dashboard/functions/amounts.js
  - siteyeti-dashboard/functions/group-billing.js
  - siteyeti-dashboard/functions/stripe-consent.js
last_reviewed: 2026-12-31
---

# Receipts, refunds and bank returns

## Purpose

Staff can distinguish cash received from money later refunded, disputed or returned. Clients retain a receipt when a settled payment changes.

## How it works

SiteYeti checks Stripe’s current payment against the customer, bill, currency and full amount. A client may need to authenticate. Processing keeps the bill open and blocks another charge. Failure leaves it open for review. Confirmed settlement dates the receipt and records the payment once.

## Business rules

| # | Rule |
| --- | --- |
| R1 | Payment updates and periodic reviews also check pending authorizations and older payments. A repeated confirmation cannot start work twice. Record a positive processing fee once, even if it arrives later. |
| R2 | On first settlement, start eligible services and renewals only if some money remains after refunds and reversals. Scheduled work uses the billed period as its start date. Other work uses the New York business date. |
| R3 | Only successful refunds reduce receipts. A partial refund leaves the bill paid with the refunded amount recorded. A full refund shows refunded. Pending refunds stay under review. Failed and canceled refunds deduct nothing. |
| R4 | Track disputed amounts separately during review. A win clears the disputed amount. A loss records a deduction when first observed. Refunds use their creation dates. A later adjustment preserves the original paid invoice and its service history. |
| R5 | An initial failed bank debit leaves the bill open. A bank return after receipt reverses only the balance left after refunds and lost disputes. A return takes precedence over an open dispute, followed by a loss, a full refund and ordinary paid status. |
| R6 | Automatic posting stops for incomplete histories, more than 100 refunds or disputes in either list, conflicting final decisions, amounts exceeding the charge or a changed refund after a posted return. Prior confirmed adjustments stand during review. |
| R7 | SiteYeti holds a failure with funds received, an appeal or a prevented dispute for review. A new open dispute after a bank return also needs review. A confirmed receipt stays closed throughout. |
| R8 | Record a processing fee only when Stripe reports it in the invoice currency. Keep test and live records separate and distinguish manual payments from automatic ones. |

## Lifecycle

An open bill can move through authentication and processing before it fails or becomes paid. A failed attempt permits review and a fresh manual attempt. A paid receipt stays closed as refunds, disputes and bank returns change the amount retained.

## Acceptance scenarios

### S1 — First receipt (R1)
Given an open USD 100 invoice matches a successful Stripe card charge
When the success reaches Billing
Then one paid receipt and one USD 100 payment are recorded.

### S2 — Duplicate confirmation (R1)
Given an update already posted a receipt for invoice 7
When Stripe delivers the same update again
Then there is still one receipt and one service activation.

### S3 — Missed receipt (R1)
Given an older paid invoice missed a refund update
When the periodic review reaches its history
Then the current Stripe adjustment is checked even without a pending flag.

### S4 — Unrelated refund (R1)
Given a refund refers to a charge with no matching SiteYeti payment
When Stripe sends the refund
Then no client balance changes.

### S5 — Ambiguous charge (R1)
Given two bills claim the same card charge
When a charge update arrives
Then neither bill is adjusted from the ambiguous update.

### S6 — Incorrect customer (R1)
Given a USD 100 bill receives success evidence for a different Stripe customer
When staff refresh the bill
Then no receipt is posted.

### S7 — Still waiting (R1)
Given a bank debit awaits processing
When the client refreshes it
Then the invoice remains open with payment processing.

### S8 — Other application (R1)
Given an unrelated Stripe payment belongs to a different business on the account
When its update arrives
Then no SiteYeti invoice changes.

### S9 — Late confirmation (R1)
Given a charge completed while the client was offline
When the portal refreshes the associated payment
Then the current confirmed outcome is applied once.

### S10 — Pending setup review (R1)
Given one pending consent and an older successful card charge both need review
When the next review reaches these records
Then setup and payment history are both checked.

### S11 — Stale result (R1)
Given a bank reversal posted while an earlier success result was in transit
When the older result arrives
Then the later reversal stays recorded.

### S12 — Missed challenge (R1)
Given a customer has an unresolved card challenge
When the review reaches the outstanding bill
Then the bank’s latest authentication requirement is checked.

### S13 — Unmapped reminder (R1)
Given a Stripe payout unrelated to any invoice is reported
When payment updates are reviewed
Then no client payment changes.

### S14 — Practice charge (R1)
Given a test payment matches exactly one recorded invoice
When Stripe reports its charge update
Then that invoice alone is checked for current settlement.

### S15 — Wrong amount (R1)
Given the linked USD 70 payment now reports USD 69
When a payment update reaches the invoice
Then the balance stays unchanged.

### S16 — Wrong currency (R1)
Given the stored invoice is CAD 70 and the linked payment reports USD 70
When the payment is reviewed
Then no paid receipt is created.

### S17 — Duplicate completion (R1)
Given two separate confirmations describe one successful USD 100 service purchase
When the second reaches Billing
Then the original receipt and service entry stay unique.

### S18 — Additional bank action (R1)
Given Stripe requires the client to complete a bank step outside the card prompt
When the client checks Billing
Then the invoice shows action required without an inline card prompt.

### S19 — Failed card (R1)
Given a card payment has received zero and needs another method after four minutes
When the payer checks the result
Then the bill stays open with failed status.

### S20 — Full reversal before posting (R2)
Given a USD 50 charge is already fully refunded before first review
When the first confirmed result arrives
Then a closed receipt records the refund without starting work.

### S21 — One cent retained (R2)
Given USD 49.99 of a USD 50 scheduled payment was refunded before confirmation
When the first settlement posts on July 3 for the July 1 period
Then the service starts July 1.

### S22 — Unscheduled sale (R2)
Given a new standalone service settles at 11 pm New York time on May 5
When the first success posts
Then the service starts May 5.

### S23 — Partial reimbursement (R3)
Given a USD 100 receipt has a successful USD 25 refund dated March 31
When staff review it on April 2
Then the paid receipt shows USD 25 refunded against March 31.

### S24 — Full reimbursement (R3)
Given a USD 100 charge has successful USD 25 and USD 75 refunds
When the client checks its status
Then the receipt shows refunded with USD 100 returned to the client.

### S25 — Unfinished refund (R3)
Given a USD 100 receipt has USD 20 pending and USD 10 failed refunds
When Stripe updates the charge
Then zero is deducted and the pending refund stays under review.

### S26 — Canceled refund (R3)
Given a USD 12 refund was canceled
When its final status arrives
Then the receipt has no refund deduction.

### S27 — Refund needs action (R3)
Given a USD 20 refund needs follow-up on a USD 50 sale
When a review runs
Then the USD 20 remains under observation without a deduction.

### S28 — Dispute opens (R4)
Given a USD 100 receipt has USD 30 under review
When the dispute reaches Billing
Then USD 30 is disputed with no confirmed loss.

### S29 — Dispute won (R4)
Given a recorded USD 30 dispute on a paid bill ends in the studio’s favor
When the resolution arrives
Then the dispute clears and a resolution is logged without a loss.

### S30 — Dispute lost (R4)
Given a USD 30 dispute is first observed lost on August 1
When staff inspect it again in September
Then one USD 30 loss retains the August date.

### S31 — Later refund (R4)
Given a paid bill already started hosting
When a full refund is confirmed later
Then the receipt stays closed and existing hosting history remains.

### S32 — Bank warning closed (R4)
Given a USD 30 inquiry closes without loss
When the result reaches Billing
Then the balance carries no open dispute or loss.

### S33 — First bank refusal (R5)
Given a bank debit failed before receiving any funds and three minutes have passed
When staff refresh it
Then the bill remains open with a failed attempt and no service.

### S34 — Return and prior deductions (R5)
Given a USD 100 receipt has USD 20 refunded and USD 30 lost
When the bank returns the debit
Then the return deducts USD 50 and the receipt shows returned.

### S35 — Repeated bank return (R5)
Given a full USD 80 return has posted
When the same return is confirmed again
Then the total reversed remains USD 80.

### S36 — Competing adjustments (R5)
Given a USD 100 payment has a USD 10 loss and a USD 20 open dispute
When the result is checked
Then the receipt shows disputed and retains the USD 10 loss.

### S37 — No remaining balance (R5)
Given a USD 40 payment was fully refunded before a confirmed bank return
When the bank adjustment posts
Then the receipt shows returned with zero further deduction.

### S38 — Complete history limit (R6)
Given 100 confirmed USD 1 refunds exhaust a USD 100 charge with no additional entries
When the current history arrives
Then the full refund is recognized.

### S39 — Additional history (R6)
Given 101 refunds exist for one charge
When staff check the payment
Then the last verified receipt is preserved for review.

### S40 — Extra dispute (R6)
Given 101 disputes are reported on a charge
When staff inspect the charge
Then the history requires review.

### S41 — Conflicting result (R6)
Given a previously successful USD 20 refund is now reported canceled
When the receipt is reviewed
Then the USD 20 posting stands pending investigation.

### S42 — Excess loss (R6)
Given a USD 100 receipt already has USD 50 refunded
When a USD 50.01 loss appears
Then the prior receipt stays intact for review.

### S43 — Refund after return (R6)
Given a full return has been recorded on a USD 75 receipt
When a new USD 5 refund appears
Then the return is preserved for manual review.

### S44 — Conflicting failure (R7)
Given a failed USD 40 card payment reports USD 1 received
When the client checks its status
Then the payment needs review before retry.

### S45 — Appeal (R7)
Given a closed receipt has a dispute under appeal
When the team reviews it
Then the prior amounts remain for manual review.

### S46 — Prevented dispute (R7)
Given Stripe marks a USD 10 dispute prevented
When the adjustment is checked
Then the receipt awaits manual review without a new deduction.

### S47 — Dispute after return (R7)
Given a USD 75 bank return posted without a dispute
When a new open dispute arrives
Then the return stays intact for review.

### S48 — Delayed cost (R8)
Given a USD card receipt has no posted fee and Stripe now confirms USD 2
When the next review runs
Then one USD 2 fee is added without another sale.

### S49 — Converted cost (R8)
Given a USD bill has a CAD processing fee
When the payment settles
Then the USD ledger receives no CAD fee.

### S50 — Practice payment (R8)
Given a test invoice was paid automatically by bank
When its receipt posts
Then the practice records identify a bank payment and automatic collection.

### S51 — No duplicate cost (R8)
Given a USD 2 fee is already posted
When the same balance is checked again
Then the recorded fee remains USD 2.

### S52 — Deferred setup (R1)
Given one verification fails while another valid outstanding charge is ready
When the scheduled review runs
Then the second payment still receives its status check.

### S53 — Unconfirmed provider update (R1)
Given an existing linked USD 50 invoice has a different payment reference from an incoming update
When the update is checked
Then the unrelated payment leaves the invoice untouched.

### S54 — Changed invoice after submission (R1)
Given the stored invoice revision changed after reserving USD 50
When Stripe confirms the earlier revision
Then the modified bill stays under review without a receipt.

### S55 — Different charge (R1)
Given a bank receipt already has a recorded charge
When a success for another charge on the same payment arrives
Then the existing receipt keeps its original charge.

### S56 — Exact principal (R6)
Given a USD 100 receipt has USD 50 refunded
When a confirmed USD 50 loss appears
Then the full amount is accounted for as USD 50 refunded and USD 50 lost.

### S57 — Missing original refund (R6)
Given the ledger contains one successful USD 20 refund
When a later Stripe history omits that refund
Then the USD 20 deduction stays in place pending review.

### S58 — Final dispute changes (R6)
Given a client’s USD 25 dispute was conclusively lost
When the next review reports a win for the same dispute
Then the loss remains recorded for review.

### S59 — Warning pending (R4)
Given a USD 50 receipt has a USD 15 bank warning awaiting a response
When the history is checked
Then USD 15 is under dispute and no loss is taken.

### S60 — Loss after return (R5)
Given a USD 60 bank return has already reversed the full receipt
When the bank confirms a USD 60 lost dispute for the same debit
Then the total reversal stays at USD 60.

## Connections

[Service activation](prices.md) · [Payment options](checkout.md) · [Client email](../email.md)
