# NMR — Native Monochrome Rendering
Status: NMR-M06 IN_PROGRESS — owner-authorized progression; inherited visual gates remain evidence-based.
Scope: branch `refactor/nmr-m06-integration-audit` based on main `f631c361b2b807167cb7c15199e1f8e25d8ea627`.
Execution and evidence: [NMR evidence log](native-monochrome-rendering-evidence.md) (current cross-milestone reconciliation and exact run/artifact records). The historical source audit below remains a reference, not current acceptance evidence.
Audited source baseline: `02f96ae9e02c4933ee614919297873d1b0cc1fbb` (2026-12-06).
Parent contract: [Native DOM workspace migration](native-dom-workspace.md), design-reference.md and existing PR behavior. This plan tightens the parent plan's static SVG exception; it does not waive its gates.

## NMR-G01 — Goal and invariants
Replace the project's fragmented visual/icon architecture with a native-first, monochrome, synchronous and theme-aware presentation layer, with the simplest equivalent rendering technique per visual role. Preserve the existing visual hierarchy, layout and behavior, especially the common Compact/Expanded upper section and metric action geometry. Remove obsolete implementation, not features. No parallel legacy renderer, no compatibility shim without a proven external contract, no patch-on-patch strategy.

Priority order: functional correctness and host compatibility; visual equivalence and accessibility; monochrome theme coherence; simplicity and maintainability; SVG reduction. SVG is vector already; zero SVG is NOT a goal at the expense of quality. Browser composition can rasterize even DOM text; prove rendering quality with real host evidence rather than claiming Unicode inherently solves zoom blur.

Binding invariants:
- Keep supported addDOMWidget integration, native shell/ports, host geometry and zoom, classic/Vue behavior, linked-parameter/native schema fallback, lifecycle, serialization and backend widget identities.
- Preserve all modes (Manual, Manual Sliders, Common Resolutions, Aspect Ratios), tabs, presets and visibility rules, custom values, MP target/actual/deviation, swap, lock, input detection, scaling/automation, keyboard/pointer interactions, undo/redo, subgraphs, import/export/JSON editing and help/status.
- Preserve spacing, alignment, action positions, hit areas, hierarchy, existing semantic warning/success/selection colors and theme inheritance. Icons themselves are single-color, inheriting their contextual foreground; no hardcoded decorative colors, colored emoji, grayscale filters, font-loading pipeline, images/masks or extra rendering dependencies.
- Keep the existing HTML/CSS frame, dots, center guides, drag handles, orientation outlines and native inputs unless a verified defect requires a focused replacement. Never replace editable preview with read-only native preview.
- No modifications to vendor minified JS/CSS or host internals. Document external exceptions, scope tests to project-owned surfaces. No new vendor package to avoid a handful of SVGs.

## Naming and execution protocol
All IDs have one namespace:
- NMR-G01: goal; NMR-M01…M06: ordered milestones; NMR-M01-T01…: atomic tasks; NMR-M01-R01: independent milestone review; NMR-M01-F01…: review findings; NMR-M01-A01…: corrective actions; NMR-M01-G01: milestone gate; NMR-G02: final release gate.
- States: PLANNED → IN_PROGRESS → REVIEW → VERIFIED; BLOCKED when an unmet prerequisite or review issue prevents progression. No VERIFIED without evidence. Record baseline and resulting SHA, changed/deleted paths, assertions, run/artifact links, open findings and decisions. Track all task and gate statuses here or in a single linked evidence log; do not duplicate checklists in multiple documents.
- For each task: inspect the actual current head and consumers; establish a preservation contract; choose retain/rewrite/delete with justification; delete superseded code in the same migration; implement the minimal coherent replacement; validate behavior and update tests. Replace a module or responsibility as a whole when its design is obsolete; retain good modules. No blind patching, duplicate fallback routes or gratuitous rewrite.
- IST → DANN (then/target) definition per milestone below is binding. DANN must be observable, not just code written. Tasks are initially unchecked. Sequence is gated: review and close findings before starting dependent milestone.
- Each R01 is a fresh independent review pass, not an implementation summary. Use a separate reviewer if available; otherwise start from NMR-G01, original baseline and resulting diff without trusting implementation notes, trace actual consumers and negative cases, assess future host/theme/lifecycle risks. Record whether reviewer independence is procedural or truly separate; never claim an independent person/agent was used unless verified.
- Classify findings P0 (blocking function/security/data), P1 (goal/visual/host regression), P2 (maintainability/coverage), P3 (minor). Each finding records evidence, violated goal, root cause, risk, chosen structural remedy, targeted regression and proof. Correct at cause (delete/rewrite where appropriate), not symptoms; re-review corrected diff and rerun affected tests plus regression gates. No open in-scope findings at a milestone gate; only documented out-of-scope issues that do not compromise NMR may be deferred, with rationale. A failing or unavailable required gate means BLOCKED, never silently waived.

