---
title: SiteYeti business wiki
type: index
status: draft
sources: []
last_reviewed: 2026-12-31
---

# SiteYeti business wiki

SiteYeti staff issue bills and share work with clients. Clients use the portal to manage payments and retrieve their files. This map covers the dashboard’s cloud functions. Check [service availability](availability.md) before promising a service to a client.

## Capability map

| Area | Decisions |
| --- | --- |
| [Service availability](availability.md) | Who can use the test service and what would permit real charges |
| [Billing](billing/index.md) | [Bill dates and grouping](billing/schedules.md), [prices and renewals](billing/prices.md), [checkout](billing/checkout.md), [autopay](billing/autopay.md), [payment outcomes](billing/outcomes.md) |
| [Client email](email.md) | Which portal changes and payment dates qualify |
| [Private files](files.md) | Who can deliver, retrieve and replace files |

## Cloud function review

The [service availability](availability.md) examples distinguish the current hosted service, local practice and the live release conditions. The following map covers the development source. Deployment and actual email delivery still need operational confirmation.

| Source | Entry point | Review |
| --- | --- | --- |
| [Development service](../siteyeti-dashboard/functions/index.js) | Hosted registrations | [Available services](availability.md#acceptance-scenarios) S14 |
| [Hosted practice](../siteyeti-dashboard/functions/stripe-hosted.js) | Client billing, Stripe notices and the quarter-hour review | [Access and updates](availability.md#acceptance-scenarios) S1–S2, S6, S8–S9, S18, S24 and S27 |
| [Local practice](../siteyeti-dashboard/functions/stripe-local.js) | Demo billing, Stripe notices and the local review | [Practice limits](availability.md#acceptance-scenarios) S3–S4, S19 and S25, [setup and withdrawal](billing/autopay.md#acceptance-scenarios) S28 and S55 |
| [Live service](../siteyeti-dashboard/functions/stripe-production.js) | Release decision, client billing, payment updates and scheduled collection | [Live permissions](availability.md#acceptance-scenarios) S10–S13, S15–S17, S20–S23 and S26, [checkout](billing/checkout.md#acceptance-scenarios) R2 and R6 |
| [Billing review](../siteyeti-dashboard/functions/stripe-worker.js) | Issue bills, check authorizations, reconcile payments and collect | [Schedules](billing/schedules.md#acceptance-scenarios) R1–R7, [autopay](billing/autopay.md#acceptance-scenarios) R1–R8 and [payment results](billing/outcomes.md#acceptance-scenarios) R1–R8 |
| [Client transfers](../siteyeti-dashboard/functions/file-api.js) | Upload, download, request a copy and withdraw | [File delivery](files.md#acceptance-scenarios) R1–R6 |
| [Portal changes](../siteyeti-dashboard/functions/notifications.js) and [reminder review](../siteyeti-dashboard/functions/billing-jobs.js) | Replies, document and site changes, dated reminders | [Email eligibility](email.md#acceptance-scenarios) R1–R8. The hosted billing schedule does not call the reminder review. |

Each example has a stable identity within its page. For example, [file delivery](files.md#acceptance-scenarios) S1 and [autopay](billing/autopay.md#acceptance-scenarios) S1 are different cases. Each page’s adjacent review records the supporting source, decision and observed result. Draft status means a person still needs to confirm the policy.

## Reference

[Glossary](glossary.md) · [Wiki conventions](CONVENTIONS.md) · [Code maintainability and readability](maintainability-and-readability.md)
