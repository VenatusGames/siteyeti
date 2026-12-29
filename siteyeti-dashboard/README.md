# siteYeti dashboard

This source directory and its production output at `../portal/` belong to the same `portal` branch checkout. Only the production files are served at `https://siteyeti.dev/portal/`. The homepage is managed separately on `main`. The workspace-specific `firestore.rules` and `rules.test.mjs` contain real account addresses and are kept locally. Restore them from a private backup before testing or deploying access changes.

## Site Portal

Under **Sites → Edit**, assign a client, select **Site**, and enable **Site Portal**. Save and open **Site Portal → Connect this site** on the site card. Copy its connection code and download the connector and [integration guide](site-portal.md). Each site needs a one-time integration with its own protected routes.

Clients with an enabled site can open **Site Portal** in the sidebar, choose the site and select **Add user**. The same page lists users and lets clients reset passwords or revoke access. Admins manage users from **Sites → Site Portal**. Employee accounts stay separate from dashboard access. Resetting or revoking access removes the old identity’s authorization. Its underlying Firebase Authentication record remains. No password is stored in Firestore or sent by email.

## Production Firebase configuration

1. Open [siteyeti-327f1](https://console.firebase.google.com/project/siteyeti-327f1/overview). Use the existing [Web app](https://firebase.google.com/docs/web/setup) in Project settings. Leave Firebase Hosting unchecked.
2. Enable [Google sign-in](https://firebase.google.com/docs/auth/web/google-signin) and [Email/Password](https://firebase.google.com/docs/auth/web/password-auth) under Authentication → Sign-in method. Choose a support email. Under Authentication → Settings → Authorized domains, add `siteyeti.dev` and `localhost` for local testing. Add a www hostname only if you serve the dashboard there too.
3. Use the existing [default Firestore database](https://firebase.google.com/docs/firestore/quickstart) in Native mode, with production rules. The tests use the Standard edition emulator. No seed data is necessary.
4. Review `firestore.rules` and run `npm test`. This uses the Firebase CLI and Java with the local emulator only. Publish the rules to this dedicated project in the Firestore Rules tab or with `firebase deploy --only firestore:rules --project siteyeti-327f1`. Publishing replaces the existing default database rules. Merge first if the project already contains another app.
5. Assign the Firebase Web app configuration object to `window.siteYetiFirebase` in `config.js`. Only use the public SDK values. Never include an OAuth client secret, service account, admin credentials or private key.
6. Run `npm ci` after a fresh checkout, then `npm run build` here. The build writes `dist/` and copies the production files into `../portal/`. Run `npm run build:pages` from the repository root. Review and commit the source and output together on `dev`, then push to `origin dev`. GitHub Actions mounts that build at `https://siteyeti.dev/portal/` alongside the published homepage.
7. Verify each staff account and an unrelated Google account before entering real information. The sign-in page and static code are public. Firestore rules govern all team data. Firebase Authentication may show a successful Google sign-in for a non-member, but the dashboard will deny access. Update the server rules and emulator tests together when membership changes.

## Working with the dashboard

### Branded email

Open **Email** or **Email Client** on a profile. Choose a starter or shared template. Use one recipient address and edit the subject, headline, body, button and signature. The preview substitutes `{{name}}` and `{{company}}`. With empty fields those become “there” and “your business”. Saving a template stores the text you entered, including any literal names you type into the subject or body. Use the placeholders when reusing content.

Select **Review & send** to check the address and subject. **Authorize & send** opens Google and sends immediately after approval from `vgdevmail@gmail.com`. The dashboard checks the verified Google identity and sends through that exact Gmail mailbox. An incorrect account cannot send. The separate sign-in is in memory only. Your dashboard session stays signed in. Team access alone does not grant mailbox access. Do not share mailbox passwords or paste credentials into the app.

Before the first live send, confirm that [Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com?project=siteyeti-327f1) is enabled for the Firebase project and Google sign-in is active. In [Google Auth Platform](https://console.cloud.google.com/auth/overview?project=siteyeti-327f1), configure app branding and the [Gmail send scope](https://developers.google.com/workspace/gmail/api/auth/scopes). If using the external testing audience, add the sending account as a test user and ensure any required dashboard sign-ins can use the app. No service account key or Gmail app password belongs in GitHub Pages.

Publish the reviewed Firestore rules with the new staff-only emailTemplates collection before using this version. Run `node --test mail.test.mjs` for local tests using a simulated transport. Review the sender and recipient before a real send. Check Gmail’s Sent folder before retrying any ambiguous result. Messages are sent as HTML and plain text with the mascot embedded. Replies return to Gmail and are separate from portal chat.

### Potential Clients and Outreach

Open **Clients** and switch between the **Clients** and **Potential Clients** tabs. Each tab keeps its own search and overdue filter. Choose **New Potential Client** to start with that status selected, or use **Edit Profile** to move an existing client between tabs. New potential clients start with portal access off unless you enable it. Changing an existing profile’s category leaves its login, billing and portal access unchanged.

Under **Demos**, select a published demo and choose **Link Demo**. Links stay with the profile after conversion. Sharing a link or password is a separate step. If the package changes, check the new version and unlink and relink it before sharing. Unlinking does not revoke demo access.

Under **Emails**, admins can view the subject, recipient, timestamp and responsible admin. **Review & Send** identifies the profile that will receive the record. A unique matching email or an explicitly selected profile without a login email can be linked. Only successful dashboard Gmail sends are logged automatically. Acceptance does not establish delivery or open status. Check Gmail Sent before retrying an uncertain send. Use **Log Sent Email** for missing, older or external entries. This records metadata only. It sends nothing and never imports inbox contents or automated reminders.

### Client pictures

In **Clients**, create a profile or open an existing profile and click its camera icon. Choose a JPG, PNG or WebP up to 10 MB. **Fit** keeps the whole image on a white square. **Fill** crops it to the square and lets you adjust the position. Click **Save** to share the picture or **Remove** and **Save** to restore the default.

The browser saves a 256 × 256 JPEG thumbnail on the client profile. The original stays on the device. Only admins can change the picture. The client directory, profile, message cards and the matching client’s portal use the same thumbnail.

### Services, purchases and responsibilities

Open **Clients → View profile**. The **Services** tab shows recurring items and **Purchases** shows one-time items, newest first. **Import products** accepts a mix of both and routes each item by its saved frequency. A product can be imported once per profile. Each item keeps a copy of its price, quantity, free offer, frequency and description. **Add service** and **Add purchase** create custom items. Editing the frequency moves an item between tabs and keeps its linked responsibilities.

Service totals group active recurring items by currency and frequency. Purchase totals exclude archived purchases. Set a purchase to **Ongoing** or **Fulfilled** beside its name. Both count toward the total. Tracking these amounts does not issue invoices, collect payments or change revenue. Under **Responsibilities**, track a general task or link it to an item, add an owner and due date, and check it off when finished. Expand **Completed** to reopen it. Deleting an item keeps its responsibilities.

**Mark paid** on a signed invoice saves the payment and the linked client's items together. Each line gets its own entry, even when two lines have the same name. One-time items appear as ongoing purchases. Recurring items appear as active services. Entries show the invoice number and the amount paid on that invoice. The payment is split in cents, proportional to each line after item discounts, including any invoice-wide discount and tax. An introductory discount affects the first payment only. Future renewal terms remain on the invoice.

Invoice-linked entries allow name, details, status and fulfillment changes. Their prices, quantities and frequencies come from the invoice. **Mark unpaid** reverses a mistaken payment and removes that payment’s linked entries and their fulfillment status. Issued renewals prevent reversal of the original payment. Manual entries and responsibilities remain. This applies to newly recorded payments and to paid invoices when first linked to a client. Previously paid linked invoices are left as they were.

Only admins can read or change these records. They sync under `clients/{clientId}/work` even for clients without login access. Deleting the client removes the profile from the dashboard and retains the records under the old client ID.

### Client notes

Open **Clients → View profile → Client notes** to add a private note for the admin team. Titles are optional. Open a card to read the full note, edit it, pin it or delete it for everyone. When there are multiple notes, search by text or editor. The credit shows the last editor’s reply name or verified email and the time of the latest edit.

Notes live in a separate admin-only collection under each client ID. They never appear in Support or trigger client notifications. Deleting a profile leaves its notes stored under the old ID, outside the active client directory.

### Unread messages

**Messages** shows the total unread count and a count on each conversation. Clients see their count on **Support** and **Message siteYeti**. Viewing the latest message marks the conversation read for that login across devices. Other admins keep their own counts. Until the first read, incoming messages since that login’s last reply count as unread. Counts above 99 display as 99+.

### Automatic client notifications

The client sidebar has **Settings → Email notifications**. The switch defaults to on for active profiles with a linked email and applies across their portal logins. Profiles without an email only receive portal updates. Manual staff emails are independent of this preference.

After activation, Firestore triggers send staff replies, invoice status and signature updates, proposal shares and withdrawals, and visible site or tool changes. Chat emails include the staff reply. Document notices link to the authenticated portal and omit financial details. Draft saves, a client's own actions, and routine health checks are silent. The sender is `notifications@siteyeti.dev`. Replies go to `vgdevmail@gmail.com` and stay in Gmail.

**Setup before launch**

1. Add `siteyeti.dev` in [Resend Domains](https://resend.com/domains). Follow [Resend's Namecheap guide](https://resend.com/docs/guides/dns/namecheap) to add the exact sending records, preserving existing website and inbox records. Verify the domain and create a sending-only [API key](https://resend.com/api-keys) restricted to it.
2. Confirm the project supports [Firebase Functions deployment](https://firebase.google.com/docs/functions/get-started). From `siteyeti-dashboard`, run `npm --prefix functions ci`. Store the key at the hidden prompt with `firebase functions:secrets:set RESEND_API_KEY --project siteyeti-327f1`. Keep the key out of client code, Git and chat.
3. Review the local, Git-ignored `firestore.rules` and `rules.test.mjs`. The document `clients/{id}/preferences/notifications` permits only the active linked client to get, create or update their own boolean `emailEnabled` and server timestamp `updated`. Run `npm test`, `node --test dashboard.test.mjs mail.test.mjs` and `npm --prefix functions test` locally.
4. When approved for release, publish the reviewed rules and the dashboard build before enabling email. Verify Settings saves and survives a reload. Deploy the backend separately with `firebase deploy --only functions:notifications --project siteyeti-327f1`. This activates real notifications for future qualifying events. Verify delivery with a controlled account and check that switching off suppresses the next email.

Delivery uses [Resend idempotency keys](https://resend.com/docs/dashboard/emails/idempotency-keys) for duplicate events. The handlers recheck client access, the current destination and preferences on each attempt. Review Firebase logs and Resend delivery records for failures.

### Clients and access

Create a profile under **Clients → New client** with just a name. Profiles without a login stay private. Choose one or both methods on the saved profile.

**Delete client** on a profile permanently removes the profile and username lookup and closes the conversation. The Firebase Auth identity remains without access. Admins keep the named conversation as a read-only archive and retain invoices, proposals, sites and expenses. A new profile using the same email starts with a different ID and no access to the archive. For recurring expenses, choose who should cover future renewals when recording the next payment.

Client, proposal and invoice deletions require confirmation. Cancel or press Escape to keep the record. Deleting a document removes its signatures and makes it unavailable in both dashboards. Keep paid and scheduled invoices for the billing history. Use Billing to correct payments. Invoices and proposals can be deleted independently.

- **Add login email** assigns a Google account. Clearing the email removes Google access.
- **Set username & password** works without a Google account. Pick a unique username of 3–40 characters, starting with a letter or digit, and a password of at least 12 characters. Share the credentials privately. Use **Manage username** to replace or remove the login. The dashboard cannot display a saved password.

Check **Enable portal access** and have the client sign in at `/portal/` or use the copied portal link. Changing a login transfers access to the entire linked history. **Disable access** blocks future reads through both login methods, including direct proposal links. Copies already downloaded cannot be recalled.

Firebase Auth manages passwords under random internal email aliases. An exact username lookup can reveal whether that name exists and its random alias. Directory listing is blocked. Choose non-sensitive usernames. Only the password account UID assigned by an admin can open the profile through this method. Replacing a login creates a new UID. Previous identities remain in Firebase Authentication without access to that profile. For recovery, have an admin replace the login.

Each profile has its own conversation. Standalone chat and proposal links cannot grant access. Use **Link invoice** to attach earlier invoices, and **Sites → Edit** to assign existing sites. Linked active sites and tools, shared proposals and issued or paid invoices are visible in the portal. Drafts stay with the team. Check the recipient and all contents, including notes and signatures, before linking an issued record.

### Billing frequency and payment

Products and individual lines default to one-time. Each monthly, quarterly and annual charge appears once on the first bill. The renewal totals for each period include item discounts and tax. Document-wide discounts apply to the first bill only. When recording the first payment on a linked invoice, confirm the service start date. Each nonzero recurring line creates a separate renewal schedule. No money moves through this dashboard.

Invoice cards on both dashboards show the payment status, due or payment date, an item preview and the full total. Only staff see drafts. Overdue items remain marked **Unpaid** until staff record payment. Invoices issued by countersigning a contract start at **Awaiting payment** and keep the approved scope and pricing locked. The following signature steps apply to standalone and older draft invoices.

1. Link a client profile and choose **Issue**. The invoice becomes read-only and the card shows who still needs to sign. Enable the client’s portal login so they can sign.
2. Each party opens **Sign → Sign invoice** and draws or types their own signature. Either side can sign first. The final button saves the image, authenticated account ID and server timestamp. Signing does not transfer money. Existing open invoices require both new signatures. Earlier paid invoices retain their paid status.
3. Once both parties sign, the card shows **Awaiting payment**. Staff select **Mark paid** after receiving the full payment. **Mark unpaid** reverses payment and preserves the signatures.
4. To revise an issued invoice, open it and choose **Edit invoice**. Confirming returns it to draft, removes it from the Client Portal and clears both signatures. Save and issue it again for fresh signatures.

**Delete** permanently removes the selected invoice or proposal from both dashboards after confirmation. A linked document remains separate. Use **Manage** in Billing to record a waiver, refund or correction. Previously downloaded copies stay with their recipients.

### Shared product library

Open **Products → New product** to set the name, description, unit price, currency, quantity, free status and billing frequency. A product added to a proposal starts as optional. Set **Required** on the individual proposal line. **Save as product** leaves the line discount and requirement on the original document.

Use **Add products** in an invoice or proposal, search the library and select one or more products. The picker shows matching currencies and free products. Each line is an editable copy. Updating or deleting a product never changes saved documents. The Firestore rules for `products` must be published with this build.

### Search

Search Sites by name, domain or linked client. Search Clients by contact, email, username or a linked site. Proposals and Invoices match document numbers, services, saved client names and current profiles. Messages matches clients and email addresses. Billing matches clients and services. Combine words to narrow the results. Each list keeps its own query until you clear it, refresh or sign out.

### Client Files

Admins open **Clients → Profile → Files → Share Files**, choose files, and confirm the recipient. A ZIP works well for a logo suite. Clients open **Files** below **Documents**. Transfers are available for 24 hours. **Request Again** flags the original file in the admin directory and adds a count beside Clients. Open the request and use **Send Again** to upload a fresh copy. Keep originals elsewhere. No email is sent.

**Remove** revokes future downloads and hides the entry. The private Iowa bucket uses one-day lifecycle deletion with soft delete disabled. Actual cleanup is asynchronous. Metadata remains in Firestore, including the filename, client ID, size, timestamps, and request status. Avoid sensitive filenames. Already downloaded copies cannot be recalled.

Each transfer requires Firebase authentication. Only the verified team can write files. Downloads also allow the current, active profile’s Google login or bound password UID. The server checks access and expiration and returns an attachment without exposing a public link. Files are not malware-scanned. The server reserves up to 25 MB per file, 2 GB or 600 uploads and 750 MB or 3,000 downloads per UTC calendar month across the team. Failed attempts can consume reservations. These limits do not cap the Google Cloud bill, including requests, builds, other projects, or Firestore usage.

The file API is a separate functions codebase. Run `node functions/build-files.mjs` from this folder to stage only the transfer modules in ignored `functions/.firebase/transfers` using the local rules’ team list. Regenerate and redeploy the isolated transfer function whenever the team allowlist changes. Never put the generated team list into Pages or source control. Use `node --test functions/test/file-service.test.js` for offline checks.

### Planning and navigation

The admin **Planning** group contains **Planning Notes**, **Project Manager** and **Calendar**. Select a project card to edit its status, priority, owner, client, notes and deadline. Search by project, client or assignee. Project and event edits use revisions to prevent overwriting a teammate’s changes.

Select a date to see open invoice deadlines, recorded payments, project deadlines and team events. A payment replaces the open due item on the calendar. Invoice events link to the source record. Projects and events can be edited from the selected day. Payment dates follow Revenue’s local dates. Custom event times display as entered without timezone conversion.

On **Overview**, the **Planning Notes** widget shows up to three shared notes, pinned first. Select **New note** to share a note with every admin. Open a card to read, edit, pin or delete it. Choose **View all** to search titles, note text and the most recent editor. Pins and deletions apply to the whole team. Notes use your saved reply name or your account email. If someone else saves first, copy your draft before reopening the latest version.

The admin sidebar groups **Demos** and **Email** under **Marketing**.

Drag the dotted handle left to close the sidebar or right to open it. On mobile, drag up or down from the bottom edge of the navigation. You can also click, tap or use the keyboard. The browser remembers each account’s preference.

### Billing

The default build keeps online payments locked. See the [Stripe release checklist](STRIPE-RELEASE.md) for production controls and the [sandbox guide](STRIPE-LOCAL.md) for local testing. Keep this dashboard as the only billing schedule for these invoices.

Use **Billing** in the admin sidebar or open Billing from a client profile. The portal and Documents use the same invoices. Balances include signed open invoices and scheduled bills. Unsigned, processing, waived and refunded amounts are excluded. Switch currencies to review each balance separately.

1. For a new agreement, use the proposal and contract workflow. For external payments, confirm receipt in **Documents → Invoices** or **Billing → Overview**. Stripe payments update automatically after verification. Check the service start date and next bills before saving. Recurring schedules for the same client, due date and currency share one invoice when the earliest notice window opens. One-time schedules stay separate. Each service keeps its own renewal dates. New schedules added after issuance cannot change the existing bill. Prior payments are not backfilled.
2. For an existing arrangement, select **New bill**. Choose a client and product or enter a custom item. Set an agreed amount, fixed tax per bill, any next-period discount, deadline and frequency. Options include one-time, weekly, monthly, quarterly, six-month, annual and custom intervals in weeks or months. Confirm client agreement before saving. Scheduled bills issue without new signatures.
3. **Recurring Bills** lets admins edit future terms, pause, skip a period or cancel. These actions leave issued invoices unchanged. Edit the next date before resuming if missed periods should stay unbilled. Check **Past Due** for invoices beyond the grace period. Review service manually before taking action.
4. Confirm the full amount externally before recording payment. Use **Transactions** to review receipts and the staff-only activity log. Use **Manage** to record processing, failure, a waiver, a dispute, a full refund already sent, or a reversal of a recording error. A refund preserves processing fees and leaves future bills in place. Cancel the schedule separately when appropriate. Enter only a payment reference, never banking or card details.
5. Clients can view bills in **Documents → Invoices** or **Billing**, and download receipts in **Payment History**. **Set up autopay** offers eligible services in the selected currency together. The client reviews dates and amounts, explicitly agrees and enters a payment method once. **Payment Methods** also supports per-service setup and cancellation. A combined invoice requires one shared authorization and method covering every line. Otherwise pay it manually. To consolidate separate approvals, turn them off and enroll together before the next bill is issued. Paying early skips the automatic charge. Authorizing a new method excludes already issued bills.

#### Operations

Schedules use New York calendar dates. By default a bill opens seven days before the deadline. Reminder offsets apply to issued bills. Combined bills use the union of service reminder days, with one delivery per invoice per day. Leave every included reminder field empty to disable schedule reminders. Admin sessions also check for due periods on sync and every minute. The first sorted schedule ID and the due date identify the invoice. Issuance advances every included schedule in one transaction. The combined checkout limit is 180 services and 99,999,999 minor units. Review oversized groups manually.

Scheduled functions are a separate deployment from the static build and Firestore rules. Until enabled, leave an admin dashboard connected or open it to catch up on missed periods. When enabled, **stripeBillingCycle** issues bills daily and checks for authorized renewals every 15 minutes. Use **issueBills** only for a separate deployment without the Stripe worker. **remindBills** requires separate email configuration and respects client preferences.

Revenue excludes tax, deducts recorded payment fees and offsets full refunds in the refund month. Projected revenue uses active schedules. It is separate from cash received.

### Revenue and expenses

Admin **Overview** shows all-time net income for the selected currency, calculated from paid revenue excluding tax minus recorded expenses. **Revenue** includes billing analytics for the selected period. The invoice status panel always covers all invoices in that currency, so older outstanding balances stay visible.

**Revenue** shows paid invoice revenue excluding tax, recorded expenses, net profit or loss, and margin for the selected currency and period. The monthly chart compares revenue and expenses or shows profit and loss. Select a month for exact amounts. **All time** includes the entire history in totals and the last 12 months in the chart. Outstanding invoices appear separately.

In a client profile’s **Overview**, **Client Finances** defaults to **Lifetime**. Select a period and currency to see receipts including tax after refunds and reversals, costs from paid expenses and recorded processing fees, and net profit or loss excluding tax. These use the same dates as **Revenue**. **View Expenses** opens the client’s expense records across all dates in the selected currency.

In **Revenue → Expenses**, use **Assign to** when adding a paid cost or scheduling a bill. Choose a client or **VGDev LLC** for company expenses, including existing overhead. Select **Assigned to** on any expense to change its owner. Reassigning a paid entry affects just that payment. Changing a schedule applies to its next payment and future renewals. Filter by owner to narrow both the list and expense totals.

Marking a recurring cost paid saves a payment and schedules the next renewal. In **Payment history**, filter by month and choose **Remove entry** to correct one payment without changing the schedule. The month selector only affects history and its subtotal. On a scheduled expense, **Remove** lets you skip one payment or stop future renewals while retaining past payments. These changes only affect siteYeti records. Contact the vendor for cancellations and refunds.

Only recorded payments reduce net income. Recurring estimates use the active schedules. Staff share these records and clients cannot see them.

### Documents

The admin **Documents** section has **Proposals**, **Contracts**, **Invoices** and **Signed Documents** tabs. Clients see **Proposals & Contracts**, **Invoices** and **Signed Documents**. Each proposal card opens one document with the proposal followed by its attached agreement. Overview shortcuts open the corresponding tabs.

In **Documents → Contracts**, edit the default VGDev LLC agreement, create a new template or duplicate an existing one. Templates are private to staff. The starter language assumes a business engagement and needs legal review for the applicable jurisdiction, including termination, recurring charges, ownership, electronic consent and liability limits.

Every new or reused proposal starts with the current default. Use **Contract** in the editor to select a template, then **Review or customize terms** to change only this proposal. Saving captures a separate copy. A reopened draft keeps its saved copy until you choose another version. Review the client’s legal name, business contact information and agreement before sharing. The client can read the complete contract before approving any items.

Discounted prices show the original amount crossed out on the left. Line amounts include quantity. The original total includes tax on the same items before any discounts. Recurring prices reflect item discounts, while document discounts apply only to the first bill.

Mark a priced item **Free** to show its original line amount crossed out beside **Free**. A free item without a recorded price shows **Free** alone. Free items contribute zero to subtotals, tax and renewals. Free products can store an optional original unit price, which carries over to documents in the same currency.

**Open** displays the saved proposal as a read-only document. **Print / PDF** includes the branded proposal, pricing, notes and any recorded decisions. The linked contract starts on a separate page immediately after the proposal. Workspace actions and private review links stay off the printed page. Clients make selections in **Documents → Proposals & Contracts → Review** or via their review link.

In **Documents → Contracts**, use **Preview** on a template card to see the branded agreement. The desktop editor previews changes while you type. Use **Preview** on smaller screens or **Preview contract** in Proposal Studio to see the formatted terms before saving.

To refresh an unsigned draft or shared proposal, open it and select **Update contract**. This appears only when the attached terms differ from the linked template or an older proposal has no contract. Compare **Current terms** with the preview before selecting **Use latest template**. This replaces any custom wording on this proposal. The price and review link stay the same. Clients already reviewing the proposal must confirm their choices again. Signing locks the terms.

After countersigning, all completed agreements appear under **Documents → Signed Documents**, newest first. Each includes the proposal, item decisions, approved pricing, contract and all three signatures. Declined items are excluded from totals. Search by client name, contact, email, contract title or proposal number. The search covers current profile details and names saved on the original proposals.

You can also find **Signed contracts** on the admin client profile or open **Documents → Signed Documents** in the Client Portal. Each card opens a read-only copy. **Download PDF** creates a file locally in the browser with the approved proposal first, then the saved contract terms and both signatures. The client sees only active proposals linked to their own profile. Revoking access hides the client copy, and deleting the original proposal removes the signed contract from both portals.

Use **Edit** on a draft. For an unanswered proposal, confirm withdrawal to edit and then share it again. **Reuse** opens a new draft with a new number and date. It copies all original items, their requirements, pricing, discounts, tax, currency and sender details. The client, billing address, notes, signatures and client decisions start blank. Check the item text before sharing with another client. Completed proposals keep their original decisions.

1. Select **New proposal** from an enabled client profile. Each item defaults to **Optional**. Choose **Required** for work included with every acceptance. **Free** can be combined with either option and saves that line at zero. Notes, pricing and recipient information are visible to the client.
2. Save and close the draft. Select **Share proposal** to show it in the client portal. You can also copy the review link. When notifications are enabled, sharing also emails the linked client. Withdraw an unanswered proposal to edit it. Sharing again reuses the same URL and requires a current login for the linked profile.
3. The client decides on each optional item, then chooses **Draw** to sign by hand or **Type** to enter their full name. Changing the selections, signing method or signature resets consent. After confirming consent, the client selects **Sign and approve** to save the choices, signature, account ID and signing time together. Declining the proposal needs no signature and creates no invoice.
4. The client signs the attached agreement in the same document after approving the proposal. To resume, open **Documents → Proposals & Contracts** and choose **Sign contract** on the proposal card. Both sides can use **Print / PDF** to retain a copy with the decisions, signatures and signing times.
5. An admin opens **Documents → Contracts → Awaiting your signature**, reviews the approved work and selects **Countersign contract**. Countersigning for VGDev LLC issues one read-only invoice immediately, with a selectable deadline that defaults to 14 days. Both actions succeed or fail together. The invoice includes only approved items, with discounts and tax recalculated.
6. After receiving payment, select **Mark paid** in **Documents → Invoices**. Recurring items appear under **Services** and one-time items under **Purchases**. Marking the invoice unpaid removes those entries. The agreement remains signed. Save a PDF before deleting any proposal because deletion also removes the contract and its signatures.

Previously shared proposals without a contract retain the original approval and draft invoice process unless you use **Update contract** to attach the default agreement before approval. Existing signed proposals and invoices are unchanged.

**Awaiting signature** includes previously accepted or invoiced proposals without a recorded signature. The client can sign their original selections while the review link is active. This leaves existing invoices unchanged. **Signed** stays visible after conversion.

- Use **Save** before leaving the invoice editor. Saved invoices are shared between staff. The editor checks revisions on save. If another staff member edited the same record, keep a PDF copy of your changes before reopening it. Old offline browser records are not automatically uploaded.
- Print the invoice as a PDF to send separately. Reporting separates currencies and excludes tax from paid revenue. Billing charts use payment dates in your local time zone. Visitor analytics are not connected.
- **Sites** shows sandboxed live previews. Some sites block embedding. Use the site link to open them directly. The browser checks saved public URLs automatically on Sites and the four displayed entries on Overview, refreshing every five minutes while visible. **Check** runs a manual refresh. **Online** means a confirmed 2xx response. **Reachable** means a response arrived but the browser hid the status. **Unreachable** and **Timed out** describe this browser’s connection. Checks stop when the dashboard is closed.
- Clients use **Support** to reach the shared team inbox under **Messages**. Reply from the inbox or a client profile. Select **My account** in the sidebar to set your personal reply name, then select your name to edit it. Earlier messages keep their original names. The default is siteYeti.
- Client **Analytics** displays the latest saved site status. Traffic, referral and top-page panels are placeholders until an analytics provider is connected.
- Rules tests use synthetic identities on the local emulator. They check staff membership and provider, isolation, required fields, invalid writes, revision and payment changes, and chat revocation. Sensitive invoice content is a bounded serialized document owned by the team. Only staff can write it, and the editor calculates totals. Review security rules and the trust placed in staff before expanding access.