## Audited IST and intended rendering policy
- workspace_view.js L9–21 defines 10 glyphs; lock updates the SVG path directly (L191).
- icon_utils.js defines 5 inline and 16 image-backed glyphs; loadIcons creates Image objects, Base64 SVG URLs, CSS masks, and requests graph redraw on load. ResolutionMaster creates SearchableDropdown and PresetManagerDialog; the latter also creates a dropdown. Thus 48 Image allocations per ordinary initialization are implied by code, not a measured performance result.
- 8 image-backed glyphs and 2 inline glyphs have no known concrete productive consumer; verify current tree before deletion.
- aspect_ratio_utils.js L57–82 is live via createPresetColumn L138–168, preset_add_view_renderer.js L627–631 and preset_manager_dialog.js L567. Default preset item L177–209 creates an img; its live reachability remains to verify. Tests exercise it.
- SearchableDropdown, preset manager header/footer, category/preset list and editor actions, duplicate/drag, custom markers, help dialog, model messages and JSON dialog wrappers contain inconsistent glyph paths/fallbacks.
- JSONEditor/Ace is bundled: sprite SVG, CSS backgrounds and embedded SVG masks; modes code/tree/form/text/view/preview. Preserve vendor features. The old twilight theme is a candidate for deletion only after reachability/package/documentation audit; active native theme remains.
- Existing host tests assert no canvas in workspace and no SVG within .rm-plot; they do not enforce whole-project icon policy. Existing host zoom tests and screenshots are retained and extended.

Technique decision order (per role, not blanket replacement):
1. Existing semantic HTML/native control or plain text, inherited host font/currentColor.
2. Ordinary Unicode text glyph with known stable monochrome appearance; fixed optical slot and inherited font/color. No emoji-style fallback. U+FE0E and font-variant-emoji:text may request text but are not guarantees; candidates must pass glyph, missing-box, theme and platform checks. No color filters or forced icon font.
3. Simple HTML/CSS geometry (outline, ratio rectangle, dots/lines). Do not reconstruct complex icons from many pseudo-elements.
4. Small inline SVG only for explicitly justified semantic roles with no equivalent verified text/CSS/native representation. One direct DOM element, currentColor stroke/fill, aria-hidden decorative glyph; no external SVG asset, image, data URL, CSS mask, async load or direct host graph call in project icon code.
5. External vendor or host rendering is a separate boundary, not a project icon exception. Do not fork dependencies; test their actual functionality and visual coherence. If vendor colors conflict, prefer minimal scoped supported theming, never replace feature-rich editor just for icons.

Candidate decision ledger (final technique decided by measured parity):
| Role | Candidate / preference |
|---|---|
| Width, height | ↔ U+2194 / ↕ U+2195; compare width rectangle semantics and optical alignment |
| Ratio | CSS corner/outline geometry or ▭; retain crop-like symbol if simple equivalent not adequate |
| Size | Inline image-like SVG if no equivalent |
| Output | ⤢ U+2922; verify font coverage and recognition |
| Batch | ⧉ U+29C9 or retain layers if not equivalent |
| Swap | ⇄ U+21C4; no visible text; existing slot and accessible name |
| MP lock/unlock | Matched monochrome pair; test text presentation only if visually reliable, otherwise retain inline SVG |
| Automation | ⚡ with U+FE0E if supported; otherwise direct inline bolt |
| Add/edit/star | + / ✎ / ★; compare optical size |
| Settings | ⚙ with U+FE0E if reliable; current folder-gear meaning may require SVG |
| Import/export | ↓ / ↑ with existing labels, confirm direction and affordance |
| Delete | Monochrome trash inline SVG if glyph cannot reliably depict destructive action |
| Duplicate | ⊕ only if clear with existing tooltip/interaction; otherwise inline overlapping-copy glyph |
| Custom preset/category | ✦ or equivalent consistent marker; preserve distinction from built-in/hidden presets |
| Help tip/GitHub | Text or inline tip if needed; brand GitHub logo as justified inline SVG |
| Menu/close/dropdown/scroll | Existing ⋮ / × / ✕ / ▾ / ↓ / →; consolidate only where helpful |
| Warnings/info/success/empty state | Ordinary text/monochrome glyphs; preserve explicit semantic color and messages; no colored emoji |
| Dynamic ratio silhouettes | CSS fitted border rectangle (20px slot, existing padding/radius/stroke; exact aspect ratio) |
| Host-native and vendor | Keep native/rendering boundary; vendor modes and icons audited separately |
| Unused legacy roles | Delete after actual consumer graph check, not migrate speculatively |

