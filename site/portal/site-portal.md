# Connect a website to siteYeti Site Portal

Each website keeps its own login screen, editor and content. SiteYeti manages the employee directory and credentials. No Firebase Admin keys are required.

## Set up the site

1. In the siteYeti admin dashboard, open **Sites → Edit**, assign an active client and enable **Site Portal** on an active site. Save.
2. Open **Site Portal → Connect this site**. Download `site-portal.mjs` and copy the connection code into the site's server environment as `SITEYETI_PORTAL`. It identifies the site and contains public Firebase web configuration. Fix the code in the server configuration so a visitor can't switch which site grants access.
3. In the Client Portal, open **Site Portal** in the sidebar, choose the site and select **Add user**. Assign a work email and a unique password of at least 15 characters. Share credentials privately. The same address can have separate passwords on different sites.

## Connect the login and protected routes

The connector uses standard fetch and Web Crypto APIs and runs in modern Node.js or compatible serverless environments. Adapt these functions to your framework's server-side session store.

```js
import {createSitePortal} from "./site-portal.mjs";
const portal = createSitePortal(process.env.SITEYETI_PORTAL);

// Run in the HTTPS login handler after rate limiting and validating the request.
export async function login(email, password, freshSession) {
  const employee = await portal.signIn(email, password);
  freshSession.portalToken = employee.token;
  freshSession.expiresAt = employee.expiresAt;
  return {email: employee.email, uid: employee.uid};
}

// Await this before returning private data or applying edits.
export async function requireEmployee(session) {
  if (!session?.portalToken || session.expiresAt <= Date.now()) {
    throw Object.assign(new Error("Sign in again."), {status: 401});
  }
  return portal.verify(session.portalToken);
}
```

Use a fresh server session after sign-in and an opaque Secure, HttpOnly, SameSite cookie. Require HTTPS, validate request origins, protect mutations against CSRF, and rate limit login attempts. Keep passwords and tokens out of logs and URLs. Destroy the session on logout. On 401 clear it and require sign-in. Handle temporary failures by denying access and offering retry. Never continue a request after verification fails.

Decide which actions employees can perform in your site's backend. A verified login establishes site membership only. Protect every privileged API and private resource, including file downloads. Static hosting alone cannot enforce access to private content. Existing independent login paths continue working until you explicitly migrate them.

## Other server languages

The connector is a short reference implementation using [Firebase Auth REST](https://firebase.google.com/docs/reference/rest/auth) and [Firestore REST](https://firebase.google.com/docs/firestore/use-rest-api). Any backend with HTTPS support can follow this contract.

1. Split the code on `:` into project ID, site ID, portal scope and Firebase web API key. Compute the account ID as lowercase hex SHA-256 of the UTF-8 email after trimming and lowercasing.
2. Use the Firestore document root `https://firestore.googleapis.com/v1/projects/{project}/databases/(default)/documents/sites/{site}/portals/{scope}`. Read `keys/{accountId}` without authorization to resolve the random alias key. Only exact lookups are allowed. A known site code and guessed email can reveal whether a login exists.
3. POST to Firebase Auth `accounts:signInWithPassword` with the web API key, email `{key}@{scope}.staff.siteyeti.invalid`, password and `returnSecureToken: true`. Keep the returned ID token and account ID in the server session for at most `expiresIn` seconds. Discard the refresh token.
4. At sign-in and on **every** protected request, read both `keys/{accountId}` and `accounts/{accountId}` using the employee's Firebase ID token as the Bearer credential. Require both reads to succeed, matching alias keys, and an account email that hashes to the same account ID. Use only the returned account UID and email. The authenticated key read enforces employee identity. Administrative credentials would bypass this protection.

## Verify the integration

Test with a disposable account. Confirm it can sign in to its own site and fails on a different site. Reset the password and verify that the old session fails on its next protected request. Revoke the login and repeat. Disable Site Portal to pause access for the whole site. Re-enabling it restores the same directory. Disabling the client or site also pauses access. Changing the site URL, type or assigned client disconnects the old directory and requires a fresh setup.
