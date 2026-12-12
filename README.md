<h1 align="center">ResolutionMaster – Precise resolution and aspect ratio control for ComfyUI</h1>


<p align="center">Set a base size, follow a reference image or create an empty latent. Send dimensions or a scale factor to other ComfyUI nodes for resizing.</p>

<p align="center">

  <a href="https://registry.comfy.org/publishers/azornes/nodes/Comfyui-Resolution-Master"><img alt="ComfyUI" src="https://img.shields.io/badge/ComfyUI-1a1a1a?style=for-the-badge&logo=data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABwAAAAcCAMAAABF0y+mAAAASFBMVEVHcEwYLtsYLtkXLtkXLdkYLtkWLdcFIdoAD95uerfI1XLR3mq3xIP8/yj0/zvw/0FSYMP5/zKMmKQtPNOuuozj8FOhrZW7x4FMWFFbAAAABnRSTlMAUrPX87KxijklAAAA00lEQVR4AX3SBw6DMAxA0UzbrIzO+9+02GkEpoWP9hPZZs06Hw75aI3k4W/+wkQtnGZNhF1I34BzalQcxkmasY0b9raklNcvLYU1GNiiOeVWauOa/XS526gRyzpV/7HeUOG9Jp6vcsvUrCPeKg/3KBKBQhoTD1dQggPWzPVfFOIgo85/kR4y6oB/8SlIEh7wvmTuKd3wgLVW1sTfRBoR7oWVqy/U2NcrWDYMINE7NUuJuoV+2fhaWmnbjzcOWnRv7XbiLh/Y9dNUqk2y0QcNwTu7wgf+/BhsPUhf4QAAAABJRU5ErkJggg=="><img alt="Downloads" src="https://img.shields.io/badge/dynamic/json?color=%230D2A4A&label=&query=downloads&url=https://gist.githubusercontent.com/Azornes/685c440e952c0eadfefc2ca10fc347dd/raw/top_resolutionmaster.json&style=for-the-badge"></a>
  <a href='https://github.com/Azornes/Comfyui-Resolution-Master' style="display:inline-flex; align-items:center; gap:6px;">
  <img alt='GitHub Clones' src='https://img.shields.io/badge/dynamic/json?color=2F80ED&label=Clone&query=count&url=https://gist.githubusercontent.com/Azornes/dc1baa944bb2145d066bdf4e3f490cfc/raw/clone.json&logo=github&style=for-the-badge&labelColor=1a1a1a'></a>
  <a href="https://visitorbadge.io/status?path=https%3A%2F%2Fgithub.com%2FAzornes%2FComfyui-Resolution-Master">
    <img src="https://api.visitorbadge.io/api/combined?path=https%3A%2F%2Fgithub.com%2FAzornes%2FComfyui-Resolution-Master&countColor=%03ae5f&style=for-the-badge&labelStyle=none&labelColor=1a1a1a" /></a>
  <img alt="Python 3.10+" src="https://img.shields.io/badge/Python-3.10+-2564ae?labelColor=1a1a1a&logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMTAiIGhlaWdodD0iMTEwIiB2aWV3Qm94PSIwLjIxIC0wLjA3NyAxMTAgMTEwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImEiIGdyYWRpZW50VW5pdHM9InVzZXJTcGFjZU9uVXNlIiB4MT0iNjMuODE1OSIgeTE9IjU2LjY4MjkiIHgyPSIxMTguNDkzNCIgeTI9IjEuODIyNSIgZ3JhZGllbnRUcmFuc2Zvcm09Im1hdHJpeCgxIDAgMCAtMSAtNTMuMjk3NCA2Ni40MzIxKSI%2BPHN0b3Agb2Zmc2V0PSIwIiBzdG9wLWNvbG9yPSIjMzg3RUI4Ii8%2BPHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjMzY2OTk0Ii8%2BPC9saW5lYXJHcmFkaWVudD48bGluZWFyR3JhZGllbnQgaWQ9ImIiIGdyYWRpZW50VW5pdHM9InVzZXJTcGFjZU9uVXNlIiB4MT0iOTcuMDQ0NCIgeTE9IjIxLjYzMjEiIHgyPSIxNTUuNjY2NSIgeTI9Ii0zNC41MzA4IiBncmFkaWVudFRyYW5zZm9ybT0ibWF0cml4KDEgMCAwIC0xIC01My4yOTc0IDY2LjQzMjEpIj48c3RvcCBvZmZzZXQ9IjAiIHN0b3AtY29sb3I9IiNGRkUwNTIiLz48c3RvcCBvZmZzZXQ9IjEiIHN0b3AtY29sb3I9IiNGRkMzMzEiLz48L2xpbmVhckdyYWRpZW50PjwvZGVmcz48cGF0aCBmaWxsPSJ1cmwoI2EpIiBkPSJNNTUuMDIzLTAuMDc3Yy0yNS45NzEsMC0yNi4yNSwxMC4wODEtMjYuMjUsMTIuMTU2djEyLjU5NGgyNi43NXYzLjc4MUgxOC4xNDhjLTcuOTQ5LDAtMTcuOTM4LDQuODMzLTE3LjkzOCwyNi4yNSwwLDE5LjY3Myw3Ljc5MiwyNy4yODEsMTUuNjU2LDI3LjI4MWg5LjM0NFY2OC44NmMwLTUuNDkxLDIuNzIxLTE1LjY1NiwxNS40MDYtMTUuNjU2aDI2LjUzMWMzLjkwMiwwLDE0LjkwNi0xLjY5NiwxNC45MDYtMTQuNDA2VjE0LjU3OWMuMDAxLTMuMTUzLS41MzgtMTQuNjU2LTI3LjAzLTE0LjY1NnpNNDAuMjczLDguMzkyYzIuNjYyLDAsNC44MTMsMi4xNSw0LjgxMyw0LjgxMywwLDIuNjYxLTIuMTUxLDQuODEzLTQuODEzLDQuODEzcy00LjgxMy0yLjE1MS00LjgxMy00LjgxM2MwLTIuNjYzLDIuMTUxLTQuODEzLDQuODEzLTQuODEzeiIvPjxwYXRoIGZpbGw9InVybCgjYikiIGQ9Ik01NS4zOTcsMTA5LjkyM2MyNS45NTksMCwyNi4yODItMTAuMjcxLDI2LjI4Mi0xMi4xNTZWODUuMTczSDU0Ljg5N3YtMy43ODFoMzcuMzc1YzguMDA5LDAsMTcuOTM4LTQuOTU0LDE3LjkzOC0yNi4yNSwwLTIzLjMyMi0xMC41MzgtMjcuMjgxLTE1LjY1Ni0yNy4yODFIODUuMjF2MTMuMTI1YzAsNS40OTEtMi42MzEsMTUuNjU2LTE1LjQwNiwxNS42NTZINDMuMjcyYy0zLjg5MiwwLTE0LjkwNiwxLjg5Ni0xNC45MDYsMTQuNDA2djI0LjIxOWMwLDUuMjMsMy4xOTYsMTQuNjU2LDI3LjAzMSwxNC42NTZ6TTcwLjE0OCwxMDEuNDU0Yy0yLjY2MiwwLTQuODEzLTIuMTUxLTQuODEzLTQuODEzczIuMTUtNC44MTMsNC44MTMtNC44MTNjMi42NjEsMCw0LjgxMywyLjE1MSw0LjgxMyw0LjgxM3MtMi4xNTIsNC44MTMtNC44MTMsNC44MTN6Ii8%2BPC9zdmc%2B&style=for-the-badge">
  <img alt="JavaScript" src="https://img.shields.io/badge/JavaScript-1a1a1a?style=for-the-badge&logo=javascript&logoColor=F7DF1E&labelColor=1a1a1a">
  <a href="https://github.com/sponsors/Azornes" style="display: inline-flex; align-items: center; white-space: nowrap;">
    <img src="https://img.shields.io/badge/Sponsor-EA4AAA?style=for-the-badge&logo=githubsponsors&logoColor=magenta&labelColor=1a1a1a" alt="Sponsor"><img src="https://img.shields.io/badge/--1a1a1a?style=for-the-badge&logo=github&logoColor=white" alt="GitHub"></a>
