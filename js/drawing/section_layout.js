// Shared by renderer and node sizing. View selection is presentation-only.
export const VIEW_NAV_HEIGHT = 32;
export const VIEW_NAV_GAP = 10;
export const MANUAL_VIEWS = Object.freeze([
    Object.freeze({ key: "size", label: "Size", height: 92 }),
    Object.freeze({ key: "scale", label: "Scale", height: 150 }),
    Object.freeze({ key: "auto", label: "Auto", height: 192 })
]);

export function getManualView(key) {
    return MANUAL_VIEWS.find(view => view.key === key) || MANUAL_VIEWS[0];
}

export function manualViewHeight(key) {
    return VIEW_NAV_HEIGHT + VIEW_NAV_GAP + getManualView(key).height;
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
