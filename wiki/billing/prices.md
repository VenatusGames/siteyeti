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
last_reviewed: 2026-12-30
---

# Invoice prices and renewals

## Purpose

Clients can see what they paid for each service and which discounts carry into renewal.

## Business rules

1. **R1**. Round rates to cents and quantities to thousandths, then round each line to cents. Free items retain their displayed price and contribute zero. Apply fixed or percentage discounts to each line first, then to the remaining invoice subtotal. Cap each saving at its eligible price and calculate tax after discounts.
2. **R2**. A scheduled charge equals the service price less its period discount plus the tax staff set. The discount leaves that tax intact. Later periods use the full price plus tax.
3. **R3**. Split the total paid, including tax and invoice savings, in proportion to each line after item discounts. Give leftover cents to the largest fractional shares, breaking ties in invoice order.
4. **R4**. The original invoice pays for the first period. Each positive recurring line starts its own monthly, quarterly or annual plan from the payment date. Keep item discounts, drop the invoice discount and divide tax within each frequency so the plans add up to the quoted renewal.
5. **R5**. The first payment for a standalone schedule adds the service to the client profile. Renewals skip that step. A combined bill can start new services alongside existing renewals.
6. **R6**. Round percentage discounts to two decimal places and the tax rate to three. For each renewal frequency, allocate tax in invoice order by rounding the cumulative tax share and subtracting tax already assigned.
7. **R7**. Ignore blank lines. For a service, accept 0.001 to 99,999 units at a rate of 0 to 99,999,999.99. A zero rate marks the service free. A free line may appear in the client profile without starting a paid renewal.

## Connections

[Invoice timing](schedules.md) · [Payment outcomes](outcomes.md)
