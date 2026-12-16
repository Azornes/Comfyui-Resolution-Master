# RCL — Responsive canvas layout

Goal: compact responsive visualization only; smaller native typography, height value and lock rotated -90°, remove visible width/height labels and glyphs. Preserve accessible names, focus, editing, locks, drag and keyboard, actual resolution, compact mode and other controls.

1. Replace square CSS plot with bounded responsive height; use existing measured layout authority, account for rotated metric footprint and available height. Verify extreme aspect ratios and corner metrics.
2. Adapt existing DOM geometry tests to the approved contract; preserve non-overlap, host zoom, containment and interaction assertions. Review full diff and run native regression; inspect screenshots.
3. Remove plan when development review complete; mark Ready for formal CI and verify candidate before requesting explicit merge. No release.
