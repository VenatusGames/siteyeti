# SiteYeti

SiteYeti's public studio website is a static site. Run `npm run build:pages` to generate `dist/` with content-versioned scripts, CSS, fonts, and images. The build uses the checked-in `assets/glass-controls.js` bundle. After editing `glass-controls.jsx` or its dependencies, run `npm ci` and `npm run build:glass` and commit the updated bundle with the source changes.

## Publish on GitHub Pages

1. In **Settings → Pages**, select **GitHub Actions** as the source and confirm `siteyeti.dev` is saved under **Custom domain**. The workflow uses that setting for the domain.
2. If deployment branches are restricted under **Settings → Environments → github-pages**, allow both `main` and `dev`.
3. Merge the workflow into `main` and wait for the first production deploy. Include the workflow and build script on `dev` before pushing its first preview.
4. After GitHub issues the certificate, enable **Enforce HTTPS**. Check `https://siteyeti.dev/` and the redirect from `https://www.siteyeti.dev/`.

## Release from a branch

1. Push to `dev` and look for the run titled `dev: <commit message>` in Actions. When it succeeds, test `https://siteyeti.dev/dev/`.
2. Merge the tested changes into `main` to update `https://siteyeti.dev/`.

Each run builds only the pushed branch. It copies the other path's files byte-for-byte from the last successful deployment snapshot. The workflow tracks snapshots with the internal `siteyeti-pages-state` Git tag and leaves Git branches untouched. Keep **GitHub Actions** as the Pages source and allow its token to update that tag.

Runs queue together because both paths share one Pages site. The workflow logs the source commit, snapshot selection, paths being replaced or reused, and asset checks. The Actions summary shows the outcome of each phase, including any deployment retry. On success it lists the URL, branch, commit subject, and SHA for each published path. Manually started runs use the selected commit SHA in the title. Production can launch before the first preview.

See `docs/github-pages-namecheap.md` and `docs/frontend-build.md` in `siteyeti-wiki` for domain setup and release checks.
