# Host-first compatibility refactor

## Contract (2026-12-05)
Target current stable ComfyUI v0.47.0 (2026-12-02) and separately released frontend v1.62.0 (2026-12-04); verify the frontend bundled with each tested backend rather than assuming both latest releases are paired. The original owner-approved reference remains binding for the workspace, but native connections, selection, title, resizing, workflow persistence and keyboard shortcuts win when a conflict is unavoidable. Keep V3 node ID, typed input/output names/order, workflow settings and supported functionality. No new UI framework, dependency or global host patch.

Official references:
- https://github.com/Comfy-Org/ComfyUI/releases/tag/v0.47.0
- https://github.com/Comfy-Org/ComfyUI_frontend/releases/tag/v1.62.0
- https://docs.comfy.org/custom-nodes/v3_migration
- https://docs.comfy.org/custom-nodes/js/javascript_hooks
- https://docs.comfy.org/custom-nodes/js/widgets-migration
- https://docs.comfy.org/custom-nodes/js/link-registration-migration
- https://docs.comfy.org/custom-nodes/js/connection-callbacks-migration
- https://docs.comfy.org/custom-nodes/js/serialization-callbacks-migration
- https://docs.comfy.org/custom-nodes/js/node-geometry-migration
- https://docs.comfy.org/custom-nodes/js/canvas-pointer-api

## Work packages and acceptance
1. R13/R16/R26: public node graph methods, preserve slot identity and links; no direct topology-array replacement. Legacy duplicate-slot migration only with native operations and real roundtrip tests. Remove DOM socket repositioning and global pointer/prototype hijacking in favor of a host-owned native shell and custom widget; tolerate native geometry rather than breaking cable behavior. Use documented pointer callbacks, keep graph selection/zoom shortcuts. Preserve host lifecycle callbacks.
2. R11/R12/R18: central revision-aware state transitions, abort/ignore stale responses, use native widget value/setValue APIs and node.properties only for custom persistence. Guard linked widget inputs; no UI override of graph-driven input. Test source switch, cancellation, simultaneous actions and disposal.
3. R14/R15/R24/R25: validate finite positive dimensions and safe allocation. Do not silently change existing integer outputs to latent-aligned values; distinguish requested image size from tensor-implied size or expose a warning; verify actual ComfyUI model latent contract before any breaking change. Centralize supported latent metadata.
4. R17/R19/R20/R21/R22/R23: extract only coherent responsibilities, semantic control actions and typed status, keep renderer and reference layout. Prefer native keyboard/DOM widget support; do not simulate mouse actions. Do not cache prematurely without measurements.
5. R27/R28/R29/R30: current docs, actual native graph tests for both renderers, saved workflow and API prompt import, subgraphs, cable hit tests, linked widgets, deletion during drag/await, native zoom/selection. Test stable backend with bundled frontend and latest supported frontend independently. Compare actual screenshots to original PNG; retain fingerprint as coarse check only. No claim of parity until full reference and screenshots available.

## Initial change
Public input topology lookup with legacy fallback only where public methods do not exist; node graph instead of root graph; semantic output names retained/recovered; destructive duplicate input filtering removed; stale detection results guarded after awaits. Regression tests added. Native adapter replacement, global pointer cleanup, centralized state, memory and dimension contract, full host acceptance and screenshot comparison remain open. Draft stays draft. No merge.

## Second change
Central calculation request cancellation and snapshot guard; obsolete results are distinct from transport errors, preventing stale fallback. Cancel on dimension edits and node removal. Correct missing scale_value in the custom target-resolution request. Remove duplicate setup-time output name clearing, prefer connected legacy duplicate IMAGE without topology mutation. Added out-of-order, changed-state and cancellation regression tests. Pending CI; not a completed host adapter or state architecture.

