---
title: Scheduled and combined invoices
type: capability
status: draft
sources:
  - siteyeti-dashboard/functions/billing-core.js
  - siteyeti-dashboard/functions/billing-jobs.js
  - siteyeti-dashboard/functions/group-billing.js
  - siteyeti-dashboard/functions/stripe-worker.js
last_reviewed: 2026-12-30
---

# Scheduled and combined invoices

## Purpose

Staff can schedule a charge once or bill several services together while keeping their renewal dates independent.

## How it works

The billing team works in New York calendar days. When an active plan reaches its notice window, the scheduler checks the client and all matching plans, creates one open invoice, records the amount and advances each included plan. An invoice already issued for a participating plan and date blocks duplicate issuance.

## Business rules

1. **R1**. New plans default to monthly billing, a seven-day notice and five days of grace. A plan needs a next date on or before its inclusive end date. An overdue date stays eligible.
2. **R2**. Weekly plans advance by whole weeks. Monthly, quarterly, half-yearly and yearly plans advance by 1, 3, 6 or 12 months times the chosen interval. A short month uses its last day and preserves the anchor. A January 31 monthly plan returns to March 31 after February.
3. **R3**. Active recurring plans for the same client, currency and due date share one bill when the earliest window opens. A 14-day notice brings a seven-day service onto that bill early. One-time charges always stand alone.
4. **R4**. Each charge must be positive. A combined bill may contain up to 180 services and total at most 999,999.99 in its currency. A combined invoice over 690,000 bytes also may need shorter descriptions. An oversized group requires review before any member advances.
5. **R5**. Issuing a bill counts the period and clears its temporary discount even if payment is outstanding. A one-time plan ends immediately upon issue. Recurring plans end when the next date would exceed the end date.
6. **R6**. The bill preserves each service’s price, tax, frequency and first-purchase status. Older single-service bills retain their original schedule.

## Connections

[Prices and renewals](prices.md) · [Client reminders](../email.md) · [Automatic payments](autopay.md)

## Edge cases and exceptions

For each currency, annualize active base prices using 52 weeks, 12 months, four quarters, two half-years or one year divided by the interval. Divide by 12 for monthly revenue and round both figures to cents. Canceled plans contribute to lost annual revenue. The next 12 months’ forecast counts scheduled dates from today up to the anniversary, including one-time bills and the first discount, excluding tax. The current month’s scheduled total includes tax and applies the discount only to the next charge.
