---
title: Invoice prices and renewals
type: capability
status: draft
sources:
  - siteyeti-dashboard/functions/amounts.js
  - siteyeti-dashboard/functions/invoice-items.js
  - siteyeti-dashboard/functions/billing-core.js
  - siteyeti-dashboard/functions/group-billing.js
  - siteyeti-dashboard/functions/stripe-settlement.js
  - siteyeti-dashboard/functions/payment-policy.js
last_reviewed: 2026-12-31
---

# Invoice prices and renewals

## Purpose

Clients can see what they paid for each service and which discounts carry into renewal.

## How it works

Staff price the initial work. When the client pays, SiteYeti divides the receipt across the services and schedules each eligible renewal separately.

## Business rules

| # | Rule |
| --- | --- |
| R1 | Round rates to cents and quantities to thousandths, then round each line to cents. Free items retain their displayed price and contribute zero. Apply fixed or percentage discounts to each line first, then to the remaining invoice subtotal. Cap each saving at its eligible price and calculate tax after discounts. |
| R2 | A scheduled charge equals the service price less its period discount plus the tax staff set. The discount leaves that tax intact. Later periods use the full price plus tax. |
| R3 | Split the total paid, including tax and invoice savings, in proportion to each line after item discounts. Give leftover cents to the largest fractional shares, breaking ties in invoice order. |
| R4 | The original invoice pays for the first period. Each positive recurring line starts its own monthly, quarterly or annual plan from the payment date. Keep item discounts, drop the invoice discount and divide tax within each frequency so the plans add up to the quoted renewal. |
| R5 | The first payment for a standalone schedule adds the service to the client profile. Renewals skip that step. A combined bill can start new services alongside existing renewals. |
| R6 | Round percentage discounts to two decimal places and the tax rate to three. For each renewal frequency, allocate tax in invoice order by rounding the cumulative tax share and subtracting tax already assigned. |
| R7 | Ignore blank lines. For a service, accept 0.001 to 99,999 units at a rate of 0 to 99,999,999.99. A zero rate marks the service free. A free line may appear in the client profile without starting a paid renewal. |

## Acceptance scenarios

### S1 — Discount order (R1)
Given two USD 10 items include a 10% saving on the first and a USD 4 invoice discount
When staff apply 10% tax
Then the invoice shows USD 15 before tax and USD 16.50 due.

### S2 — Capped discount (R1)
Given a USD 5 item has a USD 9 discount beside a USD 20 free sample
When staff calculate the total
Then the saving stops at USD 5 and both items contribute zero.

### S3 — Fractional quantity (R1)
Given a USD 1.0054 rate applies to 1.2344 units
When staff calculate the line
Then the line costs USD 1.25.

### S4 — One discounted period (R2)
Given a USD 50 monthly charge has USD 4 tax and a USD 10 discount
When staff issue this period
Then this bill is USD 44 and the next scheduled amount is USD 54.

### S5 — Tie for a cent (R3)
Given two USD 1 lines share a one-cent invoice discount
When the payment is allocated
Then the first receives USD 1 and the second USD 0.99.

### S6 — Unequal shares (R3)
Given a USD 1 and USD 2 service share a one-cent invoice discount
When payment is recorded
Then the services receive USD 1 and USD 1.99 respectively.

### S7 — Renewal amount (R4)
Given a monthly USD 100 service has USD 10 item and USD 20 invoice discounts with 10% tax
When the first payment settles on June 5
Then the next renewal is USD 99 on July 5.

### S8 — Mixed service history (R5)
Given a combined bill includes new design and an existing hosting renewal
When the client pays it
Then only design is added to the service list.

### S9 — Standalone plan (R5)
Given a first standalone scheduled charge has a future renewal already set
When the charge settles
Then the profile gains the service without a duplicate plan.

### S10 — Renewal tax tie (R6)
Given two monthly lines of USD 0.05 share USD 0.01 in renewal tax
When payment creates their schedules
Then the first carries USD 0.01 tax and the second carries zero.

### S11 — Precision (R6)
Given a USD 100 line has a 1.234% discount and 5.0004% tax
When staff calculate the total
Then the discount is USD 1.23 and tax is USD 4.94.

### S12 — Minimum service (R7)
Given a named service has 0.001 units at USD 10
When staff record the purchase
Then the profile shows 0.001 units.

### S13 — No quantity (R7)
Given a named service has zero units
When staff record it
Then the line requires correction.

### S14 — Largest service (R7)
Given a named line has 99,999 units at USD 99,999,999.99
When staff prepare that service record
Then the service passes the quantity and rate checks.

### S15 — Excess quantity (R7)
Given a service has 99,999.001 units
When staff record it
Then the quantity is refused.

### S16 — Excess rate (R7)
Given a service has one unit priced at USD 100,000,000
When staff record it
Then the price is refused.

### S17 — Free service (R7)
Given a paid invoice includes a named zero-rate monthly extra and a blank line
When the payment posts
Then the free extra appears once without a renewal and the blank line is omitted.

### S18 — Negative rate (R7)
Given a service has one unit at minus USD 0.01
When staff record it
Then the price requires correction.

### S19 — No billable value (R3)
Given a free sample is the only line with no tax or other amount
When staff review its allocation
Then the free line has zero paid against it.

### S20 — Several renewal dates (R4)
Given a client pays for monthly, quarterly and annual services on April 5
When the first receipt posts
Then the three next dates are May 5, July 5 and April 5 next year.

### S21 — First bill from existing work (R5)
Given the first scheduled bill comes from an earlier purchase already on the profile
When the renewal settles
Then the team sees no duplicate service.

### S22 — Multi-week service (R5)
Given an initial standalone service repeats every two weeks
When the first scheduled payment settles
Then the new profile item states every two weeks.

### S23 — Negative discount (R1)
Given a USD 10 service has a fixed saving of minus USD 1
When staff calculate the price
Then the customer owes USD 10 before tax.

## Connections

[Invoice timing](schedules.md) · [Payment outcomes](outcomes.md)
