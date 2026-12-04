# Resolution Master UX refactor

## Mission
Make resolution editing, presets, scaling and automation understandable at a glance while preserving all current behavior and saved workflows. Prefer the existing Canvas/Vue compatibility architecture and no new dependencies. Do not change Python inputs/outputs, property names, widget serialization, calculation semantics, control IDs, detector or preset persistence.

## Milestones
- M1 – inventory and baseline: inspect drawing, hit testing, sizing, defaults, tooltips, Vue adapter, tests, and documented features. Identify overlapping controls and ambiguous action/automation semantics.
- M2 – task-oriented canvas: shared section specification and height calculation; presets before adjustments; useful collapsed summaries; clear action labels and larger hit targets. Preserve explicit saved collapse states. Review rendering and hit boxes at minimum width and larger sizes.
- M3 – configuration and feedback: distinguish immediate actions from output factor selection and automatic processing; readable status and tooltips; preserve all advanced controls. Review disabled states, latent/batch editing, manual sliders, and both canvas modes.
- M4 – regression and verification: add focused layout tests, run existing Python/JS suite, inspect full diff, test real ComfyUI classic and Vue nodes with save/reload, connected inputs/outputs, resize, compact mode, keyboard interaction, preset manager and themes. Record actual evidence and open risks. Draft PR until gates pass.

## Acceptance criteria
All existing controls remain reachable and retain their underlying semantics. No overlapping or negative hit areas at 330 px minimum width. Rendered section heights and sizing use a common specification. Old workflows retain their properties and behavior. No implicit state changes when drawing. Distinguish an instant operation from persistent behavior. Never claim browser or independent-agent validation without evidence.

## M1 review (separate static review pass, not an independent reviewer)
Inventory: drawing and interaction modules, lifecycle sizing and Vue adapter, default properties, tooltips, preset dialogs, README, test inventory. Confirmed risks: duplicated section heights; icon-only scale actions; checkbox hit targets exclude labels; compact mode intentionally hides extra controls; output slots and Vue bridge rely on existing control IDs. Keep compact and slot geometry unchanged. Existing preset editor is a separate complex surface and requires its own live review. Baseline tests not executed yet. 

## M2/M3 review (static self-review, independent agent not available)
- Renderer and lifecycle now consume the same ordered section descriptors; old section keys remain unchanged. Output widget and compact geometry are untouched.
- At 330 px, the scaling row has 61 px for its slider, with separate target/value/preview/factor controls. The automation row has 113 px for immediate action, 119 px for options, 42 px for automatic behavior, separated by 8 px gaps. Four rows fit in the 192 px content region. Labels no longer depend on icon interpretation.
- Review finding: factor label was initially ambiguous ("Use"); changed to "Factor". Long detected status and preview strings are bounded. Scaling priority labels now participate in checkbox hit testing.
- Trade-off: fully expanded node is 102 px taller; collapsed sections show summaries. Saved defaults deliberately unchanged. No calculation, backend, detector, preset data or serialized property changes. Existing preset-manager dialog, manual-slider mode and compact surface remain unrefactored; live accessibility/theme/keyboard checks are outstanding.

## M4 verification
- Regression CI added for JS and Python. Initial run: Python passed, JavaScript 50 passed / 5 test files failed to initialize due to missing experimental module-mocking flag. CI command corrected; final run not yet confirmed.
- Local checkout unavailable (DNS/network blocked). No live ComfyUI/browser visual verification or independent external review. Draft only; do not merge until these are complete.
