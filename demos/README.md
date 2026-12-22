# Website previews

Put a static website in a new three-digit folder, for example `demos/003/index.html` with `demos/003/assets/`. Include the finished HTML, CSS, images, fonts and browser scripts. Use relative paths. Keep editable originals backed up elsewhere. Git ignores the raw files because this repository is public.

1. Double-click **Prepare demo.cmd** in the demo branch folder. Enter the number, for example `003`. You can also run `npm run demo -- 003` with Node 24. If the folder is missing, the tool creates it so you can copy in your files and run it again.
2. Check that Git shows the encrypted `demos/003/preview.bin`. Commit and push the encrypted file on the **demo** branch. Never force-add the raw site or a password.
3. When the Pages build finishes, open **Demos** at [siteYeti admin](https://siteyeti.dev/dev/), refresh the list, and choose **Set password**. Share the link and passphrase separately.
4. Use **Change password** or **Lock** in the dashboard. No push is needed for a password change. Lock hides the number from the public list. A new package stays locked until you set a password for that version.

To replace a preview, update its site files and run the preparation tool again. To remove a preview from the catalog, remove only its encrypted file and publish the demo branch. A clean checkout contains the encrypted packages. Local source folders are not restored by Git. Demo 001 uses the nested `site/` folder and keeps the original server project separately under `original/`.

## What the preview supports

Use this for samples you are comfortable sharing with prospective clients. The viewer supports static pages, relative page links, CSS, images, fonts and classic browser scripts. It runs in a sandbox. Server logins, backend APIs, real form submissions, service workers and complex module bundles need separate hosting. Check external payment and contact links before sharing. Do not include customer records, private files or production credentials.

The public list shows numbers only. Packages use a fresh AES key per build. The preparation tool encrypts the key and title with the recipient public key in `scripts/recipient.txt`. The dashboard uses the corresponding admin-only Firebase key to generate a password-encrypted access record. Use a strong unique passphrase because public encrypted files can be downloaded. Locking and password changes apply to future access. They cannot revoke copies or keys already obtained. Treat previously public source and Git history as public.

Run `npm test` for format tests and `npm run build:pages` for a local build. The workflow uses the same Pages snapshot scripts as the dev and main branches. Keep them in sync. Do not commit the generated `dist` folder.
