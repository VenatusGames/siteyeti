# siteYeti billing release checklist

The production portal checks availability through the authenticated billing callable. It exposes checkout only when the server explicitly enables it. The emulator endpoints remain test-only. The checked-in `functions/stripe-release.js` keeps server registration disabled outside the isolated billing package.

## Production rollout

The approved rollout enabled manual checkout, scheduled issuance and optional autopay on the production backend. Verify the running configuration before each release. The first empty cycle succeeded. Real payment completion, card authentication, ACH and Stripe-originated webhook delivery still require end-to-end verification. No client is automatically enrolled.

The isolated Firebase codebase `billing` exports only `stripeBilling`, `stripeBillingWebhook` and `stripeBillingCycle`. It uses the dedicated `siteyeti-billing` runtime identity in `us-central1`. Its server package sets `RELEASE=true` and uses `permissions(env)`. The earlier locked build fixed both collection permissions to false inside `runtime()`. Keep the separate notifications codebase out of billing deployments.

Check the actual Cloud Functions revision, service identity and secret bindings. Only the webhook should have the signing secret. Confirm that the scheduled worker is private and Cloud Scheduler uses authenticated invocation. An unsigned POST must return 400 and an unauthenticated callable request must be rejected. Verify delivery from Stripe separately. Confirm any failed deliveries during setup are retried after the receiver is ready.

The recovery sweep needs a collection-scope index on `stripeLiveInvoices` with `__name__` descending. Verify the unfiltered descending query in production as well as the watched-invoice and pending-consent queries. The Firestore emulator can pass without that production index.

## Checklist for a new deployment

The portal and billing functions target `siteyeti-327f1`. Keep payment collection disabled until the published dashboard, sign-ins, and billing flows have been verified and release is approved.

1. Review the two local, Git-ignored files `firestore.rules` and `rules.test.mjs` separately from the Git changes. The project needs the live invoice lock, server-only stripeLive collections and the redacted clients/{id}/liveAutopay projection. Compare with the deployed rules before an approved deployment. Never overwrite unrelated changes. A Git push will not apply these rules.
2. Review the account used by VGDev LLC and confirm it supports the intended currencies, cards, USD ACH instant verification, mandates and customer notices. Use a siteYeti-specific server key with the least privileges compatible with the account lookup, customers, setup intents, payment intents, charges, refunds and disputes. Leave the other application's keys, settings and webhook destinations alone. See [Stripe key practices](https://docs.stripe.com/keys-best-practices) and [ACH Direct Debit](https://docs.stripe.com/payments/ach-direct-debit).
3. Use [Firebase secret bindings](https://firebase.google.com/docs/functions/config-env) for SITEYETI_STRIPE_SECRET and SITEYETI_STRIPE_WEBHOOK_SECRET. Bind SITEYETI_STRIPE_CONFIG as a JSON object containing the matching account ID in `account` and the publishable key in `publishable`. The API key must be a restricted live key with Accounts Read for the identity check. Never place private values in Git, Pages or chat. Keep SITEYETI_MANUAL_PAYMENTS and SITEYETI_AUTOPAY unset.
4. Plan a dedicated [Stripe webhook destination](https://docs.stripe.com/webhooks) for the direct account, using the stripeBillingWebhook HTTPS URL in us-central1 for siteyeti-327f1. Use snapshot events compatible with 2026-12-16.endive. Include payment intent and setup intent status changes, charge failures, refunds including refund updates and failures, and dispute creation, updates and closure. Verify the destination's own signing secret. Keep the destination disabled until the receiver is deployed and verified. Website success messages never settle an invoice.
5. Verify that the callable returns 200 after client sign-in and the Billing page reflects the server settings. After review and explicit release approval, register only stripeBilling, stripeBillingWebhook and stripeBillingCycle with the approved permissions. The worker reconciles every 15 minutes. With manual checkout enabled it also issues scheduled invoices once per New York day, with a 10-minute lease and transactional invoice IDs. Review existing active schedules before enabling it. Leave the standalone issueBills scheduler, reminder functions and sandbox endpoints out of this deployment.

## Verification and rollout

Use the dashboard as the single source for invoice amounts and renewal dates. Do not create matching Stripe subscriptions or a second collection schedule. Autopay applies only to eligible bills on their due date. If a day is missed, review the open invoice for manual payment.

- Before real collection, exercise browser checkout, card challenges, ACH returns, consent setup and revocation, webhook delivery and duplicate suppression in a test environment. Confirm the shared account's unrelated events are ignored. Test the actual deployed permissions. Review the [off-session consent terms](https://docs.stripe.com/payments/save-and-reuse) and require fresh live consent for every service.
- Only after separate approval, replace the staged collection lock with the reviewed `permissions(env)` code and set SITEYETI_MANUAL_PAYMENTS to `enabled` for manual checkout. Leave SITEYETI_AUTOPAY unset until recurring payments are approved. Autopay requires both settings to be `enabled` on the callable and scheduled worker. Apply configuration changes to the affected functions together.
- To pause new collection, disable both settings on the callable and worker while keeping recovery, webhooks and revocation available. Previously submitted payments may still settle. Avoid reissuing invoices to recover an unknown result.
- Decide which date governs payment recognition. The current dashboard records the first verified local posting time. No accounting policy change has been made. Review how to treat taxes, returns and service delivery independently.
- The recovery limits and diagnostic lookup procedure are in [STRIPE-LOCAL.md](./STRIPE-LOCAL.md). For live records use stripeLiveInvoices and stripeLiveConsents in place of the test collections. Dispute appeals, prevented disputes and incomplete provider history require review.
