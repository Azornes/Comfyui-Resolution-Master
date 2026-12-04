// One rule for drawing and dispatch, without clearing saved automation preferences.
const CATEGORY_CONTROLS = new Set(["autoFitBtn", "autoFitCheckbox", "smartFitToggle", "autoCalcBtn", "customCalcCheckbox", "calcInfoToggle"]);
export function isManualControlDisabled(control, props) {
    return CATEGORY_CONTROLS.has(control) && !props.selectedCategory;
}

export function workspaceStatus(props) {
    const mode = ({manual: "Multiplier", resolution: "Resolution", megapixels: "Megapixels"})[props.rescaleMode] || "Resolution";
    const factor = Number(props.rescaleValue);
    const rules = [
        props.autoFitOnChange && props.selectedCategory && (props.smartFit ? "Smart fit" : "Fit"),
        props.autoResizeOnChange && "Resize",
        props.autoSnapOnChange && "Snap",
        props.useCustomCalc && props.selectedCategory && "Rules"
    ].filter(Boolean);
    return {
        scale: `Output: ${mode} · ${Number.isFinite(factor) ? factor.toFixed(2) : "—"}×`,
        auto: `Auto ${props.autoDetect ? "on" : "off"} · ${rules.length ? rules.join(" → ") : "No actions"}`,
        autoEnabled: Boolean(props.autoDetect)
    };
}
