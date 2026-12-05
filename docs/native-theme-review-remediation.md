# PR #5 native theme review remediation

- R01: use core semantic state colors and widget border/radius tokens; no layout rewrite.
- R02: choose foreground/selection colors for normal controls, and contrast-check the custom frame against the actual widget surface. Neutral black/white is a last-resort accessibility fallback for pathological custom palettes.
- R03: namespace extension color aliases; use semantic status/operation names, currentColor icon masks, flat inherited tooltips, and a scoped JSONEditor adapter (modalAnchor); do not change vendored editor JavaScript.
- R04: derive base typography from core widget sizing / text-xs and retain existing semantic emphasis and frame size.
- R05: tests for low-contrast custom colors, native switch semantics, actual frame pixels, stable hitboxes, transparent outer canvas, shared observer disposal/resume. Run existing JavaScript, Python, Chromium and real host gates.

Acceptance: same controls/geometry, working Classic and Vue, no host global style modifications. Dark/light/custom colors must remain legible. Native host screenshots and CI results must be verified before merge.
