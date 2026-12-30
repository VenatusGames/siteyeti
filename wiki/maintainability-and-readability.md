---
title: Code maintainability and readability
type: guide
status: draft
sources: []
last_reviewed: 2026-12-21
---

# Code maintainability and readability

Use this guide when writing or reviewing code in a SiteYeti client project.

- **Extend the existing workflow.** Follow its entry point and hand-offs to find the module that owns the change. Reuse the logic and contracts that already fit. Give new modules a clear responsibility and keep private helpers within that module. Call the owning module directly when an extra wrapper adds no behavior.
- **Make the code easy to read in order.** Use names that describe the domain action or value. Give each function a clear job and each step its own line when it improves clarity. Use explicit branches or early returns when several cases would make an expression hard to follow. Pass helpers the values they need and define shared data shapes with the module that owns them.
- **Handle failures where you can act on them.** Let failures reach the caller that can recover, translate the error for its caller, or log it once. For changes to billing or stored data shapes, sketch the workflow and its writes before editing and record assumptions that affect outcomes.
- **Keep the change focused.** Preserve existing entry points, inputs, outputs, validation order, side effects, and compatibility with stored data unless the request changes them. Move tests and update their references when you move a module. Keep unrelated reorganization out of the diff.
- **Verify through the normal entry point.** Use the project’s existing test tools and keep test setup in tests. Check affected callers on both sides of a shared contract. Update the relevant wiki pages in the same change when business behavior changes, and record open questions when the intent is unclear.
