import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { MANUAL_VIEWS, VIEW_NAV_HEIGHT, VIEW_NAV_GAP, VIEW_BODY_HEIGHT, WORKSPACE_STATUS_HEIGHT, workspaceStatus, isManualControlDisabled, getManualView, manualViewHeight, manualViewTabs } from "../../js/drawing/section_layout.js";
mock.module("../../js/utils/icon_utils.js", { namedExports: { inlineSvgIcons: {} } });
const { interactionMethods } = await import("../../js/interaction/resolution_master_interaction_methods.js");

test("three task views replace the four accordion sections", () => {
    assert.deepEqual(MANUAL_VIEWS.map(view => view.key), ["size", "scale", "auto"]);
    assert.equal(getManualView(undefined).key, "size");
    assert.equal(getManualView("invalid").key, "size");
    for (const view of MANUAL_VIEWS) {
        assert.equal(manualViewHeight(view.key), VIEW_NAV_HEIGHT + VIEW_NAV_GAP * 2 + VIEW_BODY_HEIGHT + WORKSPACE_STATUS_HEIGHT);
    }
});

test("segmented navigation has disjoint, usable hit areas across widths", () => {
    for (const width of [310, 380, 620]) {
        const tabs = manualViewTabs(10, 250, width);
        assert.equal(tabs.length, 3);
        for (const [i, tab] of tabs.entries()) {
            assert.ok(tab.w >= 95 && tab.h >= 26);
            assert.ok(tab.x >= 10 && tab.x + tab.w <= width + 10);
            assert.ok(tab.y >= 250 && tab.y + tab.h <= 250 + VIEW_NAV_HEIGHT);
            if (i > 0) assert.ok(tabs[i - 1].x + tabs[i - 1].w < tab.x);
        }
    }
});

test("switching tabs never changes workflow properties, values or automation", () => {
    const properties = Object.freeze({ autoDetect: true, section_scaling_collapsed: true, valueX: 1024, valueY: 768 });
    const ctrl = {
        node: { properties },
        activeManualView: "size",
        hoverElement: "view_scale",
        updates: 0,
        handleTooltipHover(element) { assert.equal(element, null); },
        requestCanvasUpdate(force) { assert.equal(force, true); this.updates++; }
    };
    interactionMethods.selectManualView.call(ctrl, "scale");
    assert.equal(ctrl.activeManualView, "scale");
    assert.equal(ctrl.hoverElement, null);
    interactionMethods.selectManualView.call(ctrl, "scale");
    interactionMethods.selectManualView.call(ctrl, "bogus");
    assert.equal(ctrl.updates, 1);
    interactionMethods.selectManualView.call(ctrl, "auto");
    assert.equal(ctrl.activeManualView, "auto");
    assert.equal(ctrl.updates, 2);
    assert.equal(ctrl.node.properties, properties);
});

test("renderer shows exactly the active task view, and sizing agrees", async () => {
    const { drawingMethods } = await import("../../js/drawing/resolution_master_draw_methods.js");
    const { nodeLifecycleMethods } = await import("../../js/node/resolution_master_node_lifecycle.js");
    for (const [view, expected] of [["size", "size"], ["scale", "scale"], ["auto", "auto"]]) {
        const rendered = [];
        const ctrl = {
            node: { size: [330, 600], properties: { mode: "Manual", showCalcInfo: false } },
            activeManualView: view,
            collapsedSections: { actions: true, scaling: true, autoDetect: true, presets: true, extraControls: false },
            getManualSpacing: () => 8, getManualContentStartY: () => 32, getManualCanvasHeight: () => 200,
            getCanvasInfoGap: () => 8, getVueCompatBottomOverlayClearance: () => 0, getManualBottomPadding: () => 20,
            isVueNodesMode: () => false,
            draw2DCanvas() { rendered.push("canvas"); },
            drawInfoText() { rendered.push("info"); },
            drawManualNavigation(ctx, x, y, w, active) { assert.equal(active, view); rendered.push("navigation"); },
            drawWorkspaceSurface() {},
            drawWorkspaceStatus() { rendered.push("status"); },
            drawSizeView() { rendered.push("size"); },
            drawScalingGrid() { rendered.push("scale"); },
            drawAutoDetectSection() { rendered.push("auto"); },
            drawOutputValues() { rendered.push("outputs"); },
            drawCompactToggleButton() {}
        };
        drawingMethods.drawInterface.call(ctrl, {});
        assert.deepEqual(rendered, ["canvas", "info", "navigation", expected, "status", "outputs"]);
        assert.equal(nodeLifecycleMethods.calculateNeededHeight.call(ctrl), 32 + 200 + 8 + 15 + 8 + manualViewHeight(view) + 8 + 20);
    }
});

