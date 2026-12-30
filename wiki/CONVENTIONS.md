# Wiki conventions

This wiki documents **what the project does for the business**. Read these rules before adding or editing a page. They keep the wiki readable by non-technical people and useful to coding agents.

## Purpose

1. **Living documentation.** It always describes the project as it behaves today.
2. **First stop for questions.** People and agents learn what the system does here, then go to the code for how.
3. **Intent for implementers.** Before changing code, read the relevant pages so the change matches the business intent.

## What belongs here and what does not

| Belongs in the wiki | Belongs in the code |
| --- | --- |
| Capabilities: what the business can do through this system | Compilation, build, deployment |
| Business rules: thresholds, eligibility, pricing, limits, who may do what | Input validation mechanics (null checks, formats, types) |
| Workflows: the steps and decisions in a process | Error handling, retries, logging |
| Business edge cases and exceptions, and their outcomes | Performance, caching, concurrency |
| Lifecycles and states of business things (an order, a claim, a subscription) | Class, function and API signatures |
| Vocabulary of the domain | Framework and library choices |

**The test:** would a business owner recognise this as a decision they own, or could they change it as a policy? If yes, it belongs here. If it is only true because of how the software is built, it does not. "Orders over 50 dollars ship free" is business. "Quantity must be a positive integer" is a technical guard, unless it hides a real rule such as "at most 10 units per customer", which is business.

## Folder structure

The wiki mirrors the project's structure, trimmed to business meaning:

- Folders follow the project's modules. Generic containers (`src/`, `app/`, `lib/`) are dropped; purely technical folders (utilities, build, config) get no page.
- Each folder has an `index.md` that says what the area is for and links its pages.
- One page per capability. A single-capability module may be one file (`billing/invoices.md`); promote it to a folder when it needs several pages.
- Cross-cutting rules that span modules (permissions, notifications, audit) live in `cross-cutting/`.
- `index.md` (root) is the entry point and capability map; `glossary.md` defines domain terms.

## Page format

Every page starts with front matter:

```
---
title: Capability name in business words
type: capability            # capability | index | glossary
status: draft               # draft = not yet confirmed by a person; reviewed = confirmed
sources:                    # code this page describes (files, folders or globs)
  - src/billing/invoices/
last_reviewed: YYYY-MM-DD
---
```

Body sections, omitting any that would be empty: **Purpose**, **Who is involved**, **How it works**, **Business rules** (numbered R1, R2... so changes can refer to them), **Edge cases and exceptions**, **Lifecycle**, **Connections** (links to related pages), **Open questions**. Use plain sentences and relative Markdown links between pages.

Mark anything you inferred from code without confirmation as `(inferred)` and list it under Open questions. A person confirms it by removing the marker.

## Keeping it alive

- Any change to business behaviour updates the wiki in the same change. See the project's agent instructions for the full list of triggers.
- If a source file changes but behaviour does not, re-read the page and bump `last_reviewed`.
- `python wiki/tools/wiki_check.py for <path>` lists the pages that describe a file or folder; run it before changing code.
- `python wiki/tools/wiki_check.py lint | coverage | drift` checks structure, uncovered code and pages whose sources changed after they did. Paths with no business meaning can be listed in `wiki/.coverage-ignore`.