## NMR-M01 — Baseline and contract inventory
IST: audit identified rendering defects and reachable paths, but no complete runtime baseline on this head.
DANN: every project visual surface and rendering path is accounted for, reproducible reference evidence and behavior contracts exist, and explicit keep/rewrite/delete decisions are recorded.
- [ ] NMR-M01-T01 — Verify current open draft/head/tree, diff to main and existing parent contract. Inspect all first-party JS/CSS/HTML and backend visual labels, source/asset references, SVG/IMG/data URLs/masks/canvas/text/emoji/pseudo-elements, dynamically invoked methods, CSS loading, actual constructors and tests. Classify live, test-only, dead, vendor, host; resolve default preset path, unused icons, twilight theme and documentation claims.
- [ ] NMR-M01-T02 — Establish genuine before snapshots and behavior baseline: classic/Vue, Compact/Expanded, all tabs and modes, linked fallback, min/default/wide, dark/light/custom theme, real graph zoom 0.5/1/2/4, menu/dropdowns, all preset and JSON modes, help/custom-value/rename/status, empty/selected/disabled/error states; record host/browser versions and DPR. Reuse matching verified CI artifacts only if exact SHA/config; otherwise run actual host. Record known pre-existing failures separately; never normalize them as acceptable.
- [ ] NMR-M01-T03 — Build role→consumer→technique→test ledger (including hidden/alternate branches); test Unicode candidates at actual 14–24px sizes in both themes and available Windows/Linux/browser fonts. Select exact glyphs or explicit exceptions on visual equivalence; report untested OS coverage.
- [ ] NMR-M01-R01 — Fresh review of completeness, dynamic reachability, preservation and baseline reproducibility; correct omissions at source. NMR-M01-G01: verified inventory, recorded reference evidence and decisions; no invented screenshots.

## NMR-M02 — Replace the icon architecture
IST: separate workspace SVG map and icon_utils loader/mask/inline paths; redundant initialization and renderer-coupled state changes.
DANN: one small synchronous semantic glyph facility (or minimal shared functions) with explicit roles, no duplicate icon stores, no graph dependency, no runtime image creation, and a single documented first-party SVG exception registry.
- [ ] NMR-M02-T01 — Design one shared semantic presentation API, using DOM nodes or safe static markup consistently with existing templates; no framework or dependency. Separate role/state from drawing. Define shared optical slots, currentColor, line-height, alignment and accessible handling. No arbitrary HTML injection from user-provided strings.
- [ ] NMR-M02-T02 — Replace workspace glyph map and icon_utils responsibilities wholesale; remove image loader, Base64 conversion, applyIconMask, old Image-based signature, onload/redraw, legacy color parameters and redundant object stores. Migrate dependent consumers atomically in coherent commits (no lingering compatibility aliases). Delete unreachable roles and imports. If a necessary external contract is proven, document the smallest supported adapter and review it.
- [ ] NMR-M02-T03 — Implement only validated Unicode/geometry roles plus minimal monochrome inline exceptions; make the stateful lock select semantic state rather than mutating path internals. Preserve focus and DOM identity of controls; no re-render replacing interactive elements on each update. Test role completeness, safe rendering, zero allocations and no icon-triggered canvas redraw.
- [ ] NMR-M02-R01 — Review responsibility boundaries, all callers, deletion completeness, theme/state/accessibility and lifecycle; inspect negative cases and actual grep results. NMR-M02-G01: one coherent architecture, all migrated references resolve, no image pipeline or dead branches, unit/browser smoke green.

