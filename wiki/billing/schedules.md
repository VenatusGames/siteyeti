---
title: Scheduled and combined invoices
type: capability
status: draft
sources:
  - siteyeti-dashboard/functions/billing-core.js
  - siteyeti-dashboard/functions/billing-jobs.js
  - siteyeti-dashboard/functions/group-billing.js
  - siteyeti-dashboard/functions/stripe-worker.js
  - siteyeti-dashboard/functions/amounts.js
last_reviewed: 2026-12-31
---

# Scheduled and combined invoices

## Purpose

Staff can schedule a charge once or bill several services together while keeping their renewal dates independent.

## How it works

The billing team works in New York calendar days. When an active plan reaches its notice window, the scheduler checks the client and all matching plans, creates one open invoice, records the amount and advances each included plan. An invoice already issued for a participating plan and date blocks duplicate issuance.

## Business rules

| # | Rule |
| --- | --- |
| R1 | New plans default to monthly billing, a seven-day notice and five days of grace. A plan needs a next date on or before its inclusive end date. An overdue date stays eligible. |
| R2 | Weekly plans advance by whole weeks. Monthly, quarterly, half-yearly and yearly plans advance by 1, 3, 6 or 12 months times the chosen interval. A short month uses its last day and preserves the anchor. A January 31 monthly plan returns to March 31 after February. |
| R3 | Active recurring plans for the same client, currency and due date share one bill when the earliest window opens. A 14-day notice brings a seven-day service onto that bill early. One-time charges always stand alone. |
| R4 | Each charge must be positive. A combined bill may contain up to 180 services and total at most 999,999.99 in its currency. A combined invoice over 690,000 bytes cannot be issued until it fits the limit. An oversized group requires review before any member advances. |
| R5 | Issuing a bill counts the period and clears its temporary discount even if payment is outstanding. A one-time plan ends immediately upon issue. Recurring plans end when the next date would exceed the end date. |
| R6 | The bill preserves each service’s price, tax, frequency and first-purchase status. Older single-service bills retain their original schedule. |
| R7 | A missing client, a changed billing date or an existing invoice prevents issue. If one group fails, other groups still get their turn. |
| R8 | Track active recurring income, canceled income and scheduled receipts separately in each currency. For each currency, annualize active base prices using 52 weeks, 12 months, four quarters, two half-years or one year divided by the interval. Divide by 12 for monthly revenue and round both figures to cents. Canceled plans contribute to lost annual revenue. The next 12 months’ forecast counts scheduled dates from today up to the anniversary, including one-time bills and the first discount, excluding tax. The current month’s scheduled total includes tax and applies the discount only to the next charge. |

## Acceptance scenarios

### S1 — Notice begins (R1)
Given a new plan is due June 15 with standard notice
When the June 8 New York review runs
Then the plan qualifies for an invoice due June 15.

### S2 — One day early (R1)
Given a monthly plan is due June 15 with seven days of notice
When staff review on June 7
Then no invoice is due for issue.

### S3 — Missed date (R1)
Given a client has an active unbilled June 15 period
When issuance runs June 17
Then the new invoice retains June 15 as its due date.

### S4 — Past the end (R1)
Given a service ends June 14 with its next date June 15
When the June 15 review runs
Then the service is excluded.

### S5 — Inclusive deadline (R1)
Given an active July 5 plan ends July 5
When the review runs July 5
Then the last period qualifies.

### S6 — Month end (R2)
Given a monthly service anchored on January 31 has a February 28 bill in 2027
When staff issue that bill
Then the next date is March 31.

### S7 — Leap year (R2)
Given a yearly plan starts February 29, 2028
When its first bill is issued
Then the next bill falls on February 28, 2029.

### S8 — Every other week (R2)
Given a fortnightly service is due March 1
When staff issue its bill
Then the next date is March 15.

### S9 — Quarterly and half-yearly (R2)
Given two services due January 1 renew quarterly and half-yearly
When their bill is issued
Then the next dates are April 1 and July 1 respectively.

### S10 — Weekly renewal (R2)
Given a weekly service is due June 1
When that period is billed
Then June 8 becomes due next.

### S11 — Earliest notice (R3)
Given Lee has two recurring USD services due June 15 with 14 and 7 days of notice
When the June 1 review runs
Then one invoice lists both services.

### S12 — Separate bills (R3)
Given Lee has two one-time and one monthly USD charge plus one CAD renewal due today
When staff issue today’s bills
Then Lee receives four distinct invoices.

