// Presentation-only geometry, shared by renderer and lifecycle.
export const VIEW_NAV_HEIGHT = 34;
export const VIEW_NAV_GAP = 10;
export const VIEW_BODY_HEIGHT = 192;
export const WORKSPACE_STATUS_HEIGHT = 36;
export const MANUAL_VIEWS = Object.freeze([
    Object.freeze({ key: "size", label: "Size" }),
    Object.freeze({ key: "scale", label: "Scale" }),
    Object.freeze({ key: "auto", label: "Auto" })
]);

export function getManualView(key) {
    return MANUAL_VIEWS.find(view => view.key === key) || MANUAL_VIEWS[0];
}

export function manualViewHeight() {
    return VIEW_NAV_HEIGHT + VIEW_NAV_GAP + VIEW_BODY_HEIGHT + VIEW_NAV_GAP + WORKSPACE_STATUS_HEIGHT;
}

export function manualViewTabs(x, y, width) {
    const gap = 3;
    const available = width - 8 - gap * (MANUAL_VIEWS.length - 1);
    return MANUAL_VIEWS.map((view, index) => {
        const left = Math.round(index * available / MANUAL_VIEWS.length);
        const right = Math.round((index + 1) * available / MANUAL_VIEWS.length);
        return { ...view, x: x + 4 + left + index * gap, y: y + 3, w: right - left, h: VIEW_NAV_HEIGHT - 6 };
    });
}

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
