# Compact and expanded workspace — implementation contract

Owner-approved layout and visual refinements, 2026-12-05. See [design reference](design-reference.md) for visual language and [format-first goal](format-first-goal.md) for calculation semantics.

## Shared upper workspace
- Native ComfyUI provides the only node title; no duplicate name, icon or subtitle, including Manual Sliders mode.
- One shared toolbar, left to right: Compact/Expand, live image status/action, latent format, menu. The mode action has an invariant location, accessible name and keyboard focus.
- Identical normalized aspect editor, fixed six-row metrics table and compact format catalogue (25 ratios, Custom, Swap) in both modes. Keep both row heights and control coordinates unchanged at equal node widths, including during vertical resizing. The MP lock is a single icon beside actual Size; the only latent selector is in the toolbar.
- Flat native theme fills, no custom outer rim or gradients; inherit host body, font and widget colors/radii; retain the interactive frame and semantic accents using host tokens, functional outlines and native connections.

## Lower workspace
Compact uses the base MP field and nonlinear 0.1–30 MP slider, status details and automation toggle. Expanded exposes Resolution, Scaling and Automation tabs, MP quick values, model/preset/alignment controls and the expanded footer. Keep independent scaling and base targets, explicit actions and saved active tab. No obsolete advanced hitboxes remain when collapsed.

At 600 design units of width, minimum workspace heights are 472 (Compact) and 734 (Expanded), a 35.7% reduction. Additional expanded height belongs to the lower advanced panel, not the shared upper layout. Native ComfyUI owns rendered node bounds. Preserve the existing serialized section_extraControls_collapsed flag, saved expanded size and backend contract; default new nodes to Compact. Legacy Manual Sliders retains width/height sliders, help and menu.

## Acceptance
- Unit tests: shared geometry at 560/600/720 widths, invariant upper regions, state and native slot contract, preserved calculation semantics.
- Browser tests: actual Canvas shell path has one fill and no stroke, no repeated node title or gradients, same frame and control hitboxes across mode transitions; real dialog fills; all format, MP, keyboard and pointer operations.
- Native Classic and Vue: connected graph, stable upper controls, appropriate rendered bounds, workflow roundtrip, zoom and keyboard behavior. Capture real screenshots in both modes.
- Report actual CI and visual verification; never merge on a failed or incomplete gate without explicit user direction.
