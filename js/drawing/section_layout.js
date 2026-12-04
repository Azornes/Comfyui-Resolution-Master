// Shared by renderer and node sizing. Keys are persisted workflow identifiers.
export const SECTION_HEADER_HEIGHT = 25;
export const MANUAL_SECTIONS = Object.freeze([
    Object.freeze({ key: "presets", title: "Presets & model", height: 30, draw: "drawPresetSection" }),
    Object.freeze({ key: "actions", title: "Adjust dimensions", height: 30, draw: "drawPrimaryControls" }),
    Object.freeze({ key: "scaling", title: "Scaling & output factor", height: 150, draw: "drawScalingGrid" }),
    Object.freeze({ key: "autoDetect", title: "Image detection & automation", height: 192, draw: "drawAutoDetectSection" })
]);

export function sectionHeight(section, collapsed) {
    return SECTION_HEADER_HEIGHT + (collapsed ? 0 : section.height);
}

export function sectionSummary(key, props) {
    switch (key) {
        case "presets": return props.selectedPreset || props.selectedCategory || "None";
        case "actions": return `Step ${props.snapValue} px`;
        case "scaling": return ({ manual: "Multiplier", resolution: "p-resolution", megapixels: "Megapixels" })[props.rescaleMode] || "";
        case "autoDetect": return props.autoDetect ? "On" : "Off";
        default: return "";
    }
}
