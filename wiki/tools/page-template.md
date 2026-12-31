---
title: <Capability name in business words>
type: capability
status: draft
sources:
  - <path/to/code/folder-or-file>
last_reviewed: <YYYY-MM-DD>
---

# <Capability name>

**In one sentence:** <What the business gets from this capability.>

## Purpose

<Why this exists, which business outcome it serves, and for whom. 2-4 sentences.>

## Who is involved

- **<Actor, e.g. Customer>**: <what they do or receive>
- **<Actor, e.g. Support agent>**: <what they do or receive>

## How it works

1. <Step in business terms.>
2. <Decision point: "If ..., then ...; otherwise ...".>
3. <Outcome.>

### Variations

- <Alternative path and when it applies.>

## Business rules

| # | Rule | Why / notes |
| --- | --- | --- |
| R1 | <Precise rule with the actual threshold, limit or condition.> | <Reason, if known> |
| R2 | <Rule.> | <(inferred) if not confirmed> |

## Edge cases and exceptions

- **<Situation>**: <what the business outcome is>.

## Acceptance scenarios

### S1 — <Business outcome> (R1)

Given <who is involved and the starting conditions>

When <one action or event occurs>

Then <observable business result>

<Repeat for alternative paths, boundaries and exceptions. Preserve scenario IDs when editing. The automation project tracks changes to this section independently.>

## Lifecycle

<Only if the thing has states: Draft -> Submitted -> Approved -> Fulfilled, and what moves it between them.>

## Connections

- Depends on: [<Other capability>](../path/other.md) - <what it provides>
- Feeds: [<Other capability>](../path/other.md) - <what it hands over>
- External parties: <business names, e.g. payment provider, carrier, and what they do for us>

## Open questions

- <(inferred) statement a person should confirm, or something the code leaves ambiguous.>
