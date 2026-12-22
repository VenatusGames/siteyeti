# SiteYeti

The `dev` branch publishes the SiteYeti dashboard. Run `npm run build:pages` to prepare and check the production files in `dev/` for deployment under `/dev/`. Keep test builds, Firestore rules, credentials and client data outside the public repository. Firebase enforces data access independently of Pages.

## Publish on GitHub Pages

1. In **Settings → Pages**, select **GitHub Actions** as the source and confirm `siteyeti.dev` is saved under **Custom domain**. The workflow uses that setting for the domain.
2. If deployment branches are restricted under **Settings → Environments → github-pages**, allow `main`, `dev`, and `demo`.
3. Update `.github/workflows/pages.yml` and the shared scripts `stage-pages.mjs`, `check-pages.mjs`, and `pages-routes.mjs` on all three branches before the first `demo` deployment. Each branch supplies its own `npm run build:pages`, which writes its site to `dist/` with asset URLs that work at its deployment path. Publish `main` successfully before publishing either preview for the first time.
4. After GitHub issues the certificate, enable **Enforce HTTPS**. Check `https://siteyeti.dev/` and the redirect from `https://www.siteyeti.dev/`.

## Release from a branch

| Branch | URL |
| --- | --- |
| `main` | `https://siteyeti.dev/` |
| `dev` | `https://siteyeti.dev/dev/` |
| `demo` | `https://siteyeti.dev/demo/` |

Push to the branch you want to release and look for the run titled `<branch>: <commit message>` in Actions. Check that branch's URL once the run succeeds.

Each run builds only the pushed branch. It copies files for the other published paths byte-for-byte from the last successful deployment snapshot. The workflow tracks snapshots with the internal `siteyeti-pages-state` Git tag and leaves Git branches untouched. Keep **GitHub Actions** as the Pages source and allow its token to update that tag.

Runs queue together because all three paths share one Pages site. The workflow logs the source commit, snapshot selection, paths being replaced or reused, and asset checks. The Actions summary shows the outcome of each phase, including any deployment retry. On success it lists the URL, branch, commit subject, and SHA for each published path. Manually started runs use the selected commit SHA in the title. Production can launch before the first preview.

See `docs/github-pages-namecheap.md` and `docs/frontend-build.md` in `siteyeti-wiki` for domain setup and release checks.
