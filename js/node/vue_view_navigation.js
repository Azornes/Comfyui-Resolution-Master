import { MANUAL_VIEWS, getManualView, workspaceStatus } from "../drawing/section_layout.js";
import { UI } from "../drawing/canvas_theme.js";

// The existing Canvas renders the visual controls. Native buttons on the primary Vue
// surface provide focus, keyboard and screen-reader semantics without a second UI state.
export function removeViewNavigation(controller) {
    const nav = controller._viewNavigation;
    if (!nav) return;
    nav.root.remove();
    if (nav.changedPosition && nav.host.style.position === "relative") nav.host.style.position = nav.oldPosition;
    controller._viewNavigation = null;
}

export function syncViewNavigation(controller, canvas, width, height, translateY = 0) {
    const host = canvas?.parentElement;
    const doc = canvas?.ownerDocument;
    const controls = controller.controls;
    if (!host || !doc?.createElement || !host.append || !controls?.view_size ||
        controller.node.properties.mode !== "Manual" || controller.collapsedSections?.extraControls ||
        controller.node.flags?.collapsed) {
        removeViewNavigation(controller);
        return;
    }
    let nav = controller._viewNavigation;
    if (nav?.host !== host || nav?.canvas !== canvas) {
        removeViewNavigation(controller);
        const root = doc.createElement("div");
        root.setAttribute("role", "group");
        root.setAttribute("aria-label", "Resolution Master workspace");
        root.style.cssText = "position:absolute;inset:0;pointer-events:none;z-index:3";
        const buttons = MANUAL_VIEWS.map((view, index) => {
            const button = doc.createElement("button");
            button.type = "button";
            button.textContent = view.label;
            button.setAttribute("aria-label", view.label + " view");
            button.style.cssText = "position:absolute;pointer-events:auto;background:transparent;color:transparent;border:0;border-radius:6px;padding:0;cursor:pointer;outline-offset:1px";
            // Avoid initiating graph selection/drag from native controls.
            for (const type of ["pointerdown", "mousedown", "dblclick"]) button.addEventListener(type, e => e.stopPropagation());
            button.addEventListener("click", e => {
                e.stopPropagation();
                controller.selectManualView(view.key);
                update();
            });
            button.addEventListener("focus", () => { button.style.outline = "2px solid " + UI.accent; });
            button.addEventListener("blur", () => { button.style.outline = "none"; });
            button.addEventListener("pointerenter", () => { controller.hoverElement = "view_" + view.key; controller.requestCanvasUpdate(true); });
            button.addEventListener("pointerleave", () => { if (controller.hoverElement === "view_" + view.key) { controller.hoverElement = null; controller.requestCanvasUpdate(true); } });
            button.addEventListener("keydown", e => {
                e.stopPropagation();
                const next = e.key === "ArrowRight" ? (index + 1) % MANUAL_VIEWS.length
                    : e.key === "ArrowLeft" ? (index + MANUAL_VIEWS.length - 1) % MANUAL_VIEWS.length
                    : e.key === "Home" ? 0 : e.key === "End" ? MANUAL_VIEWS.length - 1 : -1;
                if (next < 0) return;
                e.preventDefault();
                controller.selectManualView(MANUAL_VIEWS[next].key);
                update();
                buttons[next].focus();
            });
            root.append(button);
            return button;
        });
        function update() {
            const active = getManualView(controller.activeManualView).key;
            buttons.forEach((button, index) => {
                const selected = MANUAL_VIEWS[index].key === active;
                button.setAttribute("aria-pressed", String(selected));
                button.tabIndex = selected ? 0 : -1;
            });
            const status = workspaceStatus(controller.node.properties);
            root.setAttribute("aria-label", "Resolution Master workspace. " + status.scale + ". " + status.auto);
        }
        const oldPosition = host.style.position;
        const changedPosition = (doc.defaultView?.getComputedStyle(host).position || oldPosition || "static") === "static";
        if (changedPosition) host.style.position = "relative";
        host.append(root);
        nav = controller._viewNavigation = { root, buttons, update, host, canvas, oldPosition, changedPosition };
    }
    const sx = (canvas.clientWidth || width) / width;
    const sy = (canvas.clientHeight || height) / height;
    MANUAL_VIEWS.forEach((view, i) => {
        const rect = controls["view_" + view.key];
        const style = nav.buttons[i].style;
        style.left = ((canvas.offsetLeft || 0) + rect.x * sx) + "px";
        style.top = ((canvas.offsetTop || 0) + (rect.y + translateY) * sy) + "px";
        style.width = rect.w * sx + "px";
        style.height = rect.h * sy + "px";
    });
    nav.update();
}
