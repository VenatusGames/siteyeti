# Single Stripe sandbox autopay

Manual only. This sends real Stripe **test API** requests and creates one USD 1.00 test payment per successful invocation. Use a dedicated sandbox without notification or webhook automations.

1. Use Node 22 and a disposable Firestore-only emulator for `demo-siteyeti` that supports named databases. Leave Functions, dashboards, other workers and email delivery stopped.
2. In a clean local process, require `GCLOUD_PROJECT=demo-siteyeti`, `FIRESTORE_EMULATOR_HOST=127.0.0.1:8787` (or the actual IPv4 loopback port), and an existing sandbox secret in `STRIPE_TEST_SECRET_KEY`. No key files, CLI secrets, debug logging or application credentials. Only the test secret prefix is accepted. The harness cannot identify the intended Stripe account from the prefix.
3. When authorized, from `siteyeti-dashboard/functions` explicitly opt in with `node smoke/stripe-autopay.mjs --run-one-stripe-test-payment`.

The harness creates a fresh named emulator database, enrolls a synthetic monthly plan using Stripe’s `pm_card_visa` fixture, and verifies one off-session charge, one paid ledger entry, a service and the next billing date. A repeat attempt must stop before another charge. It exercises backend settlement directly, bypassing browser checkout, real sign-in, security rules, scheduled delivery and webhook transport. The existing USD integration also declares US bank support. No bank method is used.

It attempts local consent revocation and closes Firestore. Discard the emulator after inspection. Sandbox customer, setup and payment records remain. A failure can occur after payment. Inspect the sandbox before retrying, since each invocation starts a new run.
