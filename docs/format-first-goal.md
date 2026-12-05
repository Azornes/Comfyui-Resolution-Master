# Format-first workspace — owner-approved change request (2026-12-05)

This document defines frame and calculation semantics. The current [design reference](design-reference.md) and [shared workspace contract](compact-mode-goal.md) govern visual presentation: live native theme colors and fonts, solid fills, no duplicate title or violet outer rim, identical compact upper geometry in both modes. Preserve native ComfyUI host integration. No unrelated rewrites. Draft until verified.

## Contract
- Centered normalized aspect-ratio editor independent of resolution. Same requested aspect always produces identical frame geometry. Drag axis handles, choose pills, enter custom ratio or swap orientation. No old pixel-coordinate canvas in the primary or compact workspace.
- Two compact Landscape/Portrait rows with orientation symbols include every Standard preset ratio and its reciprocal, plus Square and Custom. Model and custom *resolution* presets remain available as explicit exact-size choices.
- Resolution tab: base target 0.1–30 MP, editable and slider; lock holds the requested pixel budget across format edits; unlocked preserves long edge on format changes. Show requested vs actual after alignment. Existing scaling target is separate (also supports 0.1–30 MP). No implicit GPU allocation.
- Expanded Resolution / Scaling / Automation tabs below the shared format controls and feedback; constant geometry across tabs, stable footer, stale hitboxes cleared; preserve one-shot vs automatic semantics, all scaling strategies, model profile, native ports, batch and latent selectors.
- A persistent requested ratio and base pixel target are separate from actual integer dimensions. Explicit dimension edits, presets, external inputs and automatic operations retain authority and establish a new base target; lock governs format editing only, not automation. Legacy dimensions migrate without a size change. Base alignment is independently configurable and defaults to latent divisibility; scaling/automation snap remains separate. See [review remediation](review-remediation.md). Avoid excessive rounding jumps; show actual dimensions and area, do not claim exact equality.
- Existing host DOM widget, serialization and calculations retained. No fake connectors or extra global host patches.

## Milestones
- M01 inventory, design contract, migration and pure math tests: ratio groups, normalized geometry, lock and alignment solver, boundaries.
- M02 replace renderer and interactions: format controls, two rows, stable tabs, resolution/scale separation; keyboard labels, direct numeric input and no stale tab controls. Review all visible control actions.
- M03 compatibility and verification: preserve existing backend interfaces, update documentation, replace obsolete visual fingerprint gate with invariant-based browser tests and screenshots of each tab; test real ComfyUI, old workflows and independent regression checks. Record actual results and any remaining blockers; do not merge on failure.

## Review M01 (planning)
Existing Standard category has 17 named ratios, including uncommon portrait formats; a symmetric pair catalogue covers these and their inverses. Existing targetMegapixels is the *rescale* output target, so reusing it for base size would cause a regression. The existing DOM widget is the host boundary and must remain intact. Existing pixel-coordinate frame is incompatible with the new semantics and will be replaced, not extended.

## M02 review
Renderer and interaction entry points were rewritten. Separate base target and scaling target, persistent MP lock, normalized frame, exact-size list and two rows of format pills, single stable tab content area. First CI revealed three expected stale test contracts (old geometry, fixed height, slider precision) and one real paint defect (missing gradient stop). Corrected the gradient, preserved configured scaling precision, made lock persistent above the tabs, fixed drag origin and zero-movement behavior, removed visual aspect picker from the exact preset selector, updated help/tooltips. New browser and host assertions follow in M03; full host verification is still open.

## M03 review (test design)
Replaced obsolete three-column fingerprint assertions with direct browser invariants: all 25 pills, exactly one active tab, stable geometry, identical frame at 1 and 20 MP, 0.1/30 endpoints, 2 MP lock, exact swap, drag without drift, native keyboard and zoom. Host regression uses real image/model/downstream links and validates tab switching, keyboard-driven 20 MP, swap and persisted ratio/budget across workflow reload. The original three-card fingerprint is no longer an applicable acceptance criterion; the reference palette remains. Awaiting actual CI results before approval.

M03 first execution: commit 9b30177, run 47548050229: 81 JS + 48 Python and Chromium passed; nine actual browser screenshots inspected. Rounded pills, stable tab content, frame/metrics and labels are visually coherent. Host failed just after activating the already-selected Resolution tab: controls were invalidated synchronously before RAF. Fixed idempotent tab activation, added direct regression and host wait for the newly rendered control. Full host rerun remains required.
