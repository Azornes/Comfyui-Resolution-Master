import assert from "node:assert/strict";
import test from "node:test";
import { MANUAL_SECTIONS, SECTION_HEADER_HEIGHT, sectionHeight, sectionSummary } from "../../js/drawing/section_layout.js";

test("sections preserve workflow keys and use one source of height", () => {
    assert.deepEqual(MANUAL_SECTIONS.map(s => s.key), ["presets", "actions", "scaling", "autoDetect"]);
    for (const section of MANUAL_SECTIONS) {
        assert.equal(sectionHeight(section, true), SECTION_HEADER_HEIGHT);
        assert.equal(sectionHeight(section, false), SECTION_HEADER_HEIGHT + section.height);
    }
});
test("collapsed summaries reflect active state without mutating it", () => {
    const props = Object.freeze({ selectedPreset: "Portrait", selectedCategory: "Standard", snapValue: 64, rescaleMode: "megapixels", autoDetect: true });
    assert.deepEqual(MANUAL_SECTIONS.map(s => sectionSummary(s.key, props)), ["Portrait", "Step 64 px", "Megapixels", "On"]);
});