<a href="https://ko-fi.com/azornes" style="display: inline-flex; align-items: center; white-space: nowrap;">
  <img src="https://img.shields.io/badge/Ko--fi-F16061?style=for-the-badge&logo=ko-fi&logoColor=white" alt="Ko-Fi"></a>
</p>

[Install this fork](#installation) · [Set a size](#set-a-size) · [Scale](#scaling-and-output-factor) · [Follow an image](#follow-an-image) · [Check a run](#check-a-run) · [Compatibility](#known-issues--compatibility)

## Installation

The registry and badges above belong to [Azornes’ upstream project](https://github.com/Azornes/Comfyui-Resolution-Master). Searching for `Comfyui-Resolution-Master` in ComfyUI-Manager installs that version. **To use this fork**, keep only one copy of the node enabled and run these commands from your [ComfyUI](https://github.com/comfyanonymous/ComfyUI) directory.

```bash
cd custom_nodes
git clone https://github.com/Justify87/Comfyui-Resolution-Master.git
```

Restart ComfyUI, refresh the browser and search for **Resolution Master** in the node picker.

## Set a size

**Try a 2 MP portrait.** On a new node, choose **9:16**, click **Base MP target**, enter `2` and press **Enter**. On the default 8 px grid, Width and Height show **1064 × 1888**. The frame shows the requested shape and the MP value inside it reports the area of those pixels. **Swap** turns the portrait into a landscape.

| To do this | In Compact |
| --- | --- |
| Start from a saved size | Open **Size preset** and search by name, group or dimensions such as `1920x1080`. |
| Set exact dimensions | Click **Width** or **Height**. Enter whole pixels from the current grid size through 32768. With no lock, the other axis stays put. |
| Change shape | Choose one of 25 ratios, click the ratio or **Custom**, or drag a handle. Hold **Shift** to snap. A free shape change keeps the long edge when possible. |
| Set a pixel budget | Enter 0.1–30 MP. The first half of the slider covers 0.1–4 MP. Sizes outside that range, including 8K, keep their dimensions even when the slider reaches its limit. |
| Generate several samples | Set **Batch** to a whole number from 1 to 4096. Check available memory before increasing it. |

**Edit safely.** Use **Tab** to focus controls and arrow keys to adjust sliders or handles. Decimal quantities accept a point or comma, such as `1.25` or `1,25`. An **≈** marks a rounded summary. Open the field for the precise request. **Enter** and **Apply** confirm, **Escape** cancels. Correct invalid values in place. Use ComfyUI’s undo to reverse a committed edit.

**Expand** opens **Size**, **Scale** and **On image change**. **Compact** returns to the small view. The workflow saves the view preference. If an older workflow opens with two sliders, choose **Back to editor**. The menu (⋮) also offers **Manual Sliders**.

### Keep one property fixed

Click the lock beside a value. Click it again to release it, or select a different lock to replace it. Changing a lock leaves the current dimensions alone. Releasing it restores the original request when it still projects to those dimensions and no new size edit has replaced it.

| Choice | What the next edit does |
| --- | --- |
| Keep width / Keep height | Holds that axis exactly. Changing MP adjusts the other axis and can change the shape. Release the lock to swap unequal dimensions. |
| Keep ratio | Adjusts the other axis when you edit one dimension. Changing MP preserves the shape, as it does with no lock. |
| Keep MP | Adjusts dimensions to preserve the pixel budget as you change shape. |
| ⋮ → Freeze size | Holds both dimensions. Batch and the downstream factor remain editable. Choose **Unfreeze** to release both, or select one lock to keep only that property. |

**Clear constraint** releases the editor lock. Linked parameters remain under the control of their upstream nodes. Linking a parameter switches the workspace to native widgets. An incompatible preset leaves the previous selection intact.

## Scaling and output factor

Click the **Scale** readout to go straight to the calculation. **Estimated size** shows what a consumer could produce by multiplying the base by `rescale_factor`. Resolution Master supplies numbers and an empty latent. An image needs a separate resize node.

- **Halve an image downstream.** For a 1024 × 1024 image, choose the **Square** size preset. Set **Factor** to `/2`. Connect the original image to a scale-by-factor node and `rescale_factor` to its multiplier input. The consumer gets 0.5× and can produce 512 × 512. The base stays 1024 × 1024.
- **Double the base instead.** With no lock, set **Factor** to `2`, check the proposed base, then choose **Apply to base** once. The base becomes 2048 × 2048. The factor stays 2×, so applying it again downstream could give 4096 × 4096. To resize to the new base directly, use the `width` and `height` outputs on a resize-by-dimensions node. With **Keep width** active on the original square, the same base change gives 1024 × 2048.

Each method keeps its own setting. **Factor** uses a fixed multiplier. **Scale to MP** and **16:9 equivalent** recalculate the multiplier when the base changes. For example, 1080p equivalent uses the pixel count of 1920 × 1080, giving a square an estimate of 1440 × 1440. Use **Calculate from factor** to find an equivalent height.

The estimate uses the preview size. Grid alignment, locks and the actual model can affect the base, and consumers can round differently. A zero multiplier has no positive size to apply. Each deliberate **Apply to base** starts from the displayed base. Compare Current with After applying to check the base, remaining factor and downstream estimate. If the current pixels stay the same, the action is available only for a different projection on the other supported grid.

## Follow an image

1. Connect the `IMAGE` output of **Load Image** to `input_image`. To resize the actual image, also connect that same image to a resize node and feed it the `width` and `height` outputs.
2. To use the source dimensions, leave both steps off. To aim for **1 MP per image**, clear any lock, set **Scale → Scale to MP** to `1`, then enable only **Apply scale** under **On image change**.
3. Enable **Follow image**. The current eligible selection is processed once. Change the image to process the next selection. Turning following off pauses the saved steps and retains the current size.

| Action | Starting point and effect |
| --- | --- |
| Fit to preset under Size | Fits the current base once to the closest feasible visible preset, including swapped orientations. |
| On image change | Starts from the new image. Optional **Fit to preset** runs first, then **Apply scale** uses the shared Scale settings. Rule edits affect future detections. |
| Run steps now | Repeats the configured steps from the live source. Running twice with unchanged settings avoids compounding the previous result. |
| Use image size | Applies the live source dimensions once through the grid and locks, skipping both optional steps. Future rules stay configured. |

**Why the starting point matters.** A 1003 × 665 image previews as 1000 × 664 on an 8 px grid. Applying 2× to that base gives 2000 × 1328. Applying 2× directly to the incoming image gives 2008 × 1328 after alignment.

If a lock blocks the image, the steps stop and the previous request survives. Release the constraint and try again. A skipped optional Fit can still leave a valid source for scaling. Queueing a matching image preserves manual edits after detection.

**When the source updates.** LoadImage and LoadImageOutput use the selected file. LocalImageGallery uses its saved selection and configured folder. The server reads supported still-image dimensions including EXIF orientation. EmptyImage can provide literal dimensions and LayerForge its output bounds. For dynamic or unavailable geometry, run the workflow to use the actual image tensor. A run leaves the editor unchanged. If a file was replaced under the same name, toggle following off and on to refresh supported metadata. Unchanged dimensions preserve manual edits.

## Check a run

**Generate from an empty latent.** Connect the same `MODEL` to `model` and your sampler. Choose **Auto** in the latent selector and connect `latent` to the sampler’s latent input. Use `batch_size` wherever another node needs the sample count.

- **Preview** shows the editor’s projection. Auto uses an 8 px preview grid until the effective grid is known. Without a MODEL, Auto falls back to 4 × 8 and cannot confirm downstream compatibility.
- **Run size** reports represented pixels from a matching Auto execution. Open status details for model, grid and batch information. If a downstream node fails after latent creation, that latent result can still be valid. A changed prompt or upstream dependency, replaced workflow or disconnected execution stream can invalidate it. Run feedback is temporary.
- **Manual latent formats** use fixed geometry. A connected model is checked at execution. The editor has no measured run size for these modes, including when source dimensions become available only at execution.

The grid applies to the original request. For example, **Full HD** retains 1920 × 1080 even though a 16 px grid gives 1920 × 1072. Ties round down. A 1003 × 665 request can preview at 1000 × 664 and run at 1008 × 672. The final `width`, `height`, `latent` geometry and derived `rescale_factor` use the same resolved base. An incompatible fixed or linked dimension can prevent allocation.

<details>
<summary>Latent compatibility and limits</summary>

- The manual default `latent_4x8` creates `[batch_size, 4, height/8, width/8]` for SD/SDXL-style workflows. `latent_128x16` creates `[batch_size, 128, height/16, width/16]` for Flux.2-style workflows.
- `latent_auto` resolves the native effective format, including active format patches. Supported image contracts include SD1.x/SD2.x, SDXL (including Refiner and Playground), SD3, Flux, Flux.2, HiDream, Lumina2/Z-Image and QwenImage21. Native QwenImage/Krea 2 single-frame latents use `[B,C,1,H//D,W//D]`. Use rank-aware consumers. Native LatentComposite is incompatible with nonzero spatial offsets for rank-3 latents. Video, audio, 3D and unknown model roles or formats are rejected.
- Allocation checks tensor shape and estimated bytes against resource limits. A successful allocation cannot guarantee enough memory for inference or compatibility with arbitrary patches and consumers.
- Shape and area constraints allow up to 1.05× and 1.10× multiplicative deviation respectively. The solver rejects infeasible requests.

</details>

## Organize and recover presets

Open **Manage presets** from the size selector or ⋮ menu. Add or edit a size in a category. Double-click a name to rename it, drag rows or category headers to reorder, or drag the clone handle to duplicate a size. **Shift+click** selects a range for deletion. Hiding a built-in removes it from search and Fit while keeping it available for restoration.

**Export** saves custom presets and hidden built-ins. **Import** merges a valid JSON file. For a full replacement, open **Edit JSON**, edit or drop a file, inspect it and choose **Apply Changes**. If the stored document is damaged, export its original contents before repair. Normal edits and merging are blocked until you repair the JSON or confirm replacement with a valid import.

<details>
<summary>Node properties and older workflows</summary>

- `resolution_intent` stores the sizing request and lock. Native width and height carry the preview. Older literal prompts without this field remain supported.
- `canvas_dots` controls the background grid. `section_extraControls_collapsed` saves Compact mode. Older Canvas Only workflows open in Compact. Legacy section flags remain readable and no longer drive the view.
- Set `scaling_slider_min`, `scaling_slider_max` and `scaling_slider_step` to change the Factor slider (defaults 0.1, 4, 0.1). The corresponding `megapixels_slider_min`, `megapixels_slider_max` and `megapixels_slider_step` configure Scale to MP (defaults 0.1, 30, 0.1).
- Existing all-lock workflows open frozen. For older explicit MP and numeric ratio flags, MP takes precedence if both were set. Automation-only Prioritize Ratio creates no global constraint.
- Legacy model profiles, alignment, Smart Fit, manual Snap and scaling priorities no longer govern sizing. Custom preset data and model-named groups remain available for organization. Only the effective latent divisor determines alignment.

</details>

---

## Known Issues / Compatibility

The DOM workspace supports Classic and Vue Nodes on the [pinned ComfyUI host](ci/image/README.md). For versions before 2.0.0, update the node or disable Vue Nodes in ComfyUI settings.

If the workspace is blank with **comfyui-mixlab-nodes**, test with that extension disabled and report exact versions and browser errors. The [original mixlab issue](https://github.com/Smirnov75/ComfyUI-mxToolkit/issues/28#issuecomment-2603091317) involved the old canvas renderer. The regression suite does not include mixlab.

---

## Development and CI

- **Authority and delegation.** The current owner-approved product goal, these permanent rules and the single active plan govern the work. At entry, reconcile them with current main, open PRs, branch changes and actual evidence. New explicit owner instructions supersede conflicting historical process requirements within their scope. An authorized goal delegates planning, architecture decisions, implementation, plan changes, synchronization, testing, independent reviews, corrections, rechecks and technical Ready preparation. Do not request approval for ordinary steps or repeat authorizations. Ask only for a material product-goal change, relinquishing a relevant preservation contract, or a demonstrated blocker that cannot be resolved within the delegated scope. Main integration always requires explicit owner approval for the specific PR/candidate. No implicit release, publishing or repository administration.
- **Architecture.** Choose the smallest sufficient supported solution for the full goal. Prefer the host's public/native responsibilities over duplicated behavior; one authority per contract, no redundant state, speculative abstraction, polling, private host interception or infrastructure without a demonstrated need. Validate decisive uncertain assumptions against pinned primary sources and the smallest discriminating practical proof before committing to them. Reuse valid evidence within its coverage; distinguish feasibility, implementation and actual product acceptance. Simplification does not waive functionality, compatibility, security, resource limits or data integrity.
- **Work and review.** Work in coherent PRs, draft during development. Keep unrelated work separate; verify the base and expected branch head before writing, preserve others' changes and do not rewrite shared history. Update the active plan as understanding changes within scope, not through separate approval cycles. Test affected behavior and relevant failure paths. Review the complete candidate independently from the implementation rationale, using a separate reviewer/context where available; otherwise disclose a fresh procedural review. A review diagnoses rather than edits its target; correct causal findings afterward and independently recheck affected contracts and regressions without another owner turn. No confirmed material finding may remain at technical acceptance.
- **Technical difficulties.** Reproduce and isolate failures, distinguish an invalid test from a product defect, and revisit the underlying architecture when problems recur or corrective layers accumulate. Stop speculative edits when there is no new discriminating evidence; seek a simpler coherent solution, use supported mechanisms and continue autonomously where feasible. Do not extend timeouts, weaken assertions, change host pins or invent fallbacks to hide failure. A real blocker requires a concrete failed contract, evidence, considered alternatives and the smallest necessary decision or external action. No fixed retry quotas or mandatory per-attempt protocols.
- **CI and integration.** Draft PR regression jobs are skipped and the lightweight merge-gate deliberately fails. Once implementation, appropriate verification and review are complete, mark the PR Ready autonomously to run the formal checks. Ready/reopen/commit checks classify the entire merge-candidate diff: only known non-executable documentation/metadata changes use scope and gate alone. All other changes, including mixed or unknown paths, run the complete single-container Linux regression suite (Python, JavaScript, Chromium DPR1 and real Classic/Vue ComfyUI integration). The image is pinned by digest; see [image lifecycle](ci/image/README.md) for reviewed updates. Follow the actual workflow selection. A Ready label is not acceptance: verify the current candidate, required job results, relevant logs and necessary artifacts. Fix failures and renew affected review/evidence within scope. When main advances, synchronize safely and revalidate the changed candidate; retarget in draft. Title/body edits do not trigger CI. Immediately before explicitly authorized merge, verify current base/HEAD, tested merge candidate/tree and successful current merge-gate with required selected jobs successful; never substitute stale, skipped-required, cancelled or pending results. Verify integrated main afterward. Main branch protection should require PR, current branch and GitHub Actions merge-gate with no bypass; enforce these checks even if protection is unavailable. Do not change administration without authorization.
- **Evidence and handoff.** Keep one active plan with goal, necessary architecture decisions, preservation contracts, milestones and acceptance criteria. Record only material decisions, relevant revision/run links, actual coverage, open findings and limits in the PR; Git history and CI artifacts suffice. No parallel plans, permanent progress ledgers, routine phase-by-phase handoffs or fictitious completion. Continue authorized work across ordinary boundaries; present a compact result and only the next necessary owner action at actual technical acceptance or a real blocker. Remove the completed plan and obsolete development artifacts without archiving, while preserving required tests and current product documentation. A final merge remains expressly owner-controlled.
- Ordinary pushes to main do not duplicate regression tests. Run **Resolution Master regression checks** manually when full-suite evidence is needed; its result is named `manual-regression-result` and cannot substitute for the PR gate. Release and registry publishing remain separate. The upstream registry, statistics and sponsorship badges refer to the original Azornes project; this fork does not maintain independent clone/download statistics.
- Keep one authoritative description of each current contract. Remove obsolete code, assets, tests and docs with their exclusive consumers; verify dynamic and serialized consumers before deletion. Comments should explain constraints, units, lifecycle, concurrency, security, and non-obvious host behavior rather than restating the code. Keep attribution and required compatibility paths. For bundled software, check copied and embedded sources as well as package dependencies.
- The first-party interface uses native DOM/CSS and monochrome semantic glyphs, with deliberate vector exceptions in [semantic_glyphs.js](js/utils/semantic_glyphs.js). Preserve host rendering, focus, accessibility, theme and zoom; vendor JSONEditor rendering is a separate boundary. Test current product outcomes proportionately at the lowest sufficient level, exercising actual host boundaries where necessary.

---

## 📜 License

The first-party project is licensed under the [MIT License](LICENSE). The bundled [JSONEditor 10.4.2](https://github.com/josdejong/jsoneditor/tree/c7b52f59e5c1d710e6f36c6af48cfd4ad2e62507) by Jos de Jong is distributed under Apache-2.0; see its [LICENSE](js/lib/JSONEditor-LICENSE.txt) and [NOTICE](js/lib/JSONEditor-NOTICE.txt), together with the [third-party notices](js/lib/JSONEditor-THIRD-PARTY-NOTICES.txt) for its runtime dependencies and incorporated source code. The bundled JavaScript has a local tree-lifecycle correction; its exact upstream bundle and reproducible transformation are recorded in the [NOTICE](js/lib/JSONEditor-NOTICE.txt).

---

## 💖 Support / Sponsorship
• ⭐ Give a star — it means a lot to me!  
• 🐛 Report a bug or suggest a feature  
• 💖 If you’d like to support my work:  
👉 [GitHub Sponsors](https://github.com/sponsors/Azornes)
