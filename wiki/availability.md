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
last_reviewed: 2026-12-30
---

# Service availability

## Purpose

Staff can rehearse billing without collecting client funds. The hosted development service offers test checkout, payment updates and a billing review every 15 minutes. Files have a separate service. The development billing service excludes email delivery.

## Business rules

1. **R1**. Hosted testing requires a signed-in password user with a designated sandbox address and a matching active client profile on the SiteYeti portal. Local practice uses a separate demo environment.
2. **R2**. Test and live payments keep separate customer records, saved methods and approvals. A bill linked to one environment cannot be collected in the other. Stripe updates must belong to the expected environment and account.
3. **R3**. Live billing is locked in this revision. The live rules require a separate release, the designated production account, permission for manual payments and a Stripe account enabled for charges. Autopay also needs separate permission.
4. **R4**. Under the live rules, manual billing enables daily invoice issuance. Payment checks continue with collection switched off. Clients can revoke permission even when new charges are disabled.

## Connections

See [billing](billing/index.md), [email](email.md) and [file delivery](files.md).

## Open questions

Which separately operated file and email services are currently available to clients?