## Third change
Removed the global window capture listeners and LGraphCanvas.prototype.processMouseDown override (including modifier rewriting). Native graph shortcuts now take precedence. Existing Canvas grid snap setting is exposed in the node menu as a reliable precision alternative; aspect lock remains available. Use documented nodeCreated extension hook instead of overriding the type's onNodeCreated. Guard teardown and pending redraw/detection work. ComfyUI v0.47.0 pins frontend 1.59.15; 1.62.0 is a separately released frontend, not the default bundle. Native renderer adapter replacement and full reference parity remain open.

## Fourth change: native latent contract
Source verified at ComfyUI v0.47.0: nodes.py EmptyLatentImage floors tensor dimensions, uses intermediate_dtype and emits downscale_ratio_spacial; comfy_extras/nodes_flux.py EmptyFlux2LatentImage floors dimensions using 128 channels and default dtype. comfy/sample.py fix_empty_latent_channels can adapt empty tensors with spatial downscale metadata. Preserve existing Width/Height integer values rather than rounding them silently (R14 corrected). Add explicit spatial metadata for both formats, centralized latent definitions, native dtype selection and best-effort free-memory preflight on the intermediate device. Explicit connected MODEL format validation is retained rather than assuming every downstream sampler auto-adapts. UI reports latent flooring and invalid dimensions without changing the requested size. Test shape, metadata, dtype and memory guard. Sources: https://github.com/Comfy-Org/ComfyUI/blob/v0.47.0/nodes.py ; https://github.com/Comfy-Org/ComfyUI/blob/v0.47.0/comfy_extras/nodes_flux.py ; https://github.com/Comfy-Org/ComfyUI/blob/v0.47.0/comfy/sample.py ; https://github.com/Comfy-Org/ComfyUI/blob/v0.47.0/comfy/model_management.py .

## Fifth change: semantic controls and status
Unified reference control dispatch for keyboard and mouse; disabled rules remain shared. Keyboard activation no longer fabricates graph pointer coordinates. Typed live detection status is independent of translated labels. Regression tests exercise direct dispatch and status with unrelated display text. Rendering geometry is unchanged.

## Sixth change: host-owned shell
Replaced the old split Classic/Vue canvas adapter with one native addDOMWidget surface. No host DOM selectors, header suppression, graph slot positioning, synthetic event forwarding, or temporary node.size writes. The renderer uses only its own measured viewport, with local DOM pointer capture and the shared semantic keyboard layer. Native shell/ports may differ from the mockup; the three-card workspace, colors, math and geometry are preserved. When graph-linked schema parameters exist, native widget controls take over to avoid displaying guessed values. Legacy alternate modes are retained; unsupported DOM widget API falls back to native controls. Old implementation-specific tests will be replaced by native widget/real graph acceptance tests. Pending verification.

## Seventh change: native acceptance tests
Replace tests of deleted private Vue layout behavior with checks for native fallback, property restoration, owned-widget visibility, explicit sizing and idempotent cleanup. Real ComfyUI test creates IMAGE, MODEL and width links, toggles both renderers, activates keyboard controls, saves/reloads the graph and removes the node. Screenshots of both the workspace and whole graph are captured. Linked-parameter fallback is exercised separately. No longer require unsafe alignment of host socket rows with decorative metric rows. Pending CI.

## Host verification and eighth change
Run 47448324239 (188b86f) passed all four jobs. Real Classic and Vue screenshots were downloaded and visually inspected against the unchanged Library original (verified SHA-256 88e017136aa3866fb46022de158c835f6b91b0762a4495d2b96d054fc416c65e). The native port strip and title deliberately differ from the mockup; the inner reference renderer retains its geometry and three cards. Connected IMAGE/MODEL/width graph and workflow roundtrip passed. This run used ComfyUI 0.47.0 at d57b9d0 with frontend package 1.61.13, not the separate 1.62.0 release. New change: atomic preset application, bounded integer dimension commits, source-linked calculation guards, legacy mode migration and immutable icon path reuse. The geometry is already shared between painting/hit testing in one renderer; do not introduce a separate duplicate geometry tree just for modularization. Show when dimensions are outside the visible canvas range. Pending CI on this change.
