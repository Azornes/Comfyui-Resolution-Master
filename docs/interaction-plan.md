# Resolution Master · Interaction and usability plan

Planning baseline [476770f](https://github.com/Justify87/Comfyui-Resolution-Master/commit/476770fb7cc9e540bb87667ebf538639659952a2) · [Host evidence](https://github.com/Justify87/Comfyui-Resolution-Master/actions/runs/48901696416)

**Outcome.** An artist can set an image size, predict what will go into the graph and recover from a mistake without reading a manual. An enthusiast can control constraints, model alignment, scale calculations, source changes and custom presets without leaving the node. Keep the existing visual editor, native host styling and compact footprint. Change interaction contracts where they obscure cause and effect.

This is the single implementation plan. Product work remains pending. The decisions below supersede conflicting historical UX requirements during implementation. Update affected help, tests and README in the same change as the behavior they describe. Follow the permanent development rules for integration.

## 1. What the user is controlling

| User question | English UI vocabulary | Meaning |
| --- | --- | --- |
| What size am I setting? | Base size, Width, Height, Aspect ratio, Target MP | The editor projects the request onto the current grid. Width, height and latent geometry resolve together at execution. |
| Where did it come from? | Follow image, Use image size | Following reacts to a source. Using the detected size once is an explicit action. Neither transforms the image. |
| What will stay fixed? | Keep width, Keep height, Keep ratio, Keep MP, Freeze size | One constraint or a frozen pair. A linked host input has independent authority. |
| What am I sending downstream? | Scale factor, Estimated size at 2× | A multiplier output and a calculation for a downstream consumer. No image is resized here. |
| What actually ran? | Preview, Run size, Model grid | Run size requires a matching execution result. Never label an estimate as measured. |
| How many samples? | Batch | Independent of size and scale. |

Use nouns for values, verbs for commands and persistent verb phrases for toggles. Reserve **Auto** for the model-dependent latent setting. Use **Size preset** for a stored width and height. Use **16:9 equivalent** for a pixel budget calculated from a video resolution. Keep existing API names, serialized keys, model options and output order.

## 2. Progressive disclosure within the existing node

### Compact · default for new nodes

1. **Toolbar** keeps Expand, the latent selector and menu. Replace the disabled Manual slot with the single Follow image toggle and its contextual source state. When following is off and no source is connected, avoid a second idle message. With an available source, name the action that applies its size.
2. **Viewport** keeps the draggable frame, width below, height beside it, swap, locks, scale and batch. Give editable values one consistent native hover, focus and pressed treatment. Width, height and batch open their numeric editors. The ratio opens the existing custom ratio editor. The central MP value describes the projected area and stays read-only. The visibly editable Target MP field sits beside its slider. Selecting the scale readout opens Expanded on Scale without changing any value.
3. **Format** keeps all 25 choices, orientation rows, 1:1, custom entry, Shift snapping and keyboard adjustment. Give the active choice a selected state beyond color. Keep the Custom control as an explicit discoverable entry to the same ratio editor.
4. **Size** exposes the existing searchable Size preset selector and Target MP on one line where they fit, with the nonlinear slider beneath. Replace redundant headings and empty status copy before increasing height. Preserve meaningful names and units. At narrow widths wrap controls before shrinking text or hit areas.
5. **Feedback** uses one stable row for the most consequential state and a details action. Show useful context such as a constraint or detected source in place of generic success. Remove idle No actions and Size configured. Keep critical information visible when another tab is active.

### Expanded · expert controls

Keep the same viewport and format choices. Expand returns to the last tab unless a contextual shortcut requests a specific tab. Compact restores the small view. Neither operation changes sizing intent, linked inputs, automation or scale settings.

| Tab | Visible tasks | Removed duplication |
| --- | --- | --- |
| Size | Same size controls, quick MP targets, preset management, grid and requested vs projected values when different | One searchable selector shared with Compact. No second size editor. |
| Scale | Choose Factor, Target MP or 16:9 equivalent. Show only the active method, factor output, downstream estimate and one-time base change. | Move the manual Resize action here from Automation. Keep one implementation. |
| On image change | Source dimensions and state, ordered optional steps, their settings and an explicit action to run configured steps on an available source | Reuse the toolbar toggle. Remove the parallel Auto checkboxes and the ambiguous Run now matrix. |

Keep standalone **Fit to preset** next to the size selector in Expanded. Preserve management from the selector and menu, search by name, group and dimensions, category operations, reorder, visibility, import/export, damaged-document recovery and JSON editing. Put destructive and advanced operations inside management. A selected preset shows its name. For a grid adjustment show nominal and effective sizes. A rejected selection leaves the prior selection intact.

**Density check.** Compare like-for-like host captures at the existing minimum and normal widths. Aim for no additional Compact height at normal width, allow one control row if needed. No new minimum width, hidden critical action, layout jump on routine updates or smaller type to win space. Preserve pointer hit areas, visible focus, native palette and zoom. At extreme ratios relocate the center group as today. Validate long preset names and status text with actual rendered bounds.

## 3. Interaction contracts and implementation order

### M1 · Trust numeric edits (UX-F01, F02, F03, F09)

Start with the dialog and commit path in js/dialogs/custom_value_dialog_manager.js, js/interaction/format_editor_methods.js, js/canvas/format_model.js and js/canvas/resolution_master_canvas_methods.js.

- Opening, cancelling, blurring or confirming an unchanged value leaves exact intent, dimensions, preset, source acknowledgment and undo history intact. Compare against the original semantic value before any quantization. Preserve nominal requests even when their displayed projection differs. Escape cancels. Enter and Apply share validation and commit once. Return focus to the invoker.
- For manual Target MP retain entered precision within 0.1–30 MP. Quantize only slider gestures, arrow increments and quick steps where intended. Keep the existing nonlinear mapping. Show a short rounded summary and the full editable request. Never round a stored value by rendering it. At 1024 × 1024 the projected area is 1.048576 MP. A deliberate request for 1 MP remains a real edit.
- Dimensions and presets may produce areas outside the slider range. Show the real area with a capped slider and an explicit range hint. Opening or closing the editor must never clamp these sizes. An explicit valid target can bring them back into range.
- Accept decimal point and comma for decimal quantity entry, including reciprocal factors such as /2. Use a single unambiguous decimal separator, reject mixed separators, grouping, invalid divisors, non-finite values and trailing text. Preserve aspect and reciprocal syntax in their own contexts. Keep workflow serialization locale-independent. Verify typed and pasted text in both locales. Avoid changing the general saved-value parser to solve a UI problem.
- Validate integer batch 1–4096 and manual dimensions from the effective grid minimum through 32768 before commit. Distinguish invalid syntax, range, grid adjustment and lock conflict. Keep invalid input editable with an associated inline explanation. Preview the grid result for a changed off-grid value. No silent clamping.

**Exit.** Repeat unchanged Apply and Enter at 512², 1024², 1024 × 768, 1280 × 720, 1920 × 1080 and 384², plus a rounded preset and an 8K size. Test 1.25 MP, 1,5×, /2, /0, 0, 4096 and 5000 in their relevant fields. Check one undo for a genuine change and none for cancellation.

### M2 · Predictable constraints and common sizing (UX-F04, F09, F10)

Implement the shared Compact and Size surfaces. Use the existing semantic actions and solver. Revise the JavaScript nextLock transition and its fixture. Preserve the existing Python interpretation of stored locks. Replace the old second-click freeze and complementary unlock rules in the menu, help, accessible names and tests.

| Starting state | Action | Result |
| --- | --- | --- |
| Free | Select width | Keep current width |
| Keep width | Select ratio | Keep current ratio, release width |
| Any single constraint | Select it again | Free |
| Free or single | Choose Freeze size in the menu | Freeze both displayed dimensions |
| Frozen | Choose Unfreeze in the visible status or menu | Free |
| Frozen | Select a contextual constraint | Keep only that property, with an explicit replacement label |
| Any | Choose Clear constraint | Free, preserving all host links |

A constraint transition never resizes. Show the active choice visibly. A frozen size is one state with an explicit exit. Avoid presenting four apparently independent active switches. Derive action labels from state, including “Keep only width” while frozen. No hidden lock history. Standard undo restores the prior state. Load existing all locks as frozen without rewriting stored prompts.

Preserve default sizing semantics. A free ratio edit preserves the long edge where feasible. An MP edit preserves shape. A single axis edit retains the other axis unless constrained. Keep MP preserves area when changing shape. Fixed axes remain exact. Indicate the effect before a conflicting action, for example “Unlock width to swap”. Never silently unlock or discard an incompatible preset. For a disabled control provide a visible or keyboard-reachable reason.

**Exit.** From Compact choose 16:9, enter 2 MP and swap. Select a named size without expanding. Keep width at 1024 and choose 3:2, then switch to Keep ratio and change width. Freeze, adjust batch, unfreeze, undo and reload. Verify no geometry change on lock clicks and no mutation of connected inputs.

### M3 · Make scaling predictable (UX-F05)

Use the existing scaling math, automation resize operation and common grid resolver. Keep independent settings for each mode, slider range configuration, custom multipliers, reciprocal entry and factor-to-equivalent conversion. Rename Set via factor to **Calculate from factor**. Respect existing zero-factor behavior.

- Editing Scale changes the factor output. Show **Base 1024 × 1024**, **Scale factor 2×** and **Estimated size 2048 × 2048** together. For a square targeting 1080p equivalent show 1440 × 1440 and explain that equivalence uses the pixel count of 1920 × 1080.
- Place **Apply to base** beside the calculation. Show the actual grid- and lock-aware candidate before committing. Distinguish that candidate from the unconstrained downstream estimate only when they differ. If impossible, show the blocking constraint and retain the prior intent. A zero factor has no positive candidate.
- Applying uses the current base once. Preserve scale settings and preview the resulting output factor **before** the click. For a direct 2× factor show “Base becomes 2048 × 2048 · factor stays 2×”. If a consumer also multiplies that new base it can reach 4096 × 4096. Show this consequence inline. For target-based modes recompute the factor from the new base. Do not silently reset the factor, reapply on render or trigger an automatic source change.
- One undo restores the entire prior request. A second intentional click uses the newly displayed base. The compact scale shortcut always reveals the active method and this action.

**Exit.** Check enlargement, reduction, zero, a non-square grid adjustment, frozen geometry and a target-based factor after applying. Inspect actual queued outputs, including a changed native grid. Width, height and latent stay aligned.

### M4 · Explain image following and native results (UX-F06, F07, F08)

Preserve the existing source adapters, execution-time tensor authority and matching native result checks in js/auto_detect, js/node/latent_feedback.js, js/drawing/reference_status.js and aztoolkit.py. Use existing host events. Avoid background polling, replay timers and parallel source caches.

| Situation | Primary feedback or action |
| --- | --- |
| Following enabled without a link | Connect an image |
| Connected loader has no selection | Select an image |
| Geometry available only at execution | Run to read image size |
| Supported source available | Image 1920 × 1080 · Use image size |
| Constraint prevents adoption | Width locked · Unlock width |
| Model grid unknown | Preview · model grid pending |
| Matching run differs from preview | Run size 1008 × 672 · 16 px grid |
| Latent succeeded but downstream failed | Latent created · workflow failed |

- Following off keeps manual sizing. Turning it on processes the current eligible selection once. Describe this immediate effect before activation. Turning it off keeps the current size. **Use image size** applies available raw dimensions through constraints without optional steps. Do not show an actionable button for unavailable data. Preserve existing refresh by toggling and explain same-name replacements in help.
- On image change runs **Fit to preset** followed by **Apply scale** when enabled. Explain Fit as choosing the closest feasible visible size including swapped orientations. Explain Apply scale with the active method and a shortcut to Scale. Show the ordered summary only for configured steps. In Compact keep active steps visible alongside Follow image so a hidden rule never silently changes the next size. Rules can be configured while following is off. They remain saved and visibly paused until following starts. For tensor-only sources the next execution is the detection event.
- Changing a rule configures future detections. **Run steps now** starts from the available source once, so repeated runs with the same source and settings cannot compound. Disable it without an available source or enabled steps. Use the same pipeline and acknowledgment as automatic detection. Show skipped optional steps and why. Preserve the supported backend-only path and manual edits after a matching detection. Never reapply a completed automatic transformation when queuing.
- Prioritize a current failure or blocked action, then a different measured size, then pending source or model information, then useful context. Keep concurrent details reachable in one place. Clear obsolete notices on recovery. Show model family, channels, grid, batch and requested vs represented geometry in details when evidenced. Distinguish no MODEL fallback, unchecked manual format, pending, stale and failed states. A green check describes only the verified result.
- Display measured geometry only when a current matching receipt provides it. Verify receipt coverage for manual latent and backend-only sources before promising a run size there. Where unavailable label the preview honestly. Never overwrite the editor with asynchronous run results.

**Exit.** Exercise a loader changed twice rapidly, disconnected and empty sources, a dynamic tensor-only source, manual override, Fit plus Scale, a skipped step and a stale model result. Check that each edit or detection commits at most one final size. Reproduce the baseline case where 1000 × 664 preview yields 1008 × 672 on the actual 16 px grid.

### M5 · Validate the whole experience and remove obsolete behavior

- Keep one DOM surface per shared control. Reuse workspace_view, reference_controls, workspace status and existing controllers. Derive action labels, disabled reasons, keyboard and pointer behavior from the same semantic state. Retire duplicated toggles, stale copy, string splitting of rendered status, obsolete wrappers, styles and assertions tied only to removed behavior. Keep the vendor editor boundary intact.
- Test pure transitions and input parsing at the lowest sufficient level. Keep cross-runtime examples where actual resolution or serialization could diverge. Extend the existing host journeys for interaction and persistence. No second harness, permanent screenshot baseline suite or parallel policy layer.
- Exercise Classic and Vue with light and dark themes, zoom, keyboard-only navigation, focus restoration, linked-widget fallback, multiple nodes, undo/redo, subgraph conversion, save/reload and existing workflows. Preserve graph shortcuts outside active controls. No action may depend on hover or color alone. Verify native screen-reader names, values, units and selected states. Check for clipped controls, overlap, offscreen dialogs and browser errors.
- Replace feature-first help with short tasks in the README and contextual help. Explain where to connect the image, the size outputs, model, latent and factor. Include an example of a downstream resize and a separate example of changing the base. Keep the fork installation distinction.
- Review matched before/after screenshots and real interactions independently. Record outcomes, defects and remaining evidence limits in the implementation PR. Run the required candidate CI, inspect actual logs and artifacts and remove this plan at technical completion. Merge requires explicit approval. Release is separate.

## 4. Usability acceptance

Use the following tasks without giving control names or opening the manual. Compare the same workflow and viewport against the baseline. Count wrong turns, corrections, unnecessary view switches and failure to predict output. Count text entry as one action. Optimize successful completion before click count.

| Task | Observable success |
| --- | --- |
| Make a portrait image of about 2 MP and switch orientation | Stay in Compact. Select portrait and target, then swap once. Target and grid result are distinguishable. |
| Find a saved size by dimensions | Open search directly from Compact. No menu or tab detour. |
| Change shape while preserving pixel count | One constraint and one ratio selection. No accidental freeze. |
| Keep the base, send half size to a downstream scaler | Reach Scale directly from its readout. Enter /2. Base remains unchanged. |
| Double the base itself | Preview new dimensions and remaining factor, apply in Scale and undo once. No trip to automation. |
| Follow each new source at roughly 1 MP | Configure Target MP in Scale, enable Apply scale on image change, follow a source. Verify the base after two different images and a queue. |
| Explain a model-adjusted size | Read the measured difference without opening details. Identify pending or stale results correctly. |
| Recover from a mistake | Invalid batch, incompatible preset and cancelled edit preserve prior state. The user can identify the remedy without hover. |

A walkthrough is evidence of behavior and discoverability risks. It cannot establish user satisfaction. Where first-time and experienced participants are available, ask them to predict the result before committing changes and observe unprompted recovery. Record any assistance separately. Do not claim user preference from CI or create a recruitment dependency.

**Completion standard.** Resolve every confirmed material defect. Cover the common tasks without hidden mandatory steps. Preserve workflow data, native execution, resource checks and accessibility. Verify the estimate, the configured base and actual run can be told apart. Remove superseded contracts instead of keeping a legacy interaction mode.
