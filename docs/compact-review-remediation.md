# Compact Mode review remediation — C01–C08
Keep the accepted visual design and existing backend contract. Work in PR #2. No new UI framework, internal host stores or global monkey patches.
## M01 — View state, size and lifecycle (C01–C03)
- Single persisted property, derived view predicate; old workflow property retained.
- Requested expanded height remembered on explicit collapse; compact fits content, width shared; host owns rendered bounds. Use setSize/updateArea, no geometry store.
- Balance graph change transactions on user-initiated transitions; restore through ordinary configuration without creating history.
- Model info action expands when needed. Native linked widget fallback retains the selected view and reflows on disconnect.
## M02 — Renderer, interaction and cleanup (C04–C07)
- Separate short warning and full details, preserve automation summary and host status. Accessible details without adding a permanent row.
- Forward Shift through pointer dispatch; verify real drag.
- Region-relative geometry, shared header and MP controls; remove obsolete canvas-only helpers and duplicate tooltip. Keep legacy serialized properties readable but unused.
## M03 — Verification (C08)
- Unit tests for migration, transitions, size and balanced transactions; browser regression for controls, warning details and Shift drag; host tests for rendered bounds, two nodes, linked widget fallback, undo/redo, automatic detection, workflow restore and pointer actions. Subgraph and workflow switching only via verified host interfaces; explicitly record any unverified behavior.
- Review each milestone; final CI and new host screenshots. No merge.

M01 review: one persisted view field, native geometry updates and balanced transaction bracket implemented. Existing exact-size calculations untouched. Remember requested expanded height (not measured height), preserve width, native link fallback. M02 review: region-relative layout, shared feedback with explicit details, actual Shift modifier, obsolete canvas-only functions removed. Final unit/browser/host proof still required.

M03 implementation: updated unit contracts and regression tests; added status details and Shift pointer checks, real rendered bounds, independent nodes, linked-width native fallback, active detection and view-state restore. Undo/redo and subgraph coverage still require actual host verification. No backend changes.

M03 first execution: JS/Python passed; browser had a test-local duplicate variable declaration, fixed and tightened Shift-drag assertion. Added host undo/redo gate. Remaining host checks and subgraph proof must be assessed from actual run.

M03 host review: run 47557197309 passed 79 JS, 48 Python, Chromium and both native rendering/screenshot paths; the new redo assertion timed out after undo. Verified frontend v1.61.13 source: graph callbacks alone do not dispatch the modern canvas change events consumed by ChangeTracker. Added a paired owner-canvas event transaction matching the host's conversion implementation and a direct unit regression. Test now waits for restored view before the alternative native Ctrl+Y shortcut. Added real subgraph conversion and open/expand gate. Must verify the new HEAD; no claim of complete acceptance before that.