### S13 — Different owners and dates (R3)
Given Lee has May 1 and May 2 plans and Sam has a May 1 plan, all eligible in USD
When staff issue bills
Then three invoices keep the owners and dates separate.

### S14 — Different period (R3)
Given two otherwise identical services have different due dates
When the team checks grouping
Then the services stay on separate bills.

### S15 — Combined ceiling (R4)
Given 180 short services total USD 999,999.99 and each is positive
When the team issues the group
Then one combined invoice opens.

### S16 — One service too many (R4)
Given 181 services cost USD 1 each on one due date
When issuance runs
Then the group stays unissued with all dates intact.

### S17 — One cent too much (R4)
Given two services total USD 1,000,000.00
When staff issue the pair
Then neither schedule advances.

### S18 — Zero line (R4)
Given one service costs USD 20 and a second is discounted to zero
When issuance runs
Then the whole group waits for review.

### S19 — Long descriptions (R4)
Given two services produce a combined bill of 690,001 bytes
When staff attempt issuance
Then the group needs shorter descriptions before issue.

### S20 — Description boundary (R4)
Given a valid pair produces a combined bill of exactly 690,000 bytes
When staff issue it
Then the bill fits the description limit.

### S21 — One cent per service (R4)
Given two USD services each cost one cent
When the group is issued
Then the two-cent invoice opens.

### S22 — Last service date (R5)
Given a monthly plan ends on its April 30 due date and has a USD 5 discount
When the April bill opens
Then the plan ends with one more billed period and no remaining discount.

### S23 — Single charge (R5)
Given a one-time bill opens today
When the plan advances
Then the plan ends with no next date.

### S24 — Unpaid renewal (R5)
Given a monthly service has a June 1 discount and no end
When the June invoice is issued before payment
Then the plan advances to July 1 without the discount.

### S25 — Mixed renewals (R6)
Given a first monthly service and a quarterly renewal share a date
When staff issue the pair
Then the invoice identifies the new service and preserves each frequency and tax.

### S26 — Older single bill (R6)
Given an older monthly invoice lists one plan without a service breakdown
When the team reviews its billing terms
Then the original plan and period still identify that service.

### S27 — Duplicate issue (R7)
Given a June 1 invoice already exists for one member
When another reviewer submits the same group
Then no duplicate invoice or second advance occurs.

### S28 — Missing profile (R7)
Given a due plan refers to a removed profile
When the daily review runs
Then the plan keeps its due date and no bill opens.

### S29 — One group fails (R7)
Given one group is oversized and another client has a valid bill
When the scheduler runs
Then the other client receives a bill and the oversized group remains outstanding.

### S30 — Canceled plan (R7)
Given a June 1 plan was canceled before issue
When the June 1 scan runs
Then the canceled service receives no invoice.

### S31 — Completed period (R7)
Given a plan has moved from June 1 to July 1
When a delayed request still asks for June 1
Then no July invoice is created by that request.

### S32 — Forecast versus annual rate (R8)
Given on January 1 a USD 10 monthly plan due today has USD 1 tax and a USD 2 first discount with no end and no other services and no other plans
When staff review scheduled revenue
Then annual revenue is USD 120, the forecast is USD 118 and January’s amount is USD 9.

### S33 — Lost revenue (R8)
Given one canceled USD 30 quarterly service and one active CAD service are on file
When staff view the USD forecast
Then lost annual revenue is USD 120 and projected USD receipts are zero.

### S34 — Single forecast date (R8)
Given a USD 50 one-time plan due today is the only service and has USD 5 off and USD 2 tax
When staff view the forecast
Then the forecast includes USD 45 and annual recurring revenue is zero.

### S35 — Missing client (R7)
Given a due service has no client profile
When the billing scan reaches it
Then no invoice opens for the missing profile.

### S36 — Currency split (R3)
Given one client has two active USD plans and one EUR plan due June 1
When the first notice window for all three opens
Then one USD invoice and one EUR invoice qualify.

### S37 — Paused companion (R3)
Given an active monthly plan and a paused quarterly plan share a date and currency
When the monthly notice opens
Then the paused service stays off the invoice.

### S38 — Browser closed (R7)
Given a practice plan is eligible and no staff member has the dashboard open
When the next scheduled review runs
Then the plan enters invoice review.

### S39 — Late first-day change (R7)
Given live issuance already completed for today after release
When staff add a due service and the next daily cycle runs tomorrow
Then the following day’s review includes the late plan.

## Connections

[Prices and renewals](prices.md) · [Client reminders](../email.md) · [Automatic payments](autopay.md)
