# SiteYeti

SiteYeti's public studio website is a static site. Run `npm run build:pages` to generate `dist/` with content-versioned scripts, CSS, fonts, and images. The build uses the checked-in `assets/glass-controls.js` bundle. After editing `glass-controls.jsx` or its dependencies, run `npm ci` and `npm run build:glass` and commit the updated bundle with the source changes.

## Publish on GitHub Pages

1. In **Settings → Pages**, select **GitHub Actions** as the source and confirm `siteyeti.dev` is saved under **Custom domain**. The workflow uses that setting for the domain.
2. If deployment branches are restricted under **Settings → Environments → github-pages**, allow `main`, `dev` and `demo`.
3. Keep the Pages workflow on each branch. The homepage must have one successful deployment before the other branches can publish.
4. After GitHub issues the certificate, enable **Enforce HTTPS**. Check `https://siteyeti.dev/` and the redirect from `https://www.siteyeti.dev/`.

## Release from a branch

| Branch | Owns | Published URL |
| --- | --- | --- |
| `main` | Homepage and client login link | https://siteyeti.dev/ |
| `dev` | Dashboard source, Firebase backend and compiled portal | https://siteyeti.dev/dev/ |
| `demo` | Numbered demos | https://siteyeti.dev/demo/ |

Each run builds only the pushed branch. Pages copies the other paths from the last successful deployment snapshot under the internal `siteyeti-pages-state` tag. Keep the dashboard exclusively on `dev`. Do not merge dashboard builds into `main`.

Runs queue together because all three paths share one Pages site. Check the Actions summary for the source commit and asset checks for each published path.

See `docs/github-pages-namecheap.md` and `docs/frontend-build.md` in `siteyeti-wiki` for domain setup and release checks.