test("workspace height is constant, status describes output and automation, disabled controls share a predicate", () => {
    assert.equal(manualViewHeight("size"), manualViewHeight("auto"));
    const props = { rescaleMode: "manual", rescaleValue: 1.5, autoDetect: false, selectedCategory: "SDXL", autoFitOnChange: true, smartFit: true, autoResizeOnChange: true, autoSnapOnChange: true, useCustomCalc: true };
    assert.deepEqual(workspaceStatus(props), { scale: "Output: Multiplier · 1.50×", auto: "Auto off · Smart fit → Resize → Snap → Rules", autoEnabled: false });
    for (const control of ["autoFitBtn","autoFitCheckbox","smartFitToggle","autoCalcBtn","customCalcCheckbox","calcInfoToggle"]) {
        assert.equal(isManualControlDisabled(control, {selectedCategory: null}), true);
        assert.equal(isManualControlDisabled(control, props), false);
    }
    assert.equal(isManualControlDisabled("autoResizeCheckbox", {}), false);
    const disabled = { node: { properties: { selectedCategory: null, useCustomCalc: false } } };
    interactionMethods.handleCheckboxClick.call(disabled, "customCalcCheckbox");
    assert.equal(disabled.node.properties.useCustomCalc, false);
});

test("classic keyboard navigation is scoped to the modifier chord and never edits input fields", () => {
    const keys = [];
    const ctrl = { node: { properties: { mode: "Manual" } }, collapsedSections: {}, selectManualView(key) { keys.push(key); } };
    assert.equal(interactionMethods.handleManualViewKey.call(ctrl, { altKey: true, shiftKey: true, code: "Digit2" }), true);
    assert.equal(interactionMethods.handleManualViewKey.call(ctrl, { altKey: true, shiftKey: true, code: "Digit3", target: {tagName: "INPUT"} }), false);
    assert.equal(interactionMethods.handleManualViewKey.call(ctrl, { altKey: true, code: "Digit1" }), false);
    assert.deepEqual(keys, ["scale"]);
});

test("legacy accordion heights do not inflate the classic workspace; explicit resize is respected", async () => {
    const { nodeLifecycleMethods } = await import("../../js/node/resolution_master_node_lifecycle.js");
    const ctrl = Object.assign({}, nodeLifecycleMethods, {
        node: { size:[330,800], min_size:[330,200], properties:{mode:"Manual", preferred_expanded_height:800} },
        collapsedSections:{extraControls:false}, isVueNodesMode:()=>false,
        getManualContentStartY:()=>32
    });
    const minimum=ctrl.calculateNeededHeight();
    assert.equal(ctrl.getStoredPreferredHeight(),null);
    ctrl.ensureMinimumSize();
    assert.equal(ctrl.node.size[1],minimum);
    ctrl.storePreferredHeight(minimum+60,false);
    ctrl.ensureMinimumSize();
    assert.equal(ctrl.node.size[1],minimum+60);
    assert.equal(ctrl.getManualCanvasHeight(),260);
    assert.equal(ctrl.node.properties.preferred_expanded_height,800);
    assert.equal(ctrl.node.properties.preferred_workspace_height,minimum+60);
    for(const view of ["size","scale","auto"]) {
        ctrl.activeManualView=view;
        assert.equal(ctrl.calculateNeededHeight(),minimum);
        ctrl.ensureMinimumSize();
        assert.equal(ctrl.node.size[1],minimum+60);
    }
});
