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
last_reviewed: 2026-12-30
---

# Receipts, refunds and bank returns

## Purpose

Staff can distinguish cash received from money later refunded, disputed or returned. Clients retain a receipt when a settled payment changes.

## How it works

SiteYeti checks Stripe’s current payment against the customer, bill, currency and full amount. A client may need to authenticate. Processing keeps the bill open and blocks another charge. Failure leaves it open for review. Confirmed settlement dates the receipt and records the payment once.

## Business rules

1. **R1**. Payment updates and periodic reviews also check pending authorizations and older payments. A repeated confirmation cannot start work twice. Record a positive processing fee once, even if it arrives later.
2. **R2**. On first settlement, start eligible services and renewals only if some money remains after refunds and reversals. Scheduled work uses the billed period as its start date. Other work uses the New York business date.
3. **R3**. Only successful refunds reduce receipts. A partial refund leaves the bill paid with the refunded amount recorded. A full refund shows refunded. Pending refunds stay under review. Failed and canceled refunds deduct nothing.
4. **R4**. Track disputed amounts separately during review. A win clears the disputed amount. A loss records a deduction when first observed. Refunds use their creation dates. A later adjustment preserves the original paid invoice and its service history.
5. **R5**. An initial failed bank debit leaves the bill open. A bank return after receipt reverses only the balance left after refunds and lost disputes. A return takes precedence over an open dispute, followed by a loss, a full refund and ordinary paid status.
6. **R6**. Staff must review incomplete histories, more than 100 refunds or disputes in either list, conflicting final decisions, amounts exceeding the charge or a changed refund after a posted return. Prior confirmed adjustments stand during review.
7. **R7**. A payment with funds received despite a failure report, an appeal or a prevented dispute requires review. A new dispute after a bank return also needs review. A confirmed receipt stays closed throughout.
8. **R8**. Record a processing fee only when Stripe reports it in the invoice currency. Keep test and live records separate and distinguish manual payments from automatic ones.

## Connections

[Service activation](prices.md) · [Payment options](checkout.md) · [Client email](../email.md)