## NMR-M03 — Workspace visual parity
IST: most controls and geometry are native HTML/CSS; ten local SVG glyphs and some model messages require migration/validation.
DANN: same layout, text and functionality in all modes with monochrome semantic glyphs and native geometry; swap/lock remain icon-only, aligned, accessible and independently actionable.
- [ ] NMR-M03-T01 — Integrate final glyph roles into metrics, footer and model info; preserve actual design, text, dimensions, spacing and contextual colors. Keep native controls and CSS geometry; replace colored emoji where present without losing meaning. Retain accessible labels, state announcements, titles and keyboard behavior; verify lock pressed state, name and current action.
- [ ] NMR-M03-T02 — Confirm all display paths: compact/expanded upper parity, resolution/scaling/automation, manual sliders, linked fallback, detection pending/error, custom ratio, long numeric values and narrow/wide nodes. Verify stable DOM/controls, no overlap/clipping, matched optical size/baseline/right edge and focus/disabled contrast.
- [ ] NMR-M03-T03 — Run real host geometry/gesture/zoom, keyboard, swap/lock, MP/ratio, scaling/automation and native fallback regression checks. Capture actual same-state before/after for changed roles, both themes and renderers.
- [ ] NMR-M03-R01 — Independent review of actual screenshots and source against baseline, not a style redesign; fix causes of layout or state regressions and repeat affected matrix. NMR-M03-G01: workspace parity and native host acceptance proven.

## NMR-M04 — Presets, dialogs and complete cleanup
IST: active dynamic aspect-ratio SVGs and inconsistent marker/action paths including img/masks; emoji wrappers and potential legacy theme/default renderer.
DANN: all project-owned secondary surfaces share the same glyph/geometry policy; no feature loss; host/vendor boundaries explicitly retained.
- [ ] NMR-M04-T01 — Refactor dropdown, preset manager header/footer, list/category/preset actions, clone/drag, custom marker and add/edit view into the shared semantic roles; remove per-dialog icon allocation, conditional HTML-vs-text icon detection, old fallback emoji and stale dependencies. Keep hit targets/tooltips/ARIA, filtering, selection, visibility, import/export, drag/reorder/clone, custom categories and deletion semantics.
- [ ] NMR-M04-T02 — Replace getAspectRatioIcon SVG generator and its live column caller with native DOM/CSS silhouette, exact proportional fitting (including extreme ratios, square and invalid inputs), same slot/color/stroke. Reuse pure geometry only where appropriate. Preserve existing large preview. Resolve default preset renderer: delete if genuinely unreachable with tests revised to the live contract, otherwise migrate its img path. No hidden old implementation.
- [ ] NMR-M04-T03 — Review and migrate project-owned help, custom value, rename, status, tooltip, model/validation/empty messages and JSON wrapper symbols. Preserve JSONEditor/Ace vendor sprite/masks and all six modes, editor toolbar/search/validation, file-drop and theme integration. Check actual vendor colors; only minimal scoped theme improvements if necessary. Delete twilight CSS only with proven no references (including docs/package/host loading). Keep necessary vendor files unchanged.
- [ ] NMR-M04-T04 — Re-run source/asset/consumer scan and exercise each dialog and branch (including multiple nodes). Delete orphan CSS, imports, tests for deleted internals and stale docs; retain useful regression coverage with new contracts. Audit text safety for user-defined preset names.
- [ ] NMR-M04-R01 — Review every live and alternate surface against NMR-G01 and M01 inventory; check CRUD/import/export/JSON roundtrip and unchanged vendor boundaries. NMR-M04-G01: no remaining first-party img/mask/data-SVG rendering or undocumented exceptions; all secondary features pass.

## Approved SVG exception ledger

The current registry exceptions are retained to preserve optical detail and meaning. Production role/size probes and runtime capture inventories supply evidence; an entry alone is not proof of optical equivalence. These are explicit architectural allowances, not proof of all-platform visual parity. Reassess on M05 review; do not extend without evidence and a matching test.

| Role | Reason |
|---|---|
| width | Outline and width arrows preserve the existing combined shape |
| height | Existing optical arrow length and symmetry |
| ratio | Crop corners are more specific than a plain rectangle |
| size | Image-outline meaning and internal detail |
| output | Opposing directional arrows with consistent stroke |
| batch | Layer stack rather than overlapping box ambiguity |
| lock | Consistent closed lock silhouette across fallback fonts |
| unlock | Matched open lock silhouette across fallback fonts |
| bolt | Existing outline and optical balance |
| custom | Folder-heart distinction for custom presets |
| delete | Reliable trash silhouette rather than emoji fallback |
| edit | Existing pencil geometry |
| settings | Folder-gear combination rather than a generic gear |
| duplicate | Overlapping copy rectangles and plus |
| tip | Recognizable bulb without emoji rendering |
| github | Brand mark geometry |

