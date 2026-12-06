# Native DOM workspace migration
Baseline: main tree d83399a781a5d2090faa938b2bdd4c8a22be1ca0, 2026-12-06. Owner reference: supplied screenshot; existing upper layout, modes and backend contract are binding.

## Findings
- workspace_widget.js already mounts a host-owned DOM widget but creates a raster canvas. reference_workspace.js and resolution_master_draw_methods.js paint labels, controls and preview. reference_accessibility.js duplicates controls as an invisible overlay. Width-based canvas layout and hit rectangles duplicate browser layout responsibilities.
- reference_controls.js already provides semantic action dispatch, format_model.js owns pure math, format_editor_methods.js owns ratio/MP actions, lifecycle owns native widgets and graph fallback. Retain these contracts.
- reference_status.js preserves actual/target deviation and latent/model warnings. Keep this as the warning authority.
- ux-checks.yml already runs JS/Python/browser and a real CPU ComfyUI host at d57b9d0. Existing canvas-specific tests must be replaced rather than used as the new UI contract.

## Upstream references
- https://docs.comfy.org/custom-nodes/js/widgets-migration
- https://docs.comfy.org/custom-nodes/js/node-geometry-migration
- https://github.com/Comfy-Org/ComfyUI_frontend/blob/main/src/scripts/domWidget.ts
- https://github.com/Comfy-Org/ComfyUI_frontend/blob/main/src/renderer/extensions/vueNodes/widgets/composables/useStringWidget.ts
Use addDOMWidget and its sizing/lifecycle options; do not attach to host DOM or private stores. Preserve native shell, schema fallback and serialization. One visible workspace, no parallel canvas implementation at completion.

## Milestones / gates
- [x] M01-T01: inspect workspace, controller, geometry, semantic dispatch, math, theme, lifecycle and CI; identify root cause and host integration. Full repository/test audit still pending.
- [ ] M01-T02: verify exact latest stable backend/frontend versions and review all relevant tests and dependency edges.
- [ ] M02-T01: build semantic HTML workspace with shared upper section, real controls, HTML/CSS aspect editor with pointer capture and keyboard equivalent. Preserve all modes and tab actions. Verify no visible canvas, no fake accessibility overlay, no lost focus during updates.
- [ ] M02-T02: replace workspace mount with DOM renderer, native sizing, clean disposal/re-add and theme changes. Preserve linked-parameter fallback and saved widget values. Test host in both renderers.
- [ ] M03-T01: use one spacing scale and shared edge alignment, remove redundant frames, output factor and actual-value duplicates; keep actual vs target deviation visible. Keep contextual help and one latent selector.
- [ ] M03-T02: verify native themes, custom node colors and contrast, narrow/wide nodes, fixed metrics geometry, compact default and compact/expanded upper parity.
- [ ] M04-T01: delete obsolete renderer, overlay, hit testing, geometry, and canvas-only tests after migration; retain math and shared dialogs. Update README and tests.
- [ ] M04-T02: test all functionality, workflow roundtrip, connected schema parameters, pointer/keyboard, disposal, multiple nodes and pending requests.
- [ ] M05-T01: real Playwright screenshots for Vue/classic, compact/expanded, dark/light, 50/100/200/400% graph zoom where supported, all expanded tabs. Compare screenshots to supplied reference; capture actual host versions and zoom.
- [ ] M05-T02: independent review of diff; remediate findings, rerun gates. No Ready before actual evidence. Never merge autonomously.

## Evidence policy
Record milestone results with commit, run, test evidence and outstanding regressions. Mock browser harness is useful for isolation but cannot replace real host captures. No fabricated or reconstructed screenshots. If host cannot run, leave PR draft and report blocker.

