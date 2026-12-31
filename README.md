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

See the [project wiki](wiki/index.md) for dashboard billing, email and client files. Use the [client checklist](https://github.com/VenatusGames/siteyeti-wiki/blob/main/docs/client-project-checklist.md) during setup.

## Implement wiki guidance

Make the smallest complete change that meets the request and the applicable wiki rules. Reuse existing code, configuration, and workflows where they fit. Keep unrelated behavior intact and leave unrelated refactoring, formatting, and dependency changes for separate work.

Follow the [code maintainability and readability guide](wiki/maintainability-and-readability.md) when writing or reviewing code.

Before handoff, review the diff and remove edits that serve no requirement. Verify the affected behavior and update the relevant wiki pages when that behavior changes.

<!-- wiki-generator:start -->
## Project wiki: business context comes first

This repository keeps a business-level wiki in `wiki/`. It explains **what the system does for the business** (capabilities, rules, workflows, business edge cases, vocabulary) in plain language. The code remains the authority on **how** it is done (compilation, input validation, error handling, performance, framework wiring).

### Where to look

- **Business questions** ("what does X do?", "who can...?", "what happens when...?", "why...?"): start at `wiki/index.md`, follow links to the relevant pages, and answer from them. Say which wiki pages you used.
- **Code questions** (how something is implemented, a bug, a signature, a test, a build problem, error handling, validation mechanics): go straight to the code. Each wiki page lists the code it describes under `sources:` in its front matter, so you can jump from a capability to its code.
- If the wiki does not cover what was asked, say so, answer from the code, and treat it as a wiki gap to fill (see below).

### Before changing code: derive the intent from the wiki

1. Find the wiki pages affected by the task. For files you expect to touch, run `python wiki/tools/wiki_check.py for <file or folder>` to list the pages that describe them (it also tells you when no page covers a path); otherwise start from `wiki/index.md`. Read those pages, plus any they link to under Connections, before editing.
2. State the business intent you took from them: which rules and workflows apply. Put this in your plan or first message so the person can correct a misunderstanding before code is written.
3. Implement the simplest change that satisfies those rules. Do not add behaviour the wiki does not describe. If the task needs new or different behaviour, that is a wiki change as well as a code change.
4. If the request contradicts the wiki, or the wiki is ambiguous on a point that affects the change, stop and ask rather than guess.

### The wiki is part of "done"

A change that alters business behaviour is not complete until the wiki reflects it **in the same change** (same commit or PR). That includes: a new, removed or renamed capability; a changed rule, threshold, price, limit or eligibility condition; a new or changed workflow step; a new edge case or exception (or a changed outcome for an existing one); a change to who may do something; a new external party or hand-off that matters to the business.

For every code change, compare the affected workflows and acceptance scenarios with the resulting behaviour, including related capabilities. Trace the main path, alternatives, boundaries and exceptions in the project source. Follow the source review in wiki/CONVENTIONS.md and run `python wiki/tools/wiki_check.py scenarios`. Report missing, conflicting or unverified outcomes. This review requires neither test execution nor access to an automation project. If a fix restores confirmed behaviour, keep the expected outcome.

What to do:

- Add, revise or retire plain-text Given/When/Then acceptance scenarios alongside each business change. Keep scenario IDs stable. The automation project independently detects changes to these definitions and maintains its own tests. Update all affected business information (purpose, actors, permissions, rules, workflows, exceptions, lifecycle and connections), plus `wiki/index.md` if a page is added, moved or removed and `wiki/glossary.md` if a term is introduced.
- Keep `sources:` accurate and set `last_reviewed` to today (`python wiki/tools/wiki_check.py review <page>` does this).
- Write in business language, following `wiki/CONVENTIONS.md`. No code, class names or technical error handling in the wiki.
- Before finishing, if `wiki/tools/wiki_check.py` exists, run `python wiki/tools/wiki_check.py drift` and `lint` and resolve what they report for the files you touched.

Not every change needs a wiki edit: pure refactors, performance work, formatting, dependency bumps and test-only changes leave business behaviour alone. But if you touched files listed in a page's `sources:`, re-read that page; if it is still accurate, just bump `last_reviewed`.

### When code and wiki disagree

Do not silently pick one. Tell the person what differs. If the intended behaviour is clear (for example, the code has a bug against a documented rule), fix the code. If the code reflects a deliberate newer decision, fix the wiki. If it is unclear which is right, ask.
<!-- wiki-generator:end -->
