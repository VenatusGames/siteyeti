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

## Review business cases

For a full review, start with the source. A file listed in `sources:` can still contain undocumented rules.

1. Inventory every entry point in scope. For Cloud Functions, check registrations and exports for calls, webhooks, schedules, and events. Follow each into shared rules, configuration and downstream actions. Check tests for exceptions and boundary cases.
2. For each distinct outcome, describe who or what starts the process, the conditions that decide it, and what changes for everyone affected. Include permissions, limits, timing, state changes, notifications and hand-offs where applicable. Check skipped, repeated, late and failed actions. For example, explain whether a second request sends another confirmation. Keep retry mechanics in code.
3. Match each outcome to a capability page and rule or workflow step. Update missing cases when asked to write or sync. Cite the supporting files in `sources:` and record uncertain intent under Open questions.
4. In the review report, account for each entry point with its source and matching page sections, a reason it has no business effect, or an explicit gap. Identify anything unverified before claiming complete coverage.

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

Body sections, omitting any that would be empty: **Purpose**, **Who is involved**, **How it works**, **Business rules** (numbered R1, R2... so changes can refer to them), **Edge cases and exceptions**, **Acceptance scenarios**, **Lifecycle**, **Connections** (links to related pages), **Open questions**. Use plain sentences and relative Markdown links between pages.

Mark anything you inferred from code without confirmation as `(inferred)` and list it under Open questions. A person confirms it by removing the marker.

## Acceptance scenarios

Every capability needs plain-text BDD scenarios for its main workflow, alternative outcomes, meaningful boundaries and exceptions. Use everyday business terms so a person can run each case manually and a developer can automate the same example. Keep automation details in the test suite.

Give each scenario a stable page-local ID (S1, S2, …), a descriptive title and the applicable rule IDs. Use concrete starting facts, one event and an outcome someone can observe. For example, if R1 grants free shipping on orders over $50:

### S1 — Order at the threshold (R1)

Given a customer has $50.00 in their cart

When they reach checkout

Then the order does not qualify for free shipping.

### S2 — Order above the threshold (R1)

Given a customer has $50.01 in their cart

When they reach checkout

Then the shipping charge is $0.

### Automation handoff

The Acceptance scenarios section of each capability page is the source of the plain-text definitions. When code changes business behaviour, add, revise or retire the affected scenarios in the same commit or PR as the code and related business information. Identify each case by page path and scenario ID. Keep IDs when revising a case and never reuse retired IDs. Put uncertain outcomes under Open questions until confirmed.

The automation project owns a separate process that reads changes to these sections and updates its automation independently. Review records and timestamps are internal wiki bookkeeping. Wiki completion requires only the definitions and their source review for this handoff.

## Source review

Run `python wiki/tools/wiki_check.py scenarios` before handoff. Start with the entry points in **Review business cases**. Trace each branch through the local implementation, including shared decisions and configuration. Independently derive outcomes for the stated conditions and event, then compare them with the wiki. Work backwards from every scenario too. Check both sides of each limit and all meaningful combinations of permissions and states. Include all supporting files in `sources:`. For policy-only capabilities use the authoritative written guidance and identify that scope.

Record the inventory beside each capability as `<page-name>.review.json`. Use one row per distinct outcome. For example:

    {
      "fingerprint": "<digest printed by scenarios>",
      "outcomes": [
        {
          "source": "src/orders.py",
          "evidence": "Shipping eligibility requires a total strictly above $50. Equality takes the standard rate branch.",
          "scenario": "S1",
          "observed": "the order does not qualify for free shipping.",
          "status": "match"
        }
      ]
    }

Describe the decision and its location in evidence. Express the observed result in the same words as the Then step when equivalent, including any following And clauses. Use status `missing` with scenario `none` for uncovered outcomes, `mismatch` for conflicting results or `unclear` for unresolved behaviour. Preserve confirmed expectations when code is wrong. Report discrepancies and seek clarification when intent is uncertain.

The checker compares the inventory with scenario IDs, rule references, steps and expected text. It flags changed sources or pages even after a date-only review. Refresh the fingerprint only after rechecking the evidence. A reviewer must establish that the inventory is exhaustive and truthful. The checker never runs scenarios or checks external automation.

## Keeping it alive

- Any change to business behaviour updates the wiki in the same change. See the project's agent instructions for the full list of triggers.
- If a source file changes but behaviour does not, re-read the page and bump `last_reviewed`.
- `python wiki/tools/wiki_check.py for <path>` lists the pages that describe a file or folder; run it before changing code.
- `python wiki/tools/wiki_check.py lint | coverage | drift` checks structure, uncovered code and pages whose sources changed after they did. Paths with no business meaning can be listed in `wiki/.coverage-ignore`.