## Implementation checkpoints (not acceptance)
- M01-T02: verified upstream stable release tags ComfyUI v0.47.0 and frontend v1.62.0; CI now targets both exact versions in classic and Vue modes.
- M02/M03: workspace_view.js and workspace.css implement visible DOM, HTML/CSS geometry and intrinsic sizing, with existing semantic dispatch. Shared upper toolbar columns are fixed across modes. Footer reports status instead of repeating output factor. Removed legacy workspace draw modules and invisible accessibility overlay.
- M04: replaced canvas fixture and pixel-paint assertions with DOM/HTML geometry assertions, real host regression script captures actual graph zoom. Unit checks passed on 75c9cdcb before final review changes; full browser/host checks remain required.
- M05: OPEN. No final visual comparison, performance certification, screenshot delivery or Ready transition until actual host artifacts and full CI results are verified.

## Native-first refinement (M02-T03)
The core Resolution Selector's RESOLUTION_PREVIEW is read-only (https://docs.comfy.org/built-in-nodes/ResolutionSelector), so it cannot replace the editable frame, handles and Shift snapping without functionality loss. Retain the supported addDOMWidget integration and native schema widgets; use one visible HTML/CSS preview plane and the existing pure format geometry and controller actions. No SVG or canvas is needed for the preview. Static SVG icons remain only as small scalable glyphs, not an independent renderer or text surface. Native schema widgets remain the fallback; do not import private Vue components or mutate graph geometry to place controls.
- [ ] M02-T03: verify real HTML frame aspect, pointer capture/cancel, keyboard control, theme/dot visibility, responsive sizing and zoom in both host renderers; no SVG inside the preview. Rerun checks on the new head.

## CI environment remediation (M05-T01)
Run 47583966857: JS, Python and browser fixture passed; real host timed out expanding a reloaded compact workflow (comfy-host.mjs:248). Host startup logged HTTP 403 (GitHub API rate limit) and silently fell back from frontend 1.62.0 to 1.59.15. The preceding run 47581903921 passed the workflow/undo checks with the requested release. Pin the official release archive via direct download, verify its published SHA-256, and supply it through the public --front-end-root CLI option; fail closed if the exact artifact cannot be obtained. Do not weaken the workflow reload, keyboard or history assertions. The relationship between the fallback and the timeout is plausible but not yet proven; rerun the full host suite on the exact pinned release before closing this finding.

## Metric actions: structural refactor (M03-T03)
Goal: the ratio Swap is an icon-only sibling of the ratio text, using exactly the same trailing value/action structure as the MP lock. Rebuild the metric row rather than overlay an icon or special-case grid spans. One right-aligned, non-shrinking value group with an explicit spacing token; the label owns the flexible column. Retain the existing action keys, tooltip, keyboard events and controller behavior. No duplicate control in the format section.
- Acceptance: one Swap, no visible text, accessible name/tooltip; both value/button pairs remain adjacent with a positive measured gap and vertically centered, aligned to the same right edge, never cover the value or each other.
- Acceptance: Compact/Expanded, both host renderers, dark/light, min/default/wide widths and long custom ratio labels; existing MP-lock and swap semantics unchanged. Browser tests check geometry and capture matched real-host screenshots only. Full CI and visual acceptance pending on this revision.


## NMR integration handover (not acceptance)
The [NMR plan](native-monochrome-rendering.md) and [evidence log](native-monochrome-rendering-evidence.md) extend the native DOM contract. Owner-authorized PR #11 merge advances implementation to NMR-M06; the final real-host DPR matrix and Windows browser checks remain outstanding. Parent gates stay unchecked until exact final source, full CI, real visual evidence and independent review reconcile. No claim of platform-wide rendering quality or performance improvement.

The subsequent NMR-M06 diagnostic isolated the Vue host's drop-shadow filter as a dominant text-softening contributor at 400% graph zoom (test-only host intervention; no production override). See the [NMR evidence log](native-monochrome-rendering-evidence.md) for controlled A/B results and outstanding native parity verification. Keep the public DOM widget boundary; do not introduce host-private style hacks merely to pass a sharpness metric.
