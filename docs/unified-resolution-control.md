# URC — Unified Resolution Control

Status: PLANNED — planning only, no product work started.
Planning baseline: main `31db43d848c8aecb45a7b1e22d980d5c9395dcae`, tree `112179abf9cb1aff6a515edf7cf0a227db69e1ac` (recheck at implementation entry).
Authority: owner instructions of 2026-12-09 and [permanent Development and CI rules](../README.md#development-and-ci). This is the single active plan after integration; no parallel roadmap. Planning PR does not authorize implementation, integration or release. Proposed details below are explicit implementation assumptions, not claims of owner approval or verified feasibility.

## 1. URC-G01 — Goal and target architecture

IST: separate format solver, direct dimension edits, independent MP and numeric ratio locks, base alignment, snap step, optional scaling alignment/ratio, model profiles and automation strategies produce overlapping sizing policies. DANN: a single resolution contract: native effective latent divisor defines the only pixel grid; four connected locks describe user intent; aspect, size, presets, detection and automation all commit through the same coherent dimension policy. Width, height, latent geometry and output factor agree for node-controlled results. No separate manually configurable grid or model-policy system.

| Input/authority | Responsibility |
| --- | --- |
| Native MODEL / manual latent format | Effective latent shape, channels, rank, divisor, compatibility and resource limits |
| Width, height, aspect, MP, preset, image detection or applied scaling | Requested dimensions or sizing intent |
| Unified lock state | Which properties may change |
| Existing resolution calculation domain, simplified | Resolve feasible grid-aligned dimensions, or reject without partial mutation |
| Native execution | Validate final effective geometry; allocate latent and calculate output factor from final dimensions |
| Shared workspace | Show true values, provisional state and clear conflicts; no independent math policy |

One semantic authority per contract; equivalent JS/Python calculations only where both runtimes genuinely need them, proven with common cases. Do not add a generic constraint engine, framework, or server round-trip to every UI gesture. Retain native host ownership.

### Reference and adaptation

Primary reference: [RCR original planning PR #13](https://github.com/Justify87/Comfyui-Resolution-Master/pull/13), [retrieved RCR plan at c5ed059b](https://github.com/Justify87/Comfyui-Resolution-Master/blob/c5ed059b79868f35ed82a5cb28f093389208fe05/docs/repository-cleanup-refactoring.md), [RCR-M06 #21](https://github.com/Justify87/Comfyui-Resolution-Master/pull/21), [M07 #22](https://github.com/Justify87/Comfyui-Resolution-Master/pull/22), [M08 #23](https://github.com/Justify87/Comfyui-Resolution-Master/pull/23), [M09 #24](https://github.com/Justify87/Comfyui-Resolution-Master/pull/24). Adapt structure and semantic work method, not superseded approval bureaucracy or historical preservation of now explicitly retired features.

| RCR method | URC adaptation |
| --- | --- |
| Per-file/symbol/consumer inventory and preservation matrix | M01 identify vertical feature chains and external contracts; M04 remove exclusive consumers |
| Cleanup before semantic restructuring where possible | Establish inventory and retirement boundaries first; delete superseded active paths coherently with their replacement, not a destructive intermediate product |
| Domain and cross-runtime consistency | M02 shared sizing/lock contract and actual JS/Python parity |
| Native host/lifecycle and preset ownership | M03/M04 preserve actual host and preset data contracts |
| R01 fresh review, Fnn findings, Ann causal corrections, G01 gates | Apply to each milestone; final cumulative M05; follow current permanent rules |
| Git/PR evidence, active plan only, remove after completion | One plan, no parallel logs or archives; material evidence in PR and CI |

### Execution and tracking

IDs: URC-G01 goal; URC-M01–M05; URC-Mnn-Tnn (T01–T27 globally unique); R01 fresh review, Fnn findings, Ann corrections, G01 milestone gate; URC-G02 final cumulative integration gate. Status PLANNED → IN_PROGRESS → REVIEW → TECHNICALLY ACCEPTED; BLOCKED on demonstrated unresolved prerequisite; VERIFIED only after actual integration. All milestones initially PLANNED. One coherent **implementation PR** with five internal milestones is proposed (separate from this planning PR); no ordinary per-task owner approvals. If scope must split for a demonstrated reason, update the single plan within delegated authority. Do not claim partial milestones integrated while the shared PR is draft. Read current main/open PRs and permanent rules, including competing work (at planning time #36 Automation label changes is open); do not overwrite or resurrect superseded code. Record exact base/head/tree, material decisions, actual commands, test/run/artifact links and unresolved limitations in PR. Fresh review independent of implementation rationale; separate context/reviewer if available, otherwise disclose procedural independence. Classify findings P0 correctness/security/data loss, P1 functional/host/visual/goal regression, P2 maintainability/coverage, P3 minor; record cause, risk, code anchor, correction and proof. Correct at cause; re-review and rerun affected tests. No confirmed material finding remains at acceptance. Current rules permit autonomous ordinary steps and technical Ready after implementation/review; main merge requires explicit owner authorization of exact candidate. Remove temporary plan on completion in the reviewed integration candidate, not an archive.

## 2. Binding feature disposition and preservation

Explicit owner decisions: retire Base Alignment and Model Profiles completely (UI **and** code); only latent determines step; keep/redesign exact-size presets; add ratio/width/height locks alongside MP lock with coherent dependencies; automatic latent alignment default behavior; remove redundant options. Owner's tentative suggestions on Prioritize Alignment/Apply Model Rules are resolved here by the actual semantic distinction: they are redundant under the new contract, but existing model rules include more than latent geometry (non-native limits, closest presets, pixel ranges). Those heuristic policies are intentionally retired, not silently reimplemented as latent properties.

| Existing feature | DANN / reason |
| --- | --- |
| Base Alignment | Delete independent grid, UI, state, solver parameter, tooltip and tests; grid comes only from latent |
| Model Profile | Delete category-as-model selector, profile registry, model-specific policies, strategy config and legacy execution branches |
| Apply Model Rules / Model Info | Delete action/automatic checkbox, artificial caps and recommendation UI; retain true native latent diagnostics |
| Exact Size Preset | Replace two selectors with one searchable grouped Resolution preset menu; nominal dimensions remain exact in catalogue |
| Snap to Alignment / Snap Step | Replace separate action, checkbox and custom step with obligatory grid normalization in sizing operations; no independent toggle in proposed target |
| Prioritize Alignment | Delete; grid is mandatory, not a consequence of Ratio Lock |
| Prioritize Ratio / numeric Ratio Lock | Replace by universal Aspect Ratio Lock, including applied scaling and detection; remove independent flags |
| MP Lock | Retain and integrate into common state |
| Width / Height Lock | Add as directly associated viewport controls |
| Fit to Preset | Retain and decouple from model profile; use visible catalogue |
| Smart Fit | Proposed retirement; separate closest-aspect-only policy no longer needed for intended UX (not identical to explicit aspect selection; disclose behavior loss) |
| Aspect ratio editor, MP controls | Retain complete format catalogue, gestures, swap, compact/expanded parity, nonlinear 0.1–30 MP controls |
| Output Scaling | Retain Factor/Megapixels/Preset modes and independent downstream factor semantics; applied resize alone changes base |
| Auto Detect | Retain source-first/native core integration, supported source resolution, actual tensor authority, stale result/restore contracts; apply common sizing policy |

Preservation: extension/registry/package identity, entrypoints, native MODEL and IMAGE inputs, Width/Height/Rescale Factor/Batch/Latent outputs names/types/order, batch/latent options and native effective format support incl. channels/rank/temporal constraints, manual compatibility checks, no-MODEL fallback, unknown role rejection, allocation bounds and warnings, source geometry/acknowledgment, native job feedback validity, async invalidation, linked schema, save/reload/undo/redo/clone/re-add, multiple instances, Classic/Vue, focus/accessibility/zoom/theme, current layout and monochrome glyph contracts. Preserve custom preset ordering, visibility, import/export/merge/replace, rename/clone/DnD, JSONEditor modes, atomic storage, invalid-document recovery/exact bytes and isolation; vendor unchanged. Preserve logging/diagnostics and tests that protect retained behavior. No release or unrelated cleanup.

Explicitly superseded: prior independent base/snap/model policies, old lock semantics and previous exact requested-vs-represented mismatch for **node-controlled** sizing, subject to M01 contract proof. Do not conflate these deliberate changes with unrelated regressions. Native externally linked dimensions/API and saved workflow compatibility need explicit proof/migration, not positional widget shifts or implicit rewrites.

## 3. Native latent grid and execution contract

| Format | Effective divisor |
| --- | --- |
| Manual 4×8 | 8 |
| Manual 128×16 | 16 |
| Auto, effective native format known/current | Actual spatial divisor, not hardcoded family table |
| Auto before confirmed model evaluation | Clearly provisional 8, not a claim about model |
| Auto without MODEL | Existing 4×8 fallback; downstream compatibility unverified |

Use actual supported native `model.get_model_object("latent_format")` at execution, including patches; distinguish preview data from effective runtime model. Native evidence: [loader implementations](https://github.com/Comfy-Org/ComfyUI/blob/master/nodes.py), [latent formats](https://github.com/Comfy-Org/ComfyUI/blob/master/comfy/latent_formats.py), [model detection](https://github.com/Comfy-Org/ComfyUI/blob/master/comfy/model_detection.py), [model patcher](https://github.com/Comfy-Org/ComfyUI/blob/master/comfy/model_patcher.py). Pin actual host refs in M01. Pre-execution native metadata and selected filename may be available but descriptive metadata is not authoritative. Check public host mechanisms and smallest discriminating proof; no promise of preflight detection. If unavailable, existing provisional UI + verified runtime format is sufficient provided backend normalization and feedback work. Reuse existing current-job feedback only within proven validity; no polling, new cache, guessed family, private store, extra endpoint or premature model loading. Recheck effective format after source/connection/patch change; stale feedback never drives current calculations.

All node-controlled sizing paths use the same grid: numeric widths/heights (including native UI stepping where supported), aspect buttons/drag/custom, MP slider/quick/numeric, presets, swap, detected sizes and applied scaling. Positive integer W,H multiples of D; enforce existing bounds and resources. UI step is D where one dimension is free, potentially a larger multiple when a locked exact ratio demands it. No arbitrary 64px native widget step in the new active sizing path. Existing input/output identity preserved; prove how native schema fallback communicates intent and dynamic step; do not mutate private host widget internals.

Proposed rounding: choose nearest feasible size to the requested intent, ties prefer smaller dimension/area, then deterministic tie-break. Axis-only free rounding e.g. 1000 → 992 for D=16 (tie with 1008); D=8 leaves 1000. Preserve target ratio/MP where required, not just independently round each axis if constraints apply. For node-controlled results final W/H outputs and latent represented geometry equal; calculate output factor against final dimensions. No silently different size for a linked exact dimension: reject incompatible fixed input with actionable message; compatible linked inputs participate as fixed dimensions. Verify direct API/native fallback sizing contract, lock serialization and explicit vs automated origin; do not reintroduce information loss. At runtime if effective grid cannot satisfy lock/link constraints, fail before allocation without silent unlock. Frontend rejects invalid edit atomically, retaining prior state; backend cannot claim prior preview is valid if actual format differs. Runtime normalization need not silently rewrite editor; existing transient native receipt may report actual result, with proper invalidation. M01 prove frontend→prompt→backend intent and output visibility (including before first run); if current public host cannot support required semantics, choose smallest supported design or document actual blocker.

## 4. Unified mathematical lock state

Canonical committed dimensions W,H; actual ratio R=W/H; actual area A=W×H; MP=A/1e6. Two independent exact properties determine a pair. Persist **one** lock mode: none, width, height, ratio, mp, all. Derive four icons from mode; never store four independent booleans. Ratio lock captures exact reduced ratio of committed geometry (or exact requested ratio only if actually achievable); MP lock holds stable target budget with controlled rounding, not a claim of exact realized area. When transitioning to all, freeze actual W/H without resizing; actual ratio/MP derived; retain truthful target vs actual display. M01 formalize whether MP target is rebased when entering/leaving all; proposed capture actual on entering all and use that value on release to MP, explicitly avoiding a contradictory frozen target. No drift in repeated MP-locked sizing.

| Current state | Click Width | Click Height | Click Ratio | Click MP |
| --- | --- | --- | --- | --- |
| none | width | height | ratio | mp |
| width | none | all | all | all |
| height | all | none | all | all |
| ratio | all | all | none | all |
| mp | all | all | all | none |
| all | height | width | mp | ratio |

All means all four locked. The all-state unlock rule is the proposed symmetric extension of owner's explicit Width unlock example; no history of lock order. Toggle itself never changes dimensions. With width locked H free; height locked W free; ratio locked both can scale proportionally; MP locked both can vary with fixed target; all locks prevent any size change. Exact reduced ratio p:q requires W=p×D×k, H=q×D×k, k positive integer; for 3:2 D=8 W increments 24/H 16. For arbitrary coprime ratios feasible steps may be large: don't weaken ratio silently, reject impossible target within bounds. A locked MP target uses existing multiplicative area tolerance (1.10) for target-based calculations; M01 validate applicability for all edit paths, exact ratio and edge bounds; reject if no valid solution rather than drift or hide rounding. Existing unlocked target-ratio tolerance (1.05) and area tolerance are baselines, not license to ignore a hard ratio lock. Preserve target vs actual when relevant; avoid redundant state and cyclic recalculation.

## 5. Unified sizing actions and conflict policy

| Action | Required behavior |
| --- | --- |
| Width/height edit | Free other dimension unchanged by default; ratio lock adjusts proportionally; MP lock adjusts counterpart; fixed other dimension retained; cannot edit locked axis |
| Aspect change (buttons, custom, drag) | Block if ratio/all locked; otherwise keep locked width, height or target MP; no-lock preserve existing long-edge semantics |
| MP change | Block if MP/all locked; otherwise keep fixed axis or ratio; default keep current aspect as closely as possible |
| Preset | Use nominal dimensions as requested pair; exact if feasible, nearest grid-compatible result otherwise; reject lock conflicts, no auto-unlock |
| Swap | Exchange W/H exactly if feasible; reject fixed-axis or ratio conflicts (square no-op), respect MP |
| Detect image | Source geometry authoritative as input; apply same grid/locks to output, not mutate source; all mode no base resize |
| Fit to preset | Match visible catalogue with deterministic aspect/area/orientation and feasible lock/grid policy; no model-specific category restriction |
| Resize using scaling | Apply active mode to base through common resolver; keep factor-only output semantics independent |
| Change latent | Resolve with actual/provisional D and same locks; conflict rejects change atomically or fails at native execution |
| Linked input | Honor link as fixed external input; reject incompatible constraints, never disconnect or rewrite source |

Priority: native technical compatibility and active hard constraints must both hold; then explicit user action; then deterministic nearest feasible result. No solution = explain and retain prior valid state or fail native execution. MP lock target tolerance is explicit soft geometric deviation, not arbitrary override. In all mode no base resize, batch and downstream factor remain editable. Confirm semantics for incompatible preset vs adjusted size: do not reinterpret a locked ratio or fixed dimension to fit a conflicting preset. Stale async responses never commit. All frontend/backend paths agree on tie-break, tolerance, overflow/bounds and no-op behavior. Preserve native numerical unchanged confirmation no-op where no host event exists; no interception to manufacture events.

## 6. Presets — one searchable dropdown

Replace category selector and exact size selector with one grouped, searchable **Resolution preset** control, reusing current searchable dropdown and preset manager. Groups are organizational only, not model rules. Each row has aspect thumbnail (monochrome), name, nominal W×H and MP; search name/group/dimensions; keyboard/focus, dark/light and hidden/custom behavior preserved. Manage presets entry opens existing manager; no extra framework. Stable identity group + name (duplicate names possible); indicate adjusted actual output and nominal request, never mark rounded result as exact. Incompatible selections explain lock conflict. Preserve custom entries even in former model-named user categories; built-in model-specific catalogue retired, no active model semantics. Existing hidden entries for retired built-ins may be discarded after migration; preserve hidden semantics of surviving entries and all custom data.

Proposed built-in catalogue (common intended target sizes, not platform requirements):

| Group | Name | W×H | Ratio |
| --- | --- | --- | --- |
| General | Square Small | 512×512 | 1:1 |
| General | Square | 1024×1024 | 1:1 |
| General | Square Large | 2048×2048 | 1:1 |
| Display & Video | HD | 1280×720 | 16:9 |
| Display & Video | Full HD | 1920×1080 | 16:9 |
| Display & Video | QHD | 2560×1440 | 16:9 |
| Display & Video | 4K UHD | 3840×2160 | 16:9 |
| Display & Video | 8K UHD | 7680×4320 | 16:9 |
| Social Media | Instagram Square | 1080×1080 | 1:1 |
| Social Media | Instagram Portrait | 1080×1350 | 4:5 |
| Social Media | Instagram Story / Reel | 1080×1920 | 9:16 |
| Social Media | YouTube Thumbnail | 1280×720 | 16:9 |
| Wallpapers | Smartphone Wallpaper | 1440×2560 | 9:16 |
| Wallpapers | Ultrawide Wallpaper | 3440×1440 | 43:18 |
| Photography | Photography Landscape | 3000×2000 | 3:2 |
| Photography | Photography Portrait | 2000×3000 | 2:3 |

Nominal preset values may not align: Full HD D=16 → 1920×1072 (tie down); Instagram Portrait D=8 → 1080×1352; 4K UHD D=16 exact. Display actual and requested if adjusted; avoid misleading exact-name assertion. Preserve existing exact custom values in storage, including sizes above 30 MP up to existing dimension/resource limits; 8K is 33.1776 MP, not a reason to raise slider cap. M01 define how direct/preset sizing outside slider range is represented; preserve existing range distinction. Fit matching should not repeatedly switch preset due to rounding or choose an unrelated extreme size; define deterministic candidate metric using existing proven approach and actual feasible candidates; no extra configurable preference.

```text
Resolution preset   [ Full HD                 v ]
                     Search presets…
                     General
                       □ Square          1024×1024 · 1.05 MP
                     Display & Video
                       ▭ Full HD          1920×1080 · 2.07 MP
                       ▭ 4K UHD           3840×2160 · 8.29 MP
                     Social Media
                       ▯ Instagram Portrait 1080×1350
                       ▯ Instagram Story / Reel
                     Custom / user groups …
                     Manage presets…
```

## 7. Automation

Retain Detect connected image and two independent Run now / Automatic actions: Fit to preset, Resize using scaling. Preserve order Fit → Resize for both enabled, source detection and freshness, then final unified resolution policy (ensure intermediate actions cannot violate locks or drift; M01 choose minimal atomic composition). Delete separate Snap/Apply model rules rows, automatic flags, snap value, Prioritize alignment and Prioritize ratio, and Smart Fit proposed removal. Alignment is a mandatory intrinsic step, not a hidden legacy action toggled on. Ratio Lock is universal; output factor alone unaffected. No silent constraint bypass during fallback execution or detection; retain source/acknowledgment semantics where required and accurate detection status. Show current native grid/provisional status and lock-respected hint only if useful; do not duplicate primary latent UI.

```text
Automation
[ ] Detect connected image
Run now                         Automatic
[ Fit to preset              ]     [ ]
[ Resize using scaling       ]     [ ]
Native latent alignment      Auto · 16 px (or provisional)
Active resolution locks are respected
```

## 8. Shared native frontend design

Retain existing viewport and layout; Compact default, Expand left, only one latent selector above viewport, tabs below aspect catalogue, width bottom center, height right center, scale and batch outside frame at corners; ratio centered, swap immediately beside ratio, new ratio lock beside swap, MP lock existing position; new width and height locks immediately associated with respective values. All four buttons native monochrome semantic glyphs, focusable, accessible names, pressed/disabled state, tooltip with consequence; no extra dedicated lock rows. Locked controls clearly disabled (or constrained), locks remain operable. Avoid overlaps/clipping at extreme ratios, narrow node, DPR/zoom. Keep complete 25 aspect catalogue in two rows plus Custom/Swap, native typography and visual handles where permitted. Do not create a second renderer/state for Compact. ASCII sketches schematic (L locked, U unlocked; actual native icons not letters).

```text
EXPANDED
[Compact]                           [Latent: Auto · 128×16 v]
           +--------------------------+
           |                          |
           |       3:2 [swap] [L]     |  Height
           |       1.57 MP [U]        |  1024 [U]
           |                          |
           +--------------------------+
Scale 1.0x        Width 1536 [U]             Batch 1
Aspect ratio                           [1:1] [Custom]
[ landscape pills — full existing catalogue         ]
[ portrait pills  — full existing catalogue         ]
[ Resolution ] [ Output Scaling ] [ Automation ]
Target megapixels                         1.57 MP
[0.1] [1] [2] [4] [8] [16] [20] [30]
|--------o-----------------------------------|
Resolution preset                  [ Choose preset v ]
[ ] Auto                                      Ready

COMPACT — all locked example
[Expand]                            [Latent: Auto · 128×16 v]
           +--------------------------+
           |       3:2 [swap disabled] [L]  Height
           |       1.57 MP [L]        |  1024 [L]
           +--------------------------+
Scale 1.0x        Width 1536 [L]             Batch 1
Aspect ratio (disabled; full catalogue remains visible)
Target megapixels (disabled)
[ ] Auto                              Resolution locked
```

No extra internal header, no new theme, gradients, decorative SVG, CSS framework or duplicated latent label. Follow native design tokens and existing glyph exceptions. Preserve shared status/details; actual ratio/MP and requested-vs-realized dimensions truthful, pending native format explicit. Use actual host screenshots not schematic as acceptance evidence.

## 9. Ordered implementation milestones (all PLANNED)

### URC-M01 — Architecture, inventory and feasibility

IST: actual main has independent policies in both runtimes, serialized schema and host fallback. DANN: complete source inventory and proven minimal contract before semantic rewrite.
- URC-M01-T01: reconstruct actual main/tree, open PRs, relevant RCR/MLI/WWR/scaling history, permanent rules and current CI selection. Reconcile open #36 scope and current labels; don't touch unrelated work.
- URC-M01-T02: inventory all first-party paths, primary owning milestone per affected file; trace model/profile/grid/ratio/snap/smart-fit/preset producers/consumers, schema/serialization/dynamic dispatch/CSS, API, tests and docs. Classify retire / replace / preserve / migrate; record code anchor, caller, evidence, risk, decision, regression. No grep-only dead-code proof.
- URC-M01-T03: validate six-state transition table, math, exact vs target, all-state target capture, rounding/tie, bounds, tolerance, impossible and no-op cases. Establish common fixture cases and define intent for every action in §5.
- URC-M01-T04: pin supported ComfyUI core/frontend refs; verify public native latent format and effective MODEL/patch contract, pre-run availability (direct loader metadata vs actual runtime), dynamic numeric stepping, Classic/Vue native fallback. Small discriminating real-host proof; no speculative infrastructure if unavailable.
- URC-M01-T05: prove editor/prompt/backend contract for provisional correction, lock intent and links, requested/represented dimensions, source detection acknowledgment, same execution factor and output; decide minimal serialized fields; verify actual current feedback invalidation. If required information is absent, solve causally or report evidence-backed blocker.
- URC-M01-T06: migration proof for old widget arrays/workflow JSON/API prompts, removed inputs, custom preset formats, old locks and native fallback; decide compatibility boundary and minimal one-time conversion. Verify 30 MP slider vs larger presets. Record deliberate behavior changes and assumptions in §11.
- URC-M01-R01/G01: fresh review of inventory, proof and preservation; no implementation of unproven architecture. Gate: all sizing/lock/external/migration contracts feasible or concrete blocker; no false claim of pre-run recognition.

### URC-M02 — Resolution domain, solver and locks

IST: format_model, reference_dimensions, canvas commit and Python fallback own different policies. DANN: coherent minimal grid/lock/intent semantics.
- URC-M02-T07: simplify existing format solver and direct edits into a single coherent sizing contract; shared mathematical fixtures for JS/Python; avoid generic solver or duplicate state.
- URC-M02-T08: implement six lock modes, derived icon/availability and canonical actual W/H; persist targets only when needed.
- URC-M02-T09: implement 24 transitions, capture/release rules, restoration and atomic no-op; no history or independent flags.
- URC-M02-T10: derive grid solely from selected/effective latent, replace 64px native step in applicable path, apply every sizing operation; support actual native divisors beyond 8/16 when already supported.
- URC-M02-T11: implement exact ratio, fixed axes, MP tolerance and default long-edge/current-aspect semantics; deterministic feasible candidate/tie and bound handling, no cumulative target drift.
- URC-M02-T12: reconcile backend schema/intent, native MODEL runtime normalization and allocation, requested-vs-actual feedback and output factor recalculation; preserve linked input and source contracts. No unapproved silent correction of externally fixed sizes.
- URC-M02-T13: actionable conflict/error/no-solution, invalid input and stale request behavior; no partial commits or silent unlock; test actual negative paths.
- URC-M02-R01/G01: independent review and targeted JS/Python parity, native execution proofs, lock/rounding/negative cases; no unresolved material findings.

### URC-M03 — Presets and shared UI

IST: separate selectors, checkbox and split affordances. DANN: single grouped preset picker, four contextual locks and existing shared viewport.
- URC-M03-T14: replace built-in catalogue with §6 common targets; preserve custom data/nominal exact dimensions.
- URC-M03-T15: grouped searchable selector and nominal vs actual feedback, stable identity, keyboard navigation; reuse existing component.
- URC-M03-T16: adapt existing manager and import/export, ordering, hide, rename/clone, DnD, six JSONEditor modes, validation/recovery; no vendor changes.
- URC-M03-T17: add three new contextual buttons and integrate MP lock per §8, using existing native controls/glyphs.
- URC-M03-T18: state-based input availability, actual operation validation incl. swap/drag/quick buttons/numeric/preset/linked; locks stay operable; factor and batch unaffected.
- URC-M03-T19: update tooltips/accessibility/status/pending native info/error text; no misleading exact or model assertions.
- URC-M03-T20: verify Compact and Expanded parity and layout at extremes, themes, DPR, Classic/Vue; use real host screenshots and keyboard/pointer interactions.
- URC-M03-R01/G01: review actual DOM and state wiring, preset lifecycle and native host evidence; no UI-only mock as proof.

### URC-M04 — Automation, migration and semantic cleanup

IST: old grid/model/smart-fit and ratio policies in UI, state, JS/Python payloads, native schema, docs and tests. DANN: no active retired feature chains; retained behavior integrated.
- URC-M04-T21: route detection and applied scaling/automation through unified contract, preserve supported sources, ordering, stale results/restore and native fallback; test all lock modes and combinations.
- URC-M04-T22: retain Fit to preset using visible common/custom catalogue, deterministic matching, no category/profile filter. Remove Smart Fit per §11 assumption; document distinction.
- URC-M04-T23: delete model profile registry and model-rule calculation strategies, legacy policy map, info UI, auto rule flags/payloads, exclusive helpers and tests; preserve shared native format detection and valid generic preset functions.
- URC-M04-T24: delete base alignment, manual snap step, snap action/automatic flag and exclusive math/UI/API/defaults; only native divisor remains. Reuse surviving generic sizing math if necessary, not old feature.
- URC-M04-T25: remove old numeric ratio lock flag/ratio, scaling priority flags and duplicate MP state in favor of unified contract; verify every consumer, no hidden live compatibility mode.
- URC-M04-T26: implement minimal evidenced migration; old model/base/snap/auto rule options ignored/removed; old MP and aspect locks map to mp/ratio/all; old Prioritize Ratio scoped to automation must not silently become global in conflict (proposed explicit migration mapping below); custom data retained; old W/H kept as intent; validate widget indices/API compatibility. Preserve prior source/linked semantics and no silent data loss.
- URC-M04-T27: per-file vertical cleanup of retired imports/exports/functions/config/labels/comments/CSS/tests/fixtures/docs and stale schema/route/payload paths. Delete exclusive dead paths; retain only proven compatibility ingress without executing old logic. Update README/product help accurately; do not touch legal/vendor or unrelated tooling.
- URC-M04-R01/G01: reconcile inventory and actual deleted consumers, serialization migration and auto fallback; no surviving active retirement code. Relevant tests and host checks pass.

### URC-M05 — Cumulative verification and technical acceptance

IST: integrated implementation candidate on separate PR with all prior scope complete. DANN: entire plan reconciled against actual behavior and independently reviewed; ready for authorized integration.
- URC-M05-R01: fresh whole-candidate review from goal, actual baseline, §2 preservation, all twelve sections and diff. Reconcile task IDs T01–T27, findings/corrections, retained vs removed paths, proof limitations; correct and rerun affected checks. No unresolved material findings.
- URC-M05-G01: complete mathematical and integration matrix below, actual logs and required artifacts, full manual cumulative regression on exact HEAD, current host matrix and meaningful negative controls. Mark Ready per permanent rules only after technical preparation. Actual exact merge-candidate scope and selected suites/merge-gate must pass; manual run is not substitute. Remove completed plan in reviewed closure candidate, renew affected review and exact gate. Owner explicit candidate-specific merge approval; immediately reverify current base/head/candidate/tree/gate and after merge actual main. URC-G02 final VERIFIED only then; no release.

### Verification matrix

| Contract | Positive and negative evidence |
| --- | --- |
| Grid | D=8 1000→1000, D=16 1000→992 when free; 1008 both; native actual divisor; W/H and latent represented geometry agree; incompatible external fixed input rejects |
| Ratio | Exact 3:2, D=8 increments 24/16; incompatible target/bounds rejects; repeated edits stable |
| MP | Stable target within controlled tolerance; no drift across changes; unsatisfiable case fails |
| Width / Height | Fixed axis never changes; other axis responds; incompatible format rejects |
| Locks | All 24 transitions, all mode frozen, unlock W→H/H→W/R→MP/MP→R; save/reload/undo/redo and migration, no hidden independent flags |
| Every action | Manual/numeric/gesture/MP/preset/swap/auto-detect/fit/resize/latent change, disabled and no-op paths; no partial commit |
| Runtime | Native SDXL/Flux.2 and representative supported formats including channels/rank/temporal, no MODEL fallback, actual patches/unsupported roles, provisional vs actual, stale/changed source feedback, resources/bounds; linked dimensions and native API |
| Parity | Identical contract fixtures JS/Python; actual frontend-to-backend request and native output, fallback and stale/error cases |
| Presets | Full HD rounded label, Instagram portrait, exact 4K; 8K above slider cap; custom data, duplicate names/group, hide/order, search, manager, JSONEditor, import/export, recovery, two instances |
| Automation | Detection sources and stale restore, fit then resize, lock respect and output factor independent; runtime fallback parity |
| Host/UI | Native Classic/Vue and actual regression matrix, Dark/Light, DPR1/2, Linux/Windows browser as workflow, zoom, extreme formats, keyboard/focus, compact/expanded, screenshots and negative controls |
| Cleanup | No active removed features, schema or payload ghosts; only narrowly justified migration ingress; tests/docs/comments correct |
| CI | Full manual cumulative suite plus actual formal selected exact-candidate checks, logs and necessary artifacts, merge-gate success |

## 10. Explicit non-goals and cleanup method

No user-configurable alignment, own model database, filename heuristics, premature model loading, new generic constraint engine/library, parallel old/new architecture, redundant state, timers/polling/private host interception, speculative wrappers/endpoints/cache, unnecessary options, wholesale UI redesign, unrelated dependency/workflow/formatting churn, weakened tests, timeout inflation, or release/admin work. Use host public native facilities. Preserve active contracts not superseded in §2. For every candidate trace dynamic mixins, string-dispatched controls, DOM events/CSS, decorators/routes/schema, async request producers/consumers, serialized widgets/JSON, tests and external APIs; delete exclusive vertical chains with proof. Comments explain why/invariants/units/host constraints; delete stale descriptions, not legal/provenance or necessary compatibility. Keep one current product description per contract. No test count/LOC quota.

Planning anchors (not a complete inventory): `aztoolkit.py` schema step=64, old automation params, latent allocation and effective MODEL; `core/auto_detect.py` legacy profile map/strategies, snap, fit, resize, pipeline; `core/calculation_api.py` route payload; `js/calculations/model_profiles.js` registry, `calculation_settings.js`, `resolution_master_calculation_methods.js`, stale request sentinel; `js/canvas/format_model.js`, `reference_dimensions.js`, `resolution_master_canvas_methods.js`; `js/interaction/format_editor_methods.js`, `reference_controls.js`, `resolution_master_interaction_methods.js`; `js/node/default_node_properties.js`, `graph_inputs.js`, `latent_feedback.js`, lifecycle, workspace view/widget; `js/auto_detect/`, `js/scaling/scaling_math.js`, `js/presets/`, `js/drawing/`, tooltips/styles/glyphs, README, Python/JS/browser tests and workflow. Actual main may change before implementation.

## 11. Decision ledger, migration and unresolved feasibility

| Topic | Status / proposed resolution |
| --- | --- |
| Base Alignment and Model Profiles deletion | Explicit owner decision, including complete active code removal |
| Latent grid only and steps | Explicit owner decision; mandatory normalization proposed interpretation of default-on Snap (no toggle) |
| Four related locks | Explicit owner decision; six modes and symmetric unlock table proposed |
| Presets | Explicit retain/redesign, common names; specific 16-item catalogue and grouping proposed |
| Apply Model Rules, Prioritize Alignment | Owner tentative removal, recommended complete retirement; native compatibility retained; heuristic behavior intentionally lost |
| Prioritize Ratio | Universal lock replacement proposed; distinct automation-only legacy scope acknowledged |
| Smart Fit | Proposed retirement, not explicit owner decision |
| Fit to preset | Proposed retain, all visible presets, no category selector |
| Rounding | Proposed nearest feasible; ties lower, stable deterministic selection |
| Ratio/MP | Proposed exact hard ratio; MP target tolerance and no drift; freeze actual pair in all |
| Exact preset & explicit edits | Proposed nominal intent vs actual compatible output, deliberate change from old requested-vs-latent discrepancy; external fixed inputs not silently corrected |
| Pre-run effective format | UNVERIFIED; native proof M01; provisional 8 with runtime authority fallback, no extra infrastructure by default |
| Old lock migration | Existing MP and numeric ratio flags map to mp/ratio/all. If only legacy Prioritize Ratio is active, proposed map to ratio with documented broader semantics; if MP already locked, proposed preserve explicit MP over automation-only flag unless evidence warrants another mapping; never silently create all from automation-only flag. Verify real old fixtures and disclose changed behavior. |
| Old model/snap settings | Discard active effects; preserve W/H intent, custom data and unrelated settings. One-time compatibility ingress only if proven necessary; no legacy calculation path. |
| Scope | Proposed one implementation PR, five internal milestones; planning PR separate. No implicit merge/release. |

Open blockers are not claimed solved: true effective pre-execution MODEL access, dynamic native UI steps/unchanged events, transport of lock and intent to Python with preserved old widget schema/API and linked dimensions, exact ratio feasibility for arbitrary inputs and MP tolerance semantics. M01 must verify with pinned primary code and small practical proofs; material contract change outside approved goal or irreducible blocker requires owner-visible decision. Ordinary in-scope design corrections delegated by permanent rules. No product tests run in planning PR; no claim that target is implemented.

## 12. Expected outcome and measurable final reconciliation (URC-G02)

| Metric | IST → DANN |
| --- | --- |
| Resolution tab separate dropdowns/checkbox | 4 → 1 grouped preset picker (locks moved to viewport) |
| Automation independent actions | 4 → 2 (Fit, Resize) |
| Independent user-configured raster controls | 2 → 0 (Base Alignment, Snap Step) |
| Lock state domain | Six canonical modes, 24 verified transitions |
| Native grid authority | One effective latent divisor for node-controlled sizing |
| Model heuristic strategy | Zero active model-profile policy code |
| Output contract | Node-controlled W/H, latent geometry and derived factor consistent; explicit conflicts handled |
| Preservation | All non-retired contracts from §2 covered; custom data intact |

These are acceptance targets, not measured current achievements. Final PR reconciles each section 1–12, every task and gate, exact candidate proof, unresolved limitations, actual integrated main. Delete active plan after successful completion, not before evidence is secured. No tags/release/publish.