Only the registry owns these SVGs. JSONEditor/Ace's editor mount is a separate vendor subtree; the surrounding dialog is owned. The detached 1×1 canvas in canvas_theme.js parses CSS colors, not UI content.

## NMR-M05 — Enforce the architectural and visual contract
IST: existing tests narrowly prohibit SVG inside plot, not all owned surfaces; some checks validate geometry but not monochrome rendering.
DANN: enforceable narrow first-party policy plus real host evidence; tests cover behavior not incidental implementation.
- [ ] NMR-M05-T01 — Add maintainable static checks on first-party sources and runtime DOM: no icon Image creation/data SVG/masks, no owned canvas or geometry SVG, no unlisted SVG roles, no colored emoji fallback or external icon dependency. Precisely scope exclusions to vendor/host; avoid banning legitimate input images in detection logic or SVGA preset names. Assert approved exceptions are used and documented. No brittle global string ban.
- [ ] NMR-M05-T02 — Add focused tests for candidate glyph font coverage/fallback behavior, pixel monochrome/contrast on neutral background (account for antialiasing and semantic color), dimensions/position/no missing glyphs, focus/ARIA/disabled/pressed states, no load-triggered graph redraw, multi-node disposal/reopen and screenshot regression. Use human visual comparison in addition to robust automated assertions, not exact pixels across OS fonts.
- [ ] NMR-M05-T03 — Extend existing browser fixture and real ComfyUI Playwright suite; pin and verify actual supported backend/frontend artifact versions per parent plan; fail closed on silent host fallback. Exercise both renderers, dark/light/custom palette, both sizes/all tabs, manual and linked fallbacks, 50/100/200/400% graph zoom, representative DPR 1/2 and supported browser/platform coverage; include secondary dialogs and all six vendor modes. Capture actual matched screenshots plus zoom crops and source/commit/run metadata. Assess screenshot sharpness separately from icon count, compare native reference controls under same host transform. Record unsupported platform tests rather than claiming universal glyph support. If a glyph is unreliable, choose existing direct inline SVG instead of adding a font package.
- [ ] NMR-M05-R01 — Independently inspect test coverage, false positives/negatives, evidence provenance, CI and screenshots; remediate causes rather than lowering assertions. NMR-M05-G01: required unit/Python/browser/real-host tests green and verified visual evidence; no mandatory missing environment.

## NMR-M06 — Integration audit and handover
IST: structural changes need repository-wide verification and parent PR gates remain pending until proven.
DANN: single coherent implementation, no unnecessary code or new dependencies, traceable exceptions and evidence; draft remains until final acceptance.
- [ ] NMR-M06-T01 — Compare final tree/diff to audited baseline and parent reference. Reconcile all role ledger entries and findings; check deleted modules, orphan imports/styles/assets, no old renderer, preserved backend/API/serialization/host lifecycle. Record final first-party glyph inventory, SVG exception reasons, external vendor scope and measured impact where evidence exists (no invented performance gains).
- [ ] NMR-M06-T02 — Run final complete CI on exact final HEAD, verify actual host screenshots/artifact metadata and baseline comparison, update documentation and parent plan with links to evidence, not premature checkmarks. Publish actual matched dark Compact/Expanded captures as review evidence, additional matrix retained in artifacts.
- [ ] NMR-M06-R01 — Fresh cross-milestone review of final diff, semantic contracts, visual parity, tests, security/accessibility, future host compatibility, KISS and all resolved findings. Remediate causes, rerun affected/full gates on final SHA, re-review. NMR-M06-G01: no open in-scope issues and no unsupported acceptance claims.

## NMR-G02 — Final definition of done
All NMR milestone gates VERIFIED, final head and actual run/artifacts recorded, no own image/mask/Base64 icon pipeline or unused role code, no geometry SVG, only documented justified small inline SVGs; all glyphs monochrome by contextual foreground and verified for supported environments; no colored emoji fallbacks. Existing layout and features preserved, including vendor editor and host fallback. Native host and parent plan gates fully passed. If real host/browser or required evidence is unavailable, leave PR draft and identify blocker. Do not mark Ready or merge autonomously; owner approval and existing PR process remain binding. Unchecked tasks/reviews/gates remain open until their evidence has been reconciled; owner-directed merges are not equivalent to technical verification.
