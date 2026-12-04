# Resolution Master — binding design reference

**Owner-approved source of truth:** the second generated mockup, without the middle tab strip (generation 06493eda-e9dc-4439-b703-9a8611e890f9). Original PNG retained unchanged in ChatGPT Library: /Resolution Master – verbindliche Designreferenz.png (libfile_ac5a693383488191b5e77b26815e34a3). Original PNG SHA-256: 88e017136aa3866fb46022de158c835f6b91b0762a4495d2b96d054fc416c65e. Do not substitute the first mockup, earlier accordion designs or previous tabs. The library stores the original; this repository currently stores the specification and checksum, not the PNG bytes.

## Mission and acceptance gate
Rebuild the Manual workspace from scratch, maintaining the interactive 2D frame, real state, existing calculation/backend contracts, and native host connections. The approved visual language (graphite, lavender outline, three lower cards, dense grid, seven metrics, chips and footer) is mandatory. All visible controls must be operational. Do not add a middle navigation strip. Do not claim full parity until the actual ComfyUI classic and Vue surfaces have been compared to the reference, including native ports, host title, zoom and keyboard behavior. Keep the existing draft PR; do not merge on a partial gate.

## Milestones / tasks
- M01 Reference lock: save image, checksum, inventory, normalized layout geometry and palette. Review against original at each change.
- M02 Fresh renderer: shell/header; 2D canvas and live metrics; three simultaneously visible cards; footer. Compare bounds/proportions and actual browser screenshots against reference. Ensure scaling output mode and displayed factor agree (the generated image has a contradictory selected radio; live data wins).
- M03 Functional parity: presets + manager; editable dimensions and persistent aspect lock + stepper; snap step and apply; all three scale previews, apply and output choices; detection, one-shot actions and independent automatic rules; smart fit, model info; latent and batch; menu/help/focus. Model port must have real semantics, not decorative; use conservative supported-latent validation without silently changing existing model settings.
- M04 Integration: use native ports (no fake cables), preserve old workflows and alternative modes, redraw/resize/zoom, accessible controls where host allows. Review native ComfyUI classic + Vue.
- M05 Verification: unit, backend, real browser integration, control inventory, geometry, screenshots and direct comparison. Iterate on findings. Gate remains open if live host or independent review is unavailable.

## Reference geometry
Relative to outer node bounds in the approved image: header ~9%; upper plot/metrics ~41%; lower cards ~38%; footer ~5%, with small gutters. Left plot ~61% of upper width, metrics ~35%. Three cards ~equal widths. Dark outer surface, two subtly graduated panel surfaces, violet rim, blue controls, mint live status, rose height/latent values. Output labels adjacent to native connectors, actual data types and host routing take precedence over fictional mockup cables. No redundant view bar.

## Review log
M01: exact approved PNG saved to library. Visual inspection confirms all three panels visible and no middle navigation. The depicted model port has no current backend equivalent; aspect lock, numeric steppers, menu and explicit manual-vs-auto semantics need real behavior. Reference is a generated design, not a normative numerical fixture; example 1.62× must correspond to the resolution mode, and a live label must not be shown without actual input.

M02/M03: three browser-rendered iterations were visually compared with the reference. Corrected panel proportions, typography, detection label clipping, footer overlaps, icon geometry and scale separators. Added persistent ratio lock, numeric steppers, snap menu, functional MODEL input, simultaneous controls and keyboard overlay. The fixture at widths 560, 600, 720 passed; 92 JS and 47 Python tests passed on run 47395557547.
M04 first live host: pinned ComfyUI started, backend schema and classic renderer state verified. Screenshot review rejected both captures: startup Templates modal obscured the node; Vue keyboard test timed out. Found V3 widget-backed input slots and corrected visibility and image detection by semantic name while retaining slot indices and links. Added explicit startup-modal dismissal and native visible-input assertion to host gate. Full live parity remains unapproved pending rerun and screenshot inspection.

## Follow-up review remediation
R01–R10 are tracked as open until a new full host run and screenshot inspection. Shared metric-row geometry, explicit scale apply control, persistent ratio math, truthful status (including unverified model), typography and tooltip cleanup are implemented in the first remediation batch. The exact original PNG remains in the owner's Library; do not replace it with a synthesized copy.
