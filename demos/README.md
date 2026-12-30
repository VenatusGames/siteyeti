# Website previews

The public repo contains encrypted packages. Raw sites under `demos/NNN/site/` (or `demos/NNN/` with an index.html) are ignored. Keep a separate backup. Never force-add source, passwords, or private keys.

## Publish changes with GitHub Desktop

1. Use Node 24 on Windows. On a new PC, restore the editable sites separately. For each previously published demo on this PC, run `npm run demo:connect -- 004` with its number and type its existing password in the hidden prompt. This downloads the public password envelope, verifies the local file, and stores that demo’s key protected by Windows for this user. It never sends the password.
2. Open **Watch demos.cmd** and leave it open while editing. It checks the demo branch on startup and rebuilds a changed site after two quiet seconds. For a one-time check use `npm run demo:sync`. Both commands work offline after enrollment.
3. Review changes in GitHub Desktop. Include the updated `demos/NNN/preview.bin` for each demo you want to publish. The first time, include the updated build scripts and viewer too. Commit and push the **demo** branch. GitHub Pages runs the tests, rebuilds the catalog, and publishes the new version. The watcher never stages files, commits, or pushes.
4. For a new demo, choose an unused three-digit number, create its folder and add a complete static site. After publishing, set a password in **Marketing → Demos** at [siteYeti admin](https://siteyeti.dev/portal/). Share `https://siteyeti.dev/demo/#004` with the appropriate number and share the password separately. Demos remain hidden until activated.

A push can publish only committed packages. If a changed preview is missing in Desktop, check the watcher or run a one-time sync. An unchanged site does not generate a new package. The watcher skips missing sources and refuses to overwrite an existing demo without its matching key. Close the watcher before deliberately removing a demo or switching branches.

## Passwords and rotation

Routine edits use a fresh encryption nonce and file URL while keeping the demo’s existing key, access version, password, and client links. **Anyone who saved a copy of the old key could decrypt future revisions using that key.** Lock and Change Password control the viewer but cannot revoke previously downloaded files or keys. Use a strong unique password.

Use **Prepare demo.cmd** to deliberately rotate a demo’s key (also available as `npm run demo -- 004`). Commit and publish the replacement, then set a fresh password and update any version-specific client links. Use a new number for a different client. Keep keys under the current Windows user profile outside Git. Back up editable originals separately.

## Supported files

Use relative links to HTML, CSS, images, fonts and classic scripts. The viewer runs in a sandbox. Check external payment and contact links before sharing. Server logins, forms that submit data and backend services need separate hosting. Do not put private records, credentials or development files in the static export. Hidden entries, source, original and node_modules folders are excluded. Demo 001 keeps its original server project in original/ and its static export in site/.

Run `npm run build:pages` to test and validate the local Pages output. Keep dist/ out of Git.
