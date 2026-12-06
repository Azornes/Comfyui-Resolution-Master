# NMR execution evidence

## NMR-G01 / NMR-M01 — IN_PROGRESS

Source baseline: [main 1be06306](https://github.com/Justify87/Comfyui-Resolution-Master/commit/1be06306bb58f550d2f066187f2a408b9836ad09), tree f13b6801b3ebe8f88f1b87150f3b85f600b730dc. PR #6 was merged before this assignment; start a new draft rather than modifying the historical PR. Original plan source audit 02f96ae9 is historical. Parent and design contracts remain binding.

### NMR-M01-T01 — IN_PROGRESS

Actual recursive tree inspected (not truncated). Parent contract and design reference inspected. Current production paths sampled at exact baseline; no productive sources changed.

| Role / consumer | Current source and reachability | Provisional action |
|---|---|---|
| Width, height, ratio, size, output, batch, lock/unlock, swap, bolt | workspace_view.js 9–21, 30–59, 191; workspace.css .rm-icon / metric action slots | Shared semantic role, preserve geometry and state; glyph choice pending evidence |
| Image icon store | icon_utils.js 12–22, 58–94; SearchableDropdown 27–31; PresetManagerDialog 60–74 and its dropdown | Rewrite entire image/mask/async facility, migrate callers atomically |
| Preset marker, list/edit/delete/clone, header/footer | searchable_dropdown.js 227–228; preset_manager_dialog.js 173–270, 752; preset_list_renderer.js 309–654; preset_add_view_renderer.js 108, 644–731; preset_ui_components.js 70–145 | Replace inconsistent HTML/text/fallback paths; preserve existing labels and hit areas |
| Ratio silhouettes | aspect_ratio_utils.js 57–82, 138–168; preset_add_view_renderer.js 627–631; preset_manager_dialog.js 567 | Native border geometry candidate, exact aspect fitting; verify default renderer reachability before deleting |
| Default preset renderer | aspect_ratio_utils.js 177–209 creates img; tests/js/aspect_ratio_selector.test.mjs directly tests name escaping | Do not delete until all callers and branches inspected; preserve safe text |
| Help, model/validation/empty | resolution_master_interaction_methods.js 117–129; model_profiles.js; node lifecycle 61; preset_add_view_renderer.js 433–465; preset_list_renderer.js 52,100; json_editor_dialog.js 107–461 | Replace owned emoji/fallback paths, preserve contextual color and user-facing meaning |
| List/visual toggle | dialog_helper.js 99 | Verify consumer and both view modes; monochrome text candidate |
| Native controls / geometry | workspace_view.js, workspace_widget.js, workspace.css, lifecycle, reference_controls.js | Retain native inputs, frame and geometry; no rewrite without defect |
| JSONEditor / Ace | js/lib/jsoneditor.min.js, .min.css, img/jsoneditor-icons.svg; json_editor_dialog.js loads native CSS and six modes | Vendor boundary; keep vendor source and behavior, verify native theme; twilight reachability still open |
| README badges / documentation | README has external badges, historical emoji button names | Do not confuse documentation with productive rendering; reconcile inaccurate control docs during cleanup |

Observed: workspace lock mutates SVG path; dropdown and dialog initialize image stores. Base64 and CSS masks are used in live callers. Colored emoji are present even outside icon fallback paths. Rename dialog imports getIconHtml; whether unused remains to verify. No measured performance claims. Full consumer/stylesheet/asset/backend scan, alternate paths and dead-role resolution are still pending.

### NMR-M01-T02 — IN_PROGRESS

Exact production baseline [CI run 47656080997](https://github.com/Justify87/Comfyui-Resolution-Master/actions/runs/47656080997) completed successfully: javascript, python, browser and comfy-host all report success. [Real host artifact 15990512084](https://github.com/Justify87/Comfyui-Resolution-Master/actions/runs/47656080997/artifacts/15990512084) exists; contents have not yet been visually inspected here. Workflow pins backend v0.47.0 and frontend v1.62.0 with SHA-256 verified official frontend archive; Playwright 1.51.1 on Ubuntu 24.04, Chromium, DPR 1. Existing test captures classic/Vue, dark/light, matched Compact/Expanded, tabs and real graph zoom 0.5/1/2/4, and asserts graph connections, actions, history, serialization, linked fallback, disposal and subgraphs. Existing evidence does not establish full dialog, glyph, custom theme or platform matrix.

Added tests/browser/nmr-baseline.mjs, invoked by existing real host suite for each renderer. It captures additional themes, modes, widths, dropdowns, preset views, rename, status, custom value, help and six JSONEditor modes using actual host controls/editor API; records real bounds, state, CSS glyph properties and provenance. Fixture preset is test-owned and cleaned up. No runtime source was altered. The first extended run completed successfully. See evidence update below; no claims of final visual equivalence.

Current environment cannot clone github.com (DNS unavailable) or run installed ComfyUI locally; use GitHub Actions for real-host runs. Remaining: confirm new CI, inspect actual artifact bytes, complete custom theme, linked fallback screenshots, complete state coverage and DPR/platform/glyph candidate checks. Do not waive missing evidence.

### NMR-M01-T03 — PLANNED

Role ledger above is provisional; no Unicode or SVG exception approved without actual visual evidence. Validate exact sizes, inherited colors, font fallback and contrast.

### NMR-M01-R01 / NMR-M01-G01 — not accepted

Procedural pre-review: baseline run is real and exact SHA, but does not prove complete reference coverage. NMR-M01-F01 (P1): incomplete visual evidence; root cause is missing host matrix and no inspected screenshots, not production behavior. NMR-M01-A01: extend host coverage, inspect actual captures and close remaining coverage gaps before gate. NMR-M01-F02 (P2): source inventory incomplete; NMR-M01-A02: complete reachability, styles/assets and vendor audit, update ledger. These are open, not resolved. A fresh gate review is required after completion. No later milestone starts until gate VERIFIED.

NMR-M02…M06 and NMR-G02: PLANNED. Draft must remain draft.

## Evidence update — NMR-M01, 2026-12-06

- [Run 47656726435](https://github.com/Justify87/Comfyui-Resolution-Master/actions/runs/47656726435), head f6e4cd11a846af35a4b62fef084f54c44ef93afb; actual PR merge-test SHA 96c680ea7371b4129a924facbd507b2cf7fcd1ff has both expected parents and exactly the head tree 59e8e1d4cbcfcad42f09c898d9c06f69c5063652. All four jobs passed. [Downloaded artifact 15989889787](https://github.com/Justify87/Comfyui-Resolution-Master/actions/runs/47656726435/artifacts/15989889787): 120 additional actual-host baseline PNGs, 60 for each renderer, plus existing screenshots and evidence JSON. Chromium 134.0.6998.35, 1600×1300, DPR 1; runtime workspace font Inter, sans-serif. Inspected dark/light matrices for Classic/Vue. All listed modes, widths, dialogs and six vendor modes have actual screenshots; Help capture's initial metadata was incorrectly scoped to its close button even though full page PNG shows dialog. Fix to scope whole dialog. No final parity claim.
- NMR-M01-F01/A01: remaining gaps include a true custom host palette, glyph coverage and optical comparison, selected/delete state, edit, model info/error/disabled, linked fallback screenshot, file drop/error. New baseline test revisions address these; unexecuted at commit time. Actual platform and font coverage still pending. Candidate panel is test-only DOM in the genuine host, explicitly not a node screenshot; font attribution via Chromium CSS.getPlatformFontsForNode and measurements at 14/15/16/18/20/24 px. Retain the old SVG if candidate is not reliably equivalent. Windows/macOS coverage not yet available; record explicitly. Custom palette uses pinned upstream [host test API](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.62.0/browser_tests/tests/colorPalette.spec.ts), no production host-private dependency.
- NMR-M01-F02/A02: audited owned CSS, remaining utilities, calculation/auto-detection, lifecycle, source detectors and backend entry labels. Extra findings: JSON dialog CSS line 121 file-drop pseudo-element contains emoji; Help live tip/star/GitHub, unused keyboard/mouse definitions; rename manager only imports getIconHtml in inspected file; canvas_theme.js uses detached 1×1 canvas solely for CSS color parsing/contrast, not a visual renderer (retain or improve only if warranted, exempt from visible canvas prohibition). Local gallery detector reads host text; no image rendering created by detection. Stylesheet loader enumerates owned dialog styles; workspace widget loads workspace.css; JSON wrapper dynamically loads native theme, minified vendor CSS and JS. Active ratio caller passes renderPresetItem; default item is a candidate for deletion pending complete reference scan. Dropdown optional mode toggle requires caller check. README badges are docs, not runtime. Added git-tracked source/consumer inventory export to CI; review actual output, not mere regex hit count, to resolve dead roles and twilight references. NMR-M01-T01/T02/T03 remain IN_PROGRESS; NMR-M01-G01 not accepted. No production changes.
