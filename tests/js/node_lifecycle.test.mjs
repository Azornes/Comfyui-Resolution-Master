import assert from "node:assert/strict";
import { mock, test } from "node:test";

mock.module("../../js/utils/icon_utils.js", {
    namedExports: { inlineSvgIcons: {} }
});

import { nodeLifecycleMethods } from "../../js/node/resolution_master_node_lifecycle.js";
const { interactionMethods } = await import("../../js/interaction/resolution_master_interaction_methods.js");


function withLiteGraph(value, callback) {
    const previous = globalThis.LiteGraph;
    globalThis.LiteGraph = value;
    try {
        return callback();
    } finally {
        if (previous === undefined) {
            delete globalThis.LiteGraph;
        } else {
            globalThis.LiteGraph = previous;
        }
    }
}


function createLifecycleController(nodeOverrides = {}) {
    const node = {
        id: 5,
        properties: {},
        size: [300, 100],
        min_size: [330, 200],
        pos: [100, 200],
        intpos: { x: 0.5, y: 0.5 },
        widgets: [],
        outputs: [],
        flags: {},
        inputs: [],
        setSize(size) {
            this.size = [...size];
        },
        ...nodeOverrides
    };
    const controller = {
        node,
        collapsedSections: { extraControls: false },
        requestCanvasUpdate() {},
        syncBackendFallbackWidgets() {},
        installCanvasDragZoomBypass() {}
    };
    Object.assign(controller, nodeLifecycleMethods, interactionMethods);
    controller.calculateNeededHeight = () => 240;
    return controller;
}


test("initialization preserves saved properties and adds canonical package metadata", () => {
    const controller = createLifecycleController({ properties: { valueX: 900 } });

    controller.initializeProperties();

    assert.equal(controller.node.properties.valueX, 900);
    assert.equal(controller.node.properties.valueY, 512);
    assert.equal(controller.node.properties.aux_id, "Azornes/Comfyui-Resolution-Master");
});


test("canonical metadata does not overwrite registry-managed cnr metadata", () => {
    const controller = createLifecycleController({ properties: { cnr_id: "registry-node" } });
    const serialized = { properties: { cnr_id: "serialized-registry-node" } };

    controller.ensureCanonicalPackageMetadata(serialized);

    assert.equal(controller.node.properties.aux_id, undefined);
    assert.equal(serialized.properties.aux_id, undefined);
});


test("Vue auto-sizing enforces minimum width and restores its internal guard", () => {
    const sizes = [];
    const controller = createLifecycleController({
        setSize(size) {
            sizes.push([...size]);
            this.size = [...size];
        }
    });

    withLiteGraph({ vueNodesMode: true }, () => controller.applyVueCompatAutoSize(260));

    assert.deepEqual(sizes, [[330, 260]]);
    assert.deepEqual(controller.node.size, [330, 260]);
    assert.equal(controller._isApplyingAutoSize, false);
});


test("Vue auto-sizing restores minimum width after height was already synchronized", () => {
    const sizes = [];
    const controller = createLifecycleController({
        size: [200, 260],
        setSize(size) {
            sizes.push([...size]);
            this.size = [...size];
        }
    });
    controller._vueCompatAutoSizedContentHeight = 260;

    withLiteGraph({ vueNodesMode: true }, () => controller.applyVueCompatAutoSize(260));

    assert.deepEqual(sizes, [[330, 260]]);
    assert.deepEqual(controller.node.size, [330, 260]);
});


test("classic LiteGraph mode does not apply Vue-specific auto-sizing", () => {
    const controller = createLifecycleController();

    withLiteGraph({ vueNodesMode: false }, () => controller.applyVueCompatAutoSize(260));

    assert.deepEqual(controller.node.size, [300, 100]);
});


test("temporary Vue widget dimensions are restored even when drawing throws", () => {
    const controller = createLifecycleController();
    controller.node.size = [400, 500];
    controller._vueCompatWidgetWidth = 350;
    controller._vueCompatWidgetHeight = 275;

    withLiteGraph({ vueNodesMode: true }, () => {
        assert.throws(
            () => controller.withVueCompatWidgetSize(() => {
                assert.deepEqual(controller.node.size, [350, 275]);
                throw new Error("draw failed");
            }),
            /draw failed/
        );
    });

    assert.deepEqual(controller.node.size, [400, 500]);
});


test("Vue compatibility widget advertises deterministic layout and is not serialized", () => {
    let installedWidget;
    const controller = createLifecycleController({
        addCustomWidget(widget) {
            installedWidget = widget;
            return widget;
        }
    });

    controller.installVueNodesCompatibilityWidget();

    assert.equal(installedWidget.name, "resolution_master_ui");
    assert.equal(installedWidget.serialize, false);
    assert.deepEqual(
        withLiteGraph({ vueNodesMode: false }, () => installedWidget.computeLayoutSize()),
        { minWidth: 0, minHeight: 0, maxHeight: 0 }
    );
    assert.deepEqual(
        withLiteGraph({ vueNodesMode: true }, () => installedWidget.computeLayoutSize()),
        { minWidth: 330, minHeight: 240, maxHeight: 240 }
    );
});


test("Vue Parameters panel draws as an isolated secondary surface", () => {
    let installedWidget;
    let primaryBindCalls = 0;
    let primaryLayoutCalls = 0;
    let secondaryDrawCalls = 0;
    const controller = createLifecycleController({
        addCustomWidget(widget) {
            installedWidget = widget;
            return widget;
        }
    });
    const primaryControls = { primary: { x: 1, y: 1, w: 1, h: 1 } };
    const primaryKnobs = { primarySlider: { x: 1, y: 1, w: 1, h: 1 } };
    controller.controls = primaryControls;
    controller.sliderKnobAreas = primaryKnobs;
    controller._vueCompatWidgetWidth = 330;
    controller._vueCompatWidgetHeight = 240;
    controller.bindVueCompatCanvasEvents = () => primaryBindCalls++;
    controller.updateVueCompatCanvasLayout = () => primaryLayoutCalls++;
    controller.drawInterface = () => {
        secondaryDrawCalls++;
        assert.deepEqual(controller.node.size, [500, 240]);
        controller.controls = { secondary: { x: 2, y: 2, w: 2, h: 2 } };
        controller.sliderKnobAreas = { secondarySlider: { x: 2, y: 2, w: 2, h: 2 } };
    };
    controller.installVueNodesCompatibilityWidget();

    const canvasListeners = new Map();
    const secondaryCanvas = {
        isConnected: true,
        closest() {
            return null;
        },
        addEventListener(type, handler, capture) {
            canvasListeners.set(type, { handler, capture });
        },
        removeEventListener() {
        }
    };
    const ctx = {
        canvas: secondaryCanvas,
        save() {},
        restore() {},
        translate() {}
    };

    withLiteGraph({ vueNodesMode: true }, () => {
        installedWidget.draw(ctx, controller.node, 500, 10, 600);
    });

    assert.equal(primaryBindCalls, 0);
    assert.equal(primaryLayoutCalls, 0);
    assert.equal(controller._vueCompatWidgetWidth, 330);
    assert.equal(controller._vueCompatWidgetHeight, 240);
    assert.equal(controller.controls, primaryControls);
    assert.equal(controller.sliderKnobAreas, primaryKnobs);
    const secondarySurface = controller._vueCompatSecondarySurfaces.get(secondaryCanvas);
    assert.deepEqual(secondarySurface.controls, { secondary: { x: 2, y: 2, w: 2, h: 2 } });
    assert.deepEqual(secondarySurface.sliderKnobAreas, { secondarySlider: { x: 2, y: 2, w: 2, h: 2 } });
    assert.equal(secondarySurface.width, 500);
    assert.equal(secondarySurface.height, 240);
    assert.equal(typeof secondarySurface.redraw, "function");

    withLiteGraph({ vueNodesMode: true }, () => secondarySurface.redraw());
    assert.equal(secondaryDrawCalls, 2);

    let hoverCalls = 0;
    controller.handleMouseHover = () => {
        hoverCalls++;
        assert.deepEqual(controller.controls, { secondary: { x: 2, y: 2, w: 2, h: 2 } });
    };
    withLiteGraph({ vueNodesMode: true }, () => {
        canvasListeners.get("pointermove").handler({ offsetX: 2, offsetY: 2 });
    });
    assert.equal(hoverCalls, 1);
    assert.equal(controller.controls, primaryControls);
    assert.equal(controller.sliderKnobAreas, primaryKnobs);

    controller.node.onMouseDown = () => {
        assert.deepEqual(controller.controls, { secondary: { x: 2, y: 2, w: 2, h: 2 } });
        return true;
    };
    controller.requestVueCompatWidgetDraw = () => {};
    canvasListeners.get("pointerdown").handler();
    const handled = withLiteGraph({ vueNodesMode: true }, () => installedWidget.mouse({
        type: "pointerdown",
        offsetX: 2,
        offsetY: 2,
        buttons: 1,
        currentTarget: null,
        target: null
    }, [2, 2], controller.node));

    assert.equal(handled, true);
    assert.equal(controller.controls, primaryControls);
    assert.equal(controller.sliderKnobAreas, primaryKnobs);
    assert.equal(controller._vueCompatForwardingNodePointer, false);

    controller.node.onMouseDown = () => false;
    const unhandled = withLiteGraph({ vueNodesMode: true }, () => installedWidget.mouse({
        type: "pointerdown",
        offsetX: 2,
        offsetY: 2,
        buttons: 1,
        currentTarget: null,
        target: null
    }, [2, 2], controller.node));

    assert.equal(unhandled, false);
    assert.equal(controller._vueCompatForwardingNodePointer, false);

    secondaryCanvas.isConnected = false;
    assert.equal(controller.resolveVueCompatEventCanvas({}), null);
    assert.equal(controller._vueCompatActiveEventCanvas, null);
});


test("Vue widget updates explicitly redraw the primary node surface", () => {
    let installedWidget;
    let drawCalls = 0;
    let scheduledDraw = null;
    const controller = createLifecycleController({
        addCustomWidget(widget) {
            installedWidget = widget;
            return widget;
        }
    });
    controller.bindVueCompatCanvasEvents = () => {};
    controller.updateVueCompatCanvasLayout = () => {};
    controller.drawInterface = () => drawCalls++;
    controller.installVueNodesCompatibilityWidget();

    const primaryCanvas = {
        isConnected: true,
        closest(selector) {
            return selector === ".lg-node" ? { dataset: { nodeId: "5" } } : null;
        }
    };
    const ctx = {
        canvas: primaryCanvas,
        save() {},
        restore() {},
        translate() {}
    };

    withLiteGraph({ vueNodesMode: true }, () => {
        installedWidget.draw(ctx, controller.node, 330, 10, 240);
    });
    assert.equal(drawCalls, 1);
    assert.equal(controller._vueCompatPrimarySurface.canvasElement, primaryCanvas);

    const previousAnimationFrame = globalThis.requestAnimationFrame;
    globalThis.requestAnimationFrame = callback => {
        scheduledDraw = callback;
        return 1;
    };
    try {
        withLiteGraph({ vueNodesMode: true }, () => {
            controller.requestVueCompatWidgetDraw();
            assert.equal(typeof scheduledDraw, "function");
            scheduledDraw();
        });
    } finally {
        if (previousAnimationFrame === undefined) {
            delete globalThis.requestAnimationFrame;
        } else {
            globalThis.requestAnimationFrame = previousAnimationFrame;
        }
    }

    assert.equal(drawCalls, 2);
});


test("Vue pointer normalization converts widget-local coordinates to node coordinates", () => {
    const controller = createLifecycleController();
    const event = { offsetX: 15, offsetY: 25 };

    withLiteGraph({ vueNodesMode: true }, () => controller.normalizeVueCompatPointerEvent(event));

    assert.equal(event.canvasX, 115);
    assert.equal(event.canvasY, 225);
});


test("Vue pointer normalization uses secondary surface dimensions when event originates from secondary surface", () => {
    const controller = createLifecycleController({
        pos: [100, 200],
        size: [330, 560]
    });
    const secondaryCanvas = {
        getBoundingClientRect() {
            return { left: 400, top: 50, width: 600, height: 500 };
        }
    };
    controller._vueCompatSecondarySurfaces = new WeakMap();
    controller._vueCompatSecondarySurfaces.set(secondaryCanvas, {
        canvasElement: secondaryCanvas,
        width: 600,
        height: 500
    });

    const event = {
        target: secondaryCanvas,
        clientX: 400 + 230,
        clientY: 50 + 150
    };

    withLiteGraph({ vueNodesMode: true }, () => controller.normalizeVueCompatPointerEvent(event));

    // localX = (630 - 400) * (600 / 600) = 230
    // localY = (200 - 50) * (500 / 500) = 150
    // canvasX = 100 + 230 = 330
    // canvasY = 200 + 150 = 350
    assert.equal(event.canvasX, 330);
    assert.equal(event.canvasY, 350);
});


test("Vue output slot centers are measured relative to the widget canvas", () => {
    const controller = createLifecycleController({ outputs: Array.from({ length: 5 }, () => ({})) });
    const canvasElement = {
        clientWidth: 330,
        clientHeight: 200,
        getBoundingClientRect() {
            return { left: 100, top: 200, width: 660, height: 400 };
        }
    };
    const createDot = (left, top) => ({
        getBoundingClientRect() {
            return { left, top, width: 10, height: 10 };
        }
    });
    const slotDots = [
        createDot(90, 220),
        createDot(740, 220),
        createDot(740, 264),
        createDot(740, 308),
        createDot(740, 352),
        createDot(740, 396)
    ];

    controller.updateVueCompatOutputSlotCenters(canvasElement, slotDots, 110);

    assert.deepEqual(controller._vueCompatOutputSlotCenters, [12.5, 34.5, 56.5, 78.5, 100.5]);
});


test("Vue canvas layout enforces and restores the legacy node minimum width", () => {
    const controller = createLifecycleController();
    const nodeElement = { style: { minWidth: "120px" } };
    const slotsElement = {
        style: {},
        offsetHeight: 0,
        querySelectorAll() {
            return [];
        }
    };
    const bodyElement = { style: {} };
    const widgetsGrid = {
        style: {},
        previousElementSibling: slotsElement,
        parentElement: bodyElement,
        closest() {
            return nodeElement;
        }
    };
    const canvasElement = {
        clientWidth: 330,
        clientHeight: 200,
        parentElement: { style: {} },
        closest() {
            return widgetsGrid;
        },
        getBoundingClientRect() {
            return { left: 0, top: 0, width: 330, height: 200 };
        }
    };
    controller.ensureVueCompatHeaderControls = () => {};

    controller.updateVueCompatCanvasLayout(canvasElement);
    assert.equal(nodeElement.style.minWidth, "330px");

    controller.teardownVueCompatCanvasLayout();
    assert.equal(nodeElement.style.minWidth, "120px");
});


test("Vue tooltip is rendered in the document overlay and constrained to the viewport", () => {
    const previousDocument = globalThis.document;
    const tooltip = {
        dataset: {},
        style: {},
        textContent: "",
        removed: false,
        getBoundingClientRect() {
            return { width: 120, height: 40 };
        },
        remove() {
            this.removed = true;
        }
    };
    globalThis.document = {
        documentElement: { clientWidth: 300, clientHeight: 200 },
        createElement() {
            return tooltip;
        },
        body: {
            appendChild() {}
        }
    };

    try {
        const controller = createLifecycleController();
        controller.tooltips = { widthValueArea: "Click to enter width manually." };

        controller.showVueCompatTooltip("widthValueArea", { clientX: 280, clientY: 20 });

        assert.equal(tooltip.textContent, "Click to enter width manually.");
        assert.equal(tooltip.style.left, "145px");
        assert.equal(tooltip.style.top, "40px");
        assert.equal(tooltip.style.visibility, "visible");

        controller.positionVueCompatTooltip({ clientX: 20, clientY: 150 });
        assert.equal(tooltip.style.left, "35px");
        assert.equal(tooltip.style.top, "100px");

        controller.hideVueCompatTooltip();
        assert.equal(tooltip.style.display, "none");

        controller.teardownVueCompatTooltip();
        assert.equal(tooltip.removed, true);
        assert.equal(controller._vueCompatTooltip, null);
    } finally {
        if (previousDocument === undefined) {
            delete globalThis.document;
        } else {
            globalThis.document = previousDocument;
        }
    }
});


test("LiteGraph lifecycle hooks synchronize serialization and clean up on removal", () => {
    const events = [];
    const widthWidget = { name: "width", value: 640 };
    const heightWidget = { name: "height", value: 480 };
    const node = {
        properties: {},
        widgets: [widthWidget, heightWidget],
        outputs: [{ hidden: true, name: "width", localized_name: "Width" }],
        flags: {},
        inputs: [],
        pos: [0, 0],
        intpos: { x: 0.5, y: 0.5 },
        onSerialize(serialized) {
            events.push("original-serialize");
            serialized.originalCalled = true;
        },
        onConfigure() {
            events.push("original-configure");
        },
        onRemoved() {
            events.push("original-remove");
        }
    };
    const controller = createLifecycleController(node);
    controller.controls = {};
    controller.installCanvasDragZoomBypass = () => {};
    controller.applyCompactSlotLabels = () => {};
    controller.installVueNodesCompatibilityWidget = () => {};
    controller.prepareAutoDetectWorkflowRestore = () => events.push("prepare-restore");
    controller.syncAutoDetectSourceState = () => events.push("sync-source");
    controller.syncBackendFallbackWidgets = () => events.push("sync-widgets");
    controller.stopAutoDetect = () => events.push("stop-auto-detect");
    controller.teardownVueCompatCanvasEvents = () => events.push("teardown-vue");
    controller.requestVueCompatWidgetDraw = () => {};
    controller.requestCanvasUpdate = () => {};
    controller.customValueDialogManager = { customInputDialog: null };
    controller.initializeProperties();

    controller.setupNode();
    controller.node.onConfigure({});
    const serialized = {};
    controller.node.onSerialize(serialized);
    controller.node.onRemoved();

    assert.equal(widthWidget.hidden, true);
    assert.equal(heightWidget.hidden, true);
    assert.equal(serialized.originalCalled, true);
    assert.equal(serialized.properties.aux_id, "Azornes/Comfyui-Resolution-Master");
    const configureEventIndex = events.indexOf("original-configure");
    assert.notEqual(configureEventIndex, -1);
    assert.equal(events[configureEventIndex + 1], "prepare-restore");
    assert.deepEqual(events.slice(-6), [
        "sync-source",
        "sync-widgets",
        "original-serialize",
        "stop-auto-detect",
        "teardown-vue",
        "original-remove"
    ]);
});


test("Nodes 2.0 zoom scaling prevents node inflation, locks CSS dimensions, and normalizes coordinates", () => {
    let installedWidget;
    const drawnSizes = [];
    const transforms = [];
    const controller = createLifecycleController({
        pos: [50, 80],
        size: [330, 560],
        addCustomWidget(widget) {
            installedWidget = widget;
            return widget;
        }
    });
    controller.calculateNeededHeight = () => 560;
    controller.bindVueCompatCanvasEvents = () => {};
    controller.updateVueCompatCanvasLayout = () => {};
    controller.drawInterface = () => {
        drawnSizes.push([...controller.node.size]);
    };
    controller.installVueNodesCompatibilityWidget();

    const canvasHost = {
        clientWidth: 330,
        clientHeight: 560,
        style: {}
    };
    const primaryCanvas = {
        parentElement: canvasHost,
        clientWidth: 330,
        clientHeight: 560,
        width: 6600,
        height: 1124,
        style: {},
        closest(selector) {
            return selector === ".lg-node" ? { dataset: { nodeId: "5" } } : null;
        },
        getBoundingClientRect() {
            return { left: 100, top: 100, width: 3300, height: 5600 };
        }
    };
    const ctx = {
        canvas: primaryCanvas,
        save() {},
        restore() {},
        translate() {},
        setTransform(...args) {
            transforms.push(args);
        }
    };

    withLiteGraph({ vueNodesMode: true }, () => {
        // Simulates WidgetLegacy at 10x zoom passing screen width 3300.
        installedWidget.draw(ctx, controller.node, 3300, 1, 560);
    });

    // 1. Assert node size was not inflated during drawInterface or after.
    assert.deepEqual(drawnSizes, [[330, 560]]);
    assert.deepEqual(controller.node.size, [330, 560]);
    assert.equal(controller._vueCompatWidgetWidth, 330);
    assert.equal(installedWidget.width, 330);

    // 2. Assert canvas element and host styles lock graph dimensions and span node full width.
    assert.equal(primaryCanvas.style.width, "100%");
    assert.equal(primaryCanvas.style.height, "560px");
    assert.equal(canvasHost.style.width, "calc(100% + 24px)");
    assert.equal(canvasHost.style.minHeight, "560px");
    assert.equal(canvasHost.style.height, "560px");

    // 3. Assert buffer was resized to crisp, capped backing scale (3x) rather than screen pixels.
    assert.equal(primaryCanvas.width, 990);
    assert.equal(primaryCanvas.height, 1686);
    assert.deepEqual(transforms.at(-1), [3, 0, 0, 3, 0, 0]);

    // 4. Assert pointer coordinates at 10x zoom normalize accurately to graph space.
    controller._vueCompatCanvasElement = primaryCanvas;
    const pointerEvent = {
        clientX: 1100,
        clientY: 2900,
        offsetX: 1000,
        offsetY: 2800
    };
    withLiteGraph({ vueNodesMode: true }, () => controller.normalizeVueCompatPointerEvent(pointerEvent));
    // localX = (1100 - 100) * (330 / 3300) = 100
    // localY = (2900 - 100) * (560 / 5600) = 280
    // canvasX = 50 + 100 = 150
    // canvasY = 80 + 280 = 360
    assert.equal(pointerEvent.canvasX, 150);
    assert.equal(pointerEvent.canvasY, 360);
});


test("Nodes 2.0 zoom out maintains minimum graph dimensions and context scale", () => {
    let installedWidget;
    const drawnSizes = [];
    const transforms = [];
    const controller = createLifecycleController({
        pos: [0, 0],
        size: [330, 560],
        addCustomWidget(widget) {
            installedWidget = widget;
            return widget;
        }
    });
    controller.calculateNeededHeight = () => 560;
    controller.bindVueCompatCanvasEvents = () => {};
    controller.updateVueCompatCanvasLayout = () => {};
    controller.drawInterface = () => {
        drawnSizes.push([...controller.node.size]);
    };
    controller.installVueNodesCompatibilityWidget();

    const canvasHost = {
        clientWidth: 330,
        clientHeight: 560,
        style: {}
    };
    const primaryCanvas = {
        parentElement: canvasHost,
        clientWidth: 330,
        clientHeight: 560,
        width: 330,
        height: 562,
        style: {},
        closest(selector) {
            return selector === ".lg-node" ? { dataset: { nodeId: "5" } } : null;
        },
        getBoundingClientRect() {
            return { left: 0, top: 0, width: 165, height: 280 };
        }
    };
    const ctx = {
        canvas: primaryCanvas,
        save() {},
        restore() {},
        translate() {},
        setTransform(...args) {
            transforms.push(args);
        }
    };

    withLiteGraph({ vueNodesMode: true }, () => {
        // Simulates WidgetLegacy at 0.5x zoom passing screen width 165.
        installedWidget.draw(ctx, controller.node, 165, 1, 560);
    });

    assert.deepEqual(drawnSizes, [[330, 560]]);
    assert.deepEqual(controller.node.size, [330, 560]);
    assert.equal(controller._vueCompatWidgetWidth, 330);
    assert.equal(primaryCanvas.style.height, "560px");
    assert.equal(primaryCanvas.width, 660);
    assert.equal(primaryCanvas.height, 1124);
    assert.deepEqual(transforms.at(-1), [2, 0, 0, 2, 0, 0]);
});

test("Nodes 2.0 maintains 2x retina backing scale and high smoothing quality at 1x default zoom", () => {
    let installedWidget;
    const transforms = [];
    const controller = createLifecycleController({
        pos: [0, 0],
        size: [330, 560],
        addCustomWidget(widget) {
            installedWidget = widget;
            return widget;
        }
    });
    controller.calculateNeededHeight = () => 560;
    controller.bindVueCompatCanvasEvents = () => {};
    controller.updateVueCompatCanvasLayout = () => {};
    controller.drawInterface = () => {};
    controller.installVueNodesCompatibilityWidget();

    const canvasHost = {
        clientWidth: 330,
        clientHeight: 560,
        style: {}
    };
    const primaryCanvas = {
        parentElement: canvasHost,
        clientWidth: 330,
        clientHeight: 560,
        width: 330,
        height: 562,
        style: {},
        closest(selector) {
            return selector === ".lg-node" ? { dataset: { nodeId: "5" } } : null;
        },
        getBoundingClientRect() {
            return { left: 0, top: 0, width: 330, height: 560 };
        }
    };
    const ctx = {
        canvas: primaryCanvas,
        save() {},
        restore() {},
        translate() {},
        setTransform(...args) {
            transforms.push(args);
        }
    };

    withLiteGraph({ vueNodesMode: true }, () => {
        installedWidget.draw(ctx, controller.node, 330, 1, 560);
    });

    assert.equal(primaryCanvas.width, 660);
    assert.equal(primaryCanvas.height, 1124);
    assert.deepEqual(transforms.at(-1), [2, 0, 0, 2, 0, 0]);
    assert.equal(ctx.imageSmoothingQuality, "high");
    assert.equal(ctx.imageSmoothingEnabled, true);
    assert.equal(ctx.textRendering, "optimizeLegibility");
});


test("Nodes 2.0 compact mode toggle automatically shrinks node height and allows resizing down", () => {
    let installedWidget;
    const controller = createLifecycleController({
        pos: [0, 0],
        size: [330, 560],
        min_size: [330, 200],
        widgets: [{ name: "width", value: 512 }, { name: "height", value: 512 }],
        addCustomWidget(widget) {
            installedWidget = widget;
            return widget;
        }
    });

    controller.calculateNeededHeight = () => (controller.collapsedSections.extraControls ? 240 : 560);
    controller.bindVueCompatCanvasEvents = () => {};
    controller.updateVueCompatCanvasLayout = () => {};
    controller.drawInterface = () => {};
    controller.setupNode();
    controller.installVueNodesCompatibilityWidget();

    // 1. Initially auto-sized at 560px
    withLiteGraph({ vueNodesMode: true }, () => {
        controller.applyVueCompatAutoSize(560);
    });
    assert.deepEqual(controller.node.size, [330, 560]);

    // 2. Click toggle button to minimize
    withLiteGraph({ vueNodesMode: true }, () => {
        controller.handleSectionHeaderClick("extraControlsHeader");
    });

    assert.equal(controller.collapsedSections.extraControls, true);
    // Node height immediately shrunk to compact height 240px!
    assert.deepEqual(controller.node.size, [330, 240]);
    assert.equal(installedWidget.computedHeight, 240);
    assert.equal(controller.node.properties.preferred_expanded_height, 560);

    // 3. Draw in compact mode: canvasHost minHeight is locked to minimumHeight (240px), not inflated
    const canvasHost = { clientWidth: 330, clientHeight: 240, style: {} };
    const primaryCanvas = {
        parentElement: canvasHost,
        clientWidth: 330,
        clientHeight: 240,
        width: 330,
        height: 263,
        style: {},
        closest(selector) {
            return selector === ".lg-node" ? { dataset: { nodeId: "5" } } : null;
        },
        getBoundingClientRect() {
            return { left: 0, top: 0, width: 330, height: 240 };
        }
    };
    const ctx = {
        canvas: primaryCanvas,
        save() {},
        restore() {},
        translate() {},
        setTransform() {}
    };

    withLiteGraph({ vueNodesMode: true }, () => {
        installedWidget.draw(ctx, controller.node, 330, 1, 240);
    });

    // drawingHeight = 240px (no inflation offset); canvasElement matches drawingHeight so it never squashes.
    assert.equal(canvasHost.style.minHeight, "240px");
    assert.equal(canvasHost.style.height, "");
    assert.equal(primaryCanvas.style.height, "240px");

    // 4. User manually resizes taller (to 400px)
    controller.node.size = [330, 400];
    withLiteGraph({ vueNodesMode: true }, () => {
        controller.node.onResize();
        installedWidget.draw(ctx, controller.node, 330, 1, 400);
    });
    assert.equal(installedWidget.computedHeight, 240);
    assert.equal(controller.node.properties.preferred_compact_height, 400);
    assert.equal(canvasHost.style.minHeight, "240px");
    assert.equal(canvasHost.style.height, "");
    assert.equal(primaryCanvas.style.height, "400px");

    // 5. User manually resizes back down (to 270px)
    controller.node.size = [330, 270];
    withLiteGraph({ vueNodesMode: true }, () => {
        controller.node.onResize();
        installedWidget.draw(ctx, controller.node, 330, 1, 270);
    });
    assert.equal(installedWidget.computedHeight, 240);
    assert.equal(controller.node.properties.preferred_compact_height, 270);
    assert.equal(canvasHost.style.minHeight, "240px");
    assert.equal(canvasHost.style.height, "");
    assert.equal(primaryCanvas.style.height, "270px");

    // 6. User attempts to resize smaller than minimum (150px) -> clamped to 240px
    controller.node.size = [330, 150];
    withLiteGraph({ vueNodesMode: true }, () => {
        controller.node.onResize();
    });
    assert.deepEqual(controller.node.size, [330, 240]);
    assert.equal(installedWidget.computedHeight, 240);

    // 7. Click toggle to expand back -> restores stored expanded height (560px)
    withLiteGraph({ vueNodesMode: true }, () => {
        controller.handleSectionHeaderClick("extraControlsHeader");
    });
    assert.equal(controller.collapsedSections.extraControls, false);
    assert.deepEqual(controller.node.size, [330, 560]);
    assert.equal(installedWidget.computedHeight, 560);

    // 8. Click toggle to minimize again -> restores stored compact height (240px)
    withLiteGraph({ vueNodesMode: true }, () => {
        controller.handleSectionHeaderClick("extraControlsHeader");
    });
    assert.equal(controller.collapsedSections.extraControls, true);
    assert.deepEqual(controller.node.size, [330, 240]);
    assert.equal(installedWidget.computedHeight, 240);

    // 9. If user resizes to 270px in compact mode, toggling expand and minimize restores 270px
    controller.node.size = [330, 270];
    withLiteGraph({ vueNodesMode: true }, () => {
        controller.node.onResize();
        controller.handleSectionHeaderClick("extraControlsHeader"); // expand
    });
    assert.deepEqual(controller.node.size, [330, 560]);
    withLiteGraph({ vueNodesMode: true }, () => {
        controller.handleSectionHeaderClick("extraControlsHeader"); // minimize
    });
    assert.deepEqual(controller.node.size, [330, 270]);

    // 10. If stored compact height is corrupted/too large (e.g. >= 560), toggle resets it to minHeight
    withLiteGraph({ vueNodesMode: true }, () => {
        controller.handleSectionHeaderClick("extraControlsHeader"); // expand
    });
    controller.node.properties.preferred_compact_height = 800;
    withLiteGraph({ vueNodesMode: true }, () => {
        controller.handleSectionHeaderClick("extraControlsHeader"); // collapse
    });
    assert.equal(controller.collapsedSections.extraControls, true);
    assert.deepEqual(controller.node.size, [330, 240]);
    assert.equal(installedWidget.computedHeight, 240);
    assert.equal(controller.node.properties.preferred_compact_height, undefined);
});


test("Nodes 2.0 resize coalesces redraws via requestAnimationFrame without synchronous redraw flood", () => {
    let drawCalls = 0;
    let dirtyCanvasCalls = 0;
    let scheduledRaf = null;
    let rafCallCount = 0;

    const previousRaf = globalThis.requestAnimationFrame;
    const previousApp = globalThis.app;
    globalThis.requestAnimationFrame = (callback) => {
        rafCallCount++;
        scheduledRaf = callback;
        return rafCallCount;
    };
    globalThis.app = {
        graph: {
            setDirtyCanvas() {
                dirtyCanvasCalls++;
            }
        }
    };

    try {
        let installedWidget;
        const controller = createLifecycleController({
            pos: [0, 0],
            size: [330, 560],
            min_size: [330, 200],
            addCustomWidget(widget) {
                installedWidget = widget;
                return widget;
            }
        });
        controller.app = globalThis.app;
        controller.controls = {};
        controller.calculateNeededHeight = () => 560;
        controller.bindVueCompatCanvasEvents = () => {};
        controller.updateVueCompatCanvasLayout = () => {};
        controller.drawInterface = () => {};
        controller.requestVueCompatWidgetDraw = () => {
            drawCalls++;
        };

        withLiteGraph({ vueNodesMode: true }, () => {
            controller.setupNode();
            controller.installVueNodesCompatibilityWidget();

            // Simulate rapid mouse movements during resize drag
            controller.node.size = [350, 560];
            controller.node.onResize();
            controller.node.size = [370, 560];
            controller.node.onResize();
            controller.node.size = [400, 560];
            controller.node.onResize();
        });

        // 1. Synchronous draw must not have been triggered 3 times
        assert.equal(drawCalls, 0);
        // 2. Only a single animation frame should be scheduled across all rapid events
        assert.equal(rafCallCount, 1);
        assert.equal(typeof scheduledRaf, "function");

        // 3. When the frame ticks, exactly one draw and dirty canvas occurs
        withLiteGraph({ vueNodesMode: true }, () => {
            scheduledRaf();
        });
        assert.equal(drawCalls, 1);
        assert.equal(dirtyCanvasCalls, 1);
        assert.equal(controller._vueCompatResizeRaf, null);

        // 4. Teardown cancels any pending resize RAF
        controller._vueCompatResizeRaf = 999;
        controller.teardownVueCompatCanvasLayout();
        assert.equal(controller._vueCompatResizeRaf, null);
    } finally {
        if (previousRaf === undefined) {
            delete globalThis.requestAnimationFrame;
        } else {
            globalThis.requestAnimationFrame = previousRaf;
        }
        if (previousApp === undefined) {
            delete globalThis.app;
        } else {
            globalThis.app = previousApp;
        }
    }
});


test("Vue canvas layout reuses cached layout and avoids redundant DOM queries and reflows", () => {
    const controller = createLifecycleController({ outputs: Array.from({ length: 3 }, () => ({})) });
    let queryCount = 0;
    const nodeElement = { style: { minWidth: "120px" } };
    const slotsElement = {
        style: {},
        querySelectorAll() {
            queryCount++;
            return [
                { style: {}, getBoundingClientRect: () => ({ left: 200, top: 10, width: 10, height: 10 }) },
                { style: {}, getBoundingClientRect: () => ({ left: 200, top: 30, width: 10, height: 10 }) },
                { style: {}, getBoundingClientRect: () => ({ left: 200, top: 50, width: 10, height: 10 }) }
            ];
        }
    };
    const bodyElement = { style: {} };
    const widgetsGrid = {
        style: {},
        previousElementSibling: slotsElement,
        parentElement: bodyElement,
        closest() {
            return nodeElement;
        }
    };
    const canvasElement = {
        clientWidth: 330,
        clientHeight: 200,
        parentElement: { style: {} },
        closest() {
            return widgetsGrid;
        },
        getBoundingClientRect() {
            return { left: 0, top: 0, width: 330, height: 200 };
        }
    };
    controller.ensureVueCompatHeaderControls = () => {};

    withLiteGraph({ vueNodesMode: true }, () => {
        // First layout update initializes and measures slots
        controller.updateVueCompatCanvasLayout(canvasElement);
        assert.equal(queryCount, 1);
        assert.equal(controller._vueCompatOutputSlotCenters?.length, 3);

        // Subsequent layout updates during live resize must not re-query or re-measure
        controller.updateVueCompatCanvasLayout(canvasElement);
        controller.updateVueCompatCanvasLayout(canvasElement);
        assert.equal(queryCount, 1);
    });
});


test("Vue canvas draw preparation queries ds.scale directly and avoids forced layout reads", () => {
    const controller = createLifecycleController({
        size: [330, 400],
        min_size: [330, 200]
    });
    controller.calculateNeededHeight = () => 400;
    let rectReads = 0;
    const canvasHost = { style: {} };
    const canvasElement = {
        parentElement: canvasHost,
        style: {},
        width: 330,
        height: 400,
        getBoundingClientRect() {
            rectReads++;
            return { width: 495, height: 600 };
        }
    };
    const ctx = {
        canvas: canvasElement,
        setTransform() {}
    };
    const previousApp = globalThis.app;
    globalThis.app = {
        canvas: {
            ds: {
                scale: 1.5
            }
        }
    };

    try {
        withLiteGraph({ vueNodesMode: true }, () => {
            const prepared = controller.prepareVueCompatCanvasDraw(ctx, 330, 400, { computedHeight: 400 });
            assert.equal(prepared.width, 330);
            assert.equal(prepared.height, 400);
            // getBoundingClientRect was bypassed in favor of in-memory app.canvas.ds.scale
            assert.equal(rectReads, 0);
        });
    } finally {
        if (previousApp === undefined) {
            delete globalThis.app;
        } else {
            globalThis.app = previousApp;
        }
    }
});


test("requestVueCompatWidgetDraw synchronizes both primary canvas and secondary surface when triggerDraw is present", () => {
    let installedWidget;
    let triggerDrawCalls = 0;
    let surfaceRedrawCalls = 0;
    let scheduledRaf = null;
    const controller = createLifecycleController({
        addCustomWidget(widget) {
            installedWidget = widget;
            return widget;
        }
    });
    controller.bindVueCompatCanvasEvents = () => {};
    controller.updateVueCompatCanvasLayout = () => {};
    controller.drawInterface = () => {};
    controller.installVueNodesCompatibilityWidget();

    // ComfyUI provides triggerDraw on custom widgets when side panel is open
    installedWidget.triggerDraw = () => {
        triggerDrawCalls++;
    };
    controller._vueCompatPrimarySurface = {
        canvasElement: { isConnected: true },
        redraw() {
            surfaceRedrawCalls++;
        }
    };

    const previousRaf = globalThis.requestAnimationFrame;
    globalThis.requestAnimationFrame = (callback) => {
        scheduledRaf = callback;
        return 1;
    };

    try {
        withLiteGraph({ vueNodesMode: true }, () => {
            controller.requestVueCompatWidgetDraw(false);
            assert.equal(triggerDrawCalls, 1);
            assert.equal(typeof scheduledRaf, "function");
            scheduledRaf();
            assert.equal(surfaceRedrawCalls, 1);
        });
    } finally {
        if (previousRaf === undefined) {
            delete globalThis.requestAnimationFrame;
        } else {
            globalThis.requestAnimationFrame = previousRaf;
        }
    }
});


test("Nodes 2.0 resize defers reactive node.properties writes until resize drag finishes", () => {
    const windowListeners = new Map();
    const mockWindow = {
        addEventListener(type, handler) {
            windowListeners.set(type, handler);
        },
        removeEventListener(type) {
            windowListeners.delete(type);
        }
    };
    const previousWindow = globalThis.window;
    globalThis.window = mockWindow;

    try {
        let propertyWrites = 0;
        const propertiesProxy = new Proxy({}, {
            set(target, prop, value) {
                propertyWrites++;
                target[prop] = value;
                return true;
            }
        });
        const controller = createLifecycleController({
            size: [330, 300],
            min_size: [330, 200],
            properties: propertiesProxy
        });
        controller.collapsedSections = { extraControls: true };
        controller.calculateNeededHeight = () => 200;
        controller.setupNode();

        withLiteGraph({ vueNodesMode: true }, () => {
            // Drag moves continuously across multiple frames
            controller.node.size = [330, 310];
            controller.node.onResize();
            controller.node.size = [330, 320];
            controller.node.onResize();
            controller.node.size = [330, 350];
            controller.node.onResize();
        });

        // While dragging is active, no writes have touched node.properties!
        assert.equal(propertyWrites, 0);
        assert.equal(controller._isUserResizing, true);
        assert.equal(controller.getStoredPreferredHeight(true), 350);

        // When drag finishes (pointerup fires on window)
        const pointerUp = windowListeners.get("pointerup");
        assert.equal(typeof pointerUp, "function");
        pointerUp();

        // Exactly ONE property write occurred at the end of the drag gesture!
        assert.equal(propertyWrites, 1);
        assert.equal(controller.node.properties.preferred_compact_height, 350);
        assert.equal(controller._isUserResizing, false);
    } finally {
        if (previousWindow === undefined) {
            delete globalThis.window;
        } else {
            globalThis.window = previousWindow;
        }
    }
});


test("widget.draw skips applyVueCompatAutoSize while user resize drag is active", () => {
    let autoSizeCalls = 0;
    let installedWidget;
    const controller = createLifecycleController({
        size: [330, 350],
        min_size: [330, 200],
        addCustomWidget(widget) {
            installedWidget = widget;
            return widget;
        }
    });
    controller.bindVueCompatCanvasEvents = () => {};
    controller.updateVueCompatCanvasLayout = () => {};
    controller.prepareVueCompatCanvasDraw = (ctx, w, h) => ({ ctx, width: w, height: h });
    controller.drawInterface = () => {};
    controller.applyVueCompatAutoSize = () => {
        autoSizeCalls++;
    };
    controller.installVueNodesCompatibilityWidget();

    const canvasElement = {
        closest(selector) {
            return selector === ".lg-node" ? { dataset: { nodeId: "5" } } : null;
        }
    };
    const ctx = {
        canvas: canvasElement,
        save() {},
        restore() {},
        translate() {}
    };

    withLiteGraph({ vueNodesMode: true }, () => {
        // While resizing is active:
        controller._isUserResizing = true;
        installedWidget.draw(ctx, controller.node, 330, 0, 350);
        assert.equal(autoSizeCalls, 0);

        // When resizing ends:
        controller._isUserResizing = false;
        installedWidget.draw(ctx, controller.node, 330, 0, 350);
        assert.equal(autoSizeCalls, 1);
    });
});


test("normalizeInputSlots preserves non-image widget slots and keeps the linked IMAGE slot", () => {
    const comboSlot = { name: "mode", localized_name: "mode", type: "COMBO", widget: { name: "mode" }, link: null };
    const staleImageSlot = { name: "input_image", type: "IMAGE", link: null };
    const linkedImageSlot = { name: "input_image", type: "IMAGE", link: 42 };
    const controller = createLifecycleController({
        inputs: [comboSlot, staleImageSlot, linkedImageSlot]
    });

    controller.applyCompactSlotLabels();

    assert.equal(controller.node.inputs.length, 2);
    assert.equal(controller.node.inputs[0], comboSlot);
    assert.equal(comboSlot.name, "mode");
    assert.equal(comboSlot.type, "COMBO");
    assert.equal(controller.node.inputs[1], linkedImageSlot);
    assert.equal(linkedImageSlot.name, "input_image");
    assert.equal(linkedImageSlot.type, "IMAGE");
    assert.equal(linkedImageSlot.label, "input_image");
    assert.equal(controller.node.getInputLabel(0), "mode");
    assert.equal(controller.node.getInputLabel(1), "input_image");

    controller.collapsedSections.extraControls = true;
    controller.applyCompactSlotLabels();

    assert.equal(comboSlot.name, "mode");
    assert.equal(linkedImageSlot.label, " ");
    assert.equal(controller.node.getInputLabel(0), "mode");
    assert.equal(controller.node.getInputLabel(1), " ");
});


test("normalizeInputSlots ignores corrupted COMBO slot named input_image when real IMAGE slot exists", () => {
    const corruptedComboSlot = { name: "input_image", localized_name: "input_image", type: "COMBO", widget: { name: "mode" }, link: null };
    const realImageSlot = { name: "image", type: "IMAGE", link: 77 };
    const controller = createLifecycleController({
        inputs: [corruptedComboSlot, realImageSlot]
    });

    controller.normalizeInputSlots();

    assert.equal(controller.node.inputs.length, 2);
    assert.equal(controller.node.inputs[0], corruptedComboSlot);
    assert.equal(corruptedComboSlot.type, "COMBO");
    assert.equal(controller.node.inputs[1], realImageSlot);
    assert.equal(realImageSlot.name, "input_image");
    assert.equal(realImageSlot.type, "IMAGE");
});


test("classic arrange guard neutralizes unconnected hidden widget slots while keeping input_image and connected slots intact", () => {
    const hiddenModeWidget = { name: "mode", type: "hidden", hidden: true, y: 0 };
    const hiddenWidthWidget = { name: "width", type: "hidden", hidden: true, y: 0 };
    const visibleWidget = { name: "visible_extra", type: "number", hidden: false, y: 40 };

    const modeSlot = {
        name: "mode",
        type: "COMBO",
        widget: { name: "mode" },
        isConnected: false,
        pos: [10, 10],
        boundingRect: [100, 200, 15, 20]
    };
    const connectedWidthSlot = {
        name: "width",
        type: "INT",
        widget: { name: "width" },
        isConnected: true,
        pos: [10, 10],
        boundingRect: [100, 200, 15, 20]
    };
    const visibleWidgetSlot = {
        name: "visible_extra",
        type: "INT",
        widget: { name: "visible_extra" },
        isConnected: false,
        pos: [10, 50],
        boundingRect: [100, 240, 15, 20]
    };
    const imageSlot = {
        name: "input_image",
        type: "IMAGE",
        isConnected: true,
        pos: [10, 14],
        boundingRect: [100, 204, 20, 20]
    };

    const controller = createLifecycleController({
        pos: [100, 200],
        widgets: [hiddenModeWidget, hiddenWidthWidget, visibleWidget],
        inputs: [modeSlot, connectedWidthSlot, visibleWidgetSlot, imageSlot],
        arrange() {
            // Mirror LiteGraph._arrangeWidgetInputSlots() placing hidden widgets at y = 0.
            modeSlot.pos = [10, 10];
            modeSlot.boundingRect = [100, 200, 15, 20];
            connectedWidthSlot.pos = [10, 10];
            connectedWidthSlot.boundingRect = [100, 200, 15, 20];
            visibleWidgetSlot.pos = [10, 50];
            visibleWidgetSlot.boundingRect = [100, 240, 15, 20];
            imageSlot.pos = [10, 14];
            imageSlot.boundingRect = [100, 204, 20, 20];
        }
    });

    controller.installHiddenWidgetSlotHitboxGuard();
    // Installing twice must stay idempotent.
    controller.installHiddenWidgetSlotHitboxGuard();

    withLiteGraph({ vueNodesMode: false }, () => {
        controller.node.arrange();

        assert.equal(modeSlot.boundingRect[2], 0);
        assert.equal(modeSlot.boundingRect[3], 0);
        assert.ok(modeSlot.pos[0] < -1000 && modeSlot.pos[1] < -1000);

        // Connected hidden widget slot, visible widget slot, and input_image stay untouched.
        assert.deepEqual(connectedWidthSlot.boundingRect, [100, 200, 15, 20]);
        assert.deepEqual(connectedWidthSlot.pos, [10, 10]);
        assert.deepEqual(visibleWidgetSlot.boundingRect, [100, 240, 15, 20]);
        assert.deepEqual(visibleWidgetSlot.pos, [10, 50]);
        assert.deepEqual(imageSlot.boundingRect, [100, 204, 20, 20]);
        assert.deepEqual(imageSlot.pos, [10, 14]);
        assert.equal(controller.node.inputs.length, 4);

        // When the hidden widget slot later becomes connected, arrange() restores it.
        modeSlot.isConnected = true;
        controller.node.arrange();
        assert.deepEqual(modeSlot.boundingRect, [100, 200, 15, 20]);
        assert.deepEqual(modeSlot.pos, [10, 10]);
    });

    // In Vue Nodes 2.0 mode, the guard leaves LiteGraph slot geometry alone.
    modeSlot.isConnected = false;
    withLiteGraph({ vueNodesMode: true }, () => {
        controller.node.arrange();
        assert.deepEqual(modeSlot.boundingRect, [100, 200, 15, 20]);
        assert.deepEqual(modeSlot.pos, [10, 10]);
    });
});


test("setupNode installs hidden widget hitbox guard and neutralizes slots immediately", () => {
    const modeWidget = { name: "mode", type: "combo", options: {} };
    const widthWidget = { name: "width", type: "number", options: {} };
    const heightWidget = { name: "height", type: "number", options: {} };
    const modeSlot = {
        name: "mode",
        type: "COMBO",
        widget: { name: "mode" },
        isConnected: false,
        pos: [10, 10],
        boundingRect: [100, 200, 15, 20]
    };
    const imageSlot = {
        name: "input_image",
        type: "IMAGE",
        isConnected: true,
        pos: [10, 14],
        boundingRect: [100, 204, 20, 20]
    };
    let arrangeCalls = 0;
    const controller = createLifecycleController({
        widgets: [modeWidget, widthWidget, heightWidget],
        inputs: [modeSlot, imageSlot],
        arrange() {
            arrangeCalls++;
            modeSlot.pos = [10, 10];
            modeSlot.boundingRect = [100, 200, 15, 20];
        }
    });
    controller.teardownLivePreviewWatcher = () => {};

    withLiteGraph({ vueNodesMode: false }, () => {
        controller.setupNode();

        assert.equal(modeWidget.hidden, true);
        assert.equal(modeSlot.boundingRect[2], 0);
        assert.equal(modeSlot.boundingRect[3], 0);
        assert.ok(modeSlot.pos[0] < -1000 && modeSlot.pos[1] < -1000);
        assert.deepEqual(imageSlot.boundingRect, [100, 204, 20, 20]);

        // Connection change invokes wrapped arrange() and keeps modeSlot suppressed.
        controller.node.onConnectionsChange();
        assert.equal(arrangeCalls, 1);
        assert.equal(modeSlot.boundingRect[2], 0);
        assert.equal(modeSlot.boundingRect[3], 0);
    });
});


test("suppressHiddenWidgetInputSlotHitboxes uses node.isInputConnected when input.isConnected is absent", () => {
    const modeWidget = { name: "mode", type: "hidden", hidden: true };
    const modeSlot = {
        name: "mode",
        type: "COMBO",
        widget: { name: "mode" },
        pos: [10, 10],
        boundingRect: [100, 200, 15, 20]
    };
    const connectedFlags = [true];
    const controller = createLifecycleController({
        widgets: [modeWidget],
        inputs: [modeSlot],
        isInputConnected(index) {
            return connectedFlags[index] === true;
        }
    });

    withLiteGraph({ vueNodesMode: false }, () => {
        assert.equal(controller.suppressHiddenWidgetInputSlotHitboxes(), 0);
        assert.deepEqual(modeSlot.boundingRect, [100, 200, 15, 20]);

        connectedFlags[0] = false;
        assert.equal(controller.suppressHiddenWidgetInputSlotHitboxes(), 1);
        assert.equal(modeSlot.boundingRect[2], 0);
        assert.equal(modeSlot.boundingRect[3], 0);
    });
});


test("node.computeSize avoids LiteGraph widgetPadding inflation in Nodes 2.0 while delegating in Classic and collapsed modes", () => {
    const controller = createLifecycleController({
        size: [330, 715],
        min_size: [330, 200],
        computeSize(out) {
            // Simulate LiteGraph adding widgetPadding (104px) to computeLayoutSize().minWidth (330px).
            const target = out || [0, 0];
            target[0] = 434;
            target[1] = 715;
            return target;
        }
    });
    controller.calculateNeededHeight = () => 715;
    controller.setupNode();

    withLiteGraph({ vueNodesMode: true }, () => {
        assert.deepEqual(controller.node.computeSize(), [330, 715]);

        const out = [0, 0];
        const returned = controller.node.computeSize(out);
        assert.equal(returned, out);
        assert.deepEqual(out, [330, 715]);

        // Compact mode returns compact minimum height.
        controller.collapsedSections.extraControls = true;
        controller.calculateNeededHeight = () => 240;
        assert.deepEqual(controller.node.computeSize(), [330, 240]);

        // Collapsed nodes still delegate to LiteGraph's computeSize.
        controller.node.flags.collapsed = true;
        assert.deepEqual(controller.node.computeSize(), [434, 715]);
    });

    controller.node.flags.collapsed = false;
    withLiteGraph({ vueNodesMode: false }, () => {
        assert.deepEqual(controller.node.computeSize(), [434, 715]);
    });
});


test("updateVueCompatOutputSlotCenters uses rendered canvas scale instead of double-dividing by ds.scale", () => {
    const previousApp = globalThis.app;
    globalThis.app = { canvas: { ds: { scale: 1.21 } } };
    try {
        const controller = createLifecycleController({
            size: [330, 715],
            outputs: Array.from({ length: 5 }, () => ({}))
        });
        const canvasElement = {
            clientWidth: 330,
            clientHeight: 715,
            getBoundingClientRect() {
                // Canvas DOM is currently unscaled (715px == clientHeight 715) even though ds.scale is 1.21.
                return { left: 100, top: 200, width: 330, height: 715 };
            }
        };
        const createDot = (left, centerY) => ({
            getBoundingClientRect() {
                return { left, top: centerY - 5, width: 10, height: 10 };
            }
        });
        const slotDots = [
            createDot(95, 206),
            createDot(425, 206),
            createDot(425, 226),
            createDot(425, 246),
            createDot(425, 266),
            createDot(425, 286)
        ];

        controller.updateVueCompatOutputSlotCenters(canvasElement, slotDots);

        assert.deepEqual(controller._vueCompatOutputSlotCenters, [6, 26, 46, 66, 86]);
    } finally {
        if (previousApp === undefined) {
            delete globalThis.app;
        } else {
            globalThis.app = previousApp;
        }
    }
});


test("widget.draw measures Vue output slots after prepareVueCompatCanvasDraw and classic draw tears down stale Vue layout", () => {
    const callOrder = [];
    let installedWidget;
    const nodeElement = { dataset: { nodeId: "5" }, style: { minWidth: "120px" } };
    const slotDots = [
        { style: {}, getBoundingClientRect: () => ({ left: 325, top: 201, width: 10, height: 10 }) },
        { style: {}, getBoundingClientRect: () => ({ left: 325, top: 221, width: 10, height: 10 }) }
    ];
    const slotsElement = {
        style: {},
        querySelectorAll() {
            callOrder.push("measure-slots");
            return slotDots;
        }
    };
    const bodyElement = { style: {} };
    const widgetsGrid = {
        style: {},
        previousElementSibling: slotsElement,
        parentElement: bodyElement,
        closest(selector) {
            return selector === ".lg-node" ? nodeElement : null;
        }
    };
    const canvasHost = { clientWidth: 330, clientHeight: 715, style: {} };
    const canvasElement = {
        clientWidth: 330,
        clientHeight: 715,
        width: 330,
        height: 715,
        parentElement: canvasHost,
        style: {},
        closest(selector) {
            if (selector === ".lg-node") return nodeElement;
            if (selector === '[data-testid="node-widgets"]') return widgetsGrid;
            return null;
        },
        getBoundingClientRect() {
            return { left: 0, top: 200, width: 330, height: 715 };
        }
    };
    const ctx = {
        canvas: canvasElement,
        save() {},
        restore() {},
        translate() {},
        setTransform() {}
    };

    const controller = createLifecycleController({
        size: [330, 715],
        min_size: [330, 200],
        outputs: [{}, {}],
        addCustomWidget(widget) {
            installedWidget = widget;
            return widget;
        }
    });
    controller.calculateNeededHeight = () => 715;
    controller.bindVueCompatCanvasEvents = () => {};
    controller.ensureVueCompatHeaderControls = () => {};
    const origPrepare = controller.prepareVueCompatCanvasDraw.bind(controller);
    controller.prepareVueCompatCanvasDraw = (...args) => {
        callOrder.push("prepare-draw");
        return origPrepare(...args);
    };
    controller.drawInterface = () => {
        callOrder.push("draw-interface");
    };
    controller.setupNode();
    controller.installVueNodesCompatibilityWidget();

    withLiteGraph({ vueNodesMode: true }, () => {
        installedWidget.draw(ctx, controller.node, 330, 1, 715);
    });

    assert.deepEqual(callOrder, ["prepare-draw", "measure-slots", "draw-interface"]);
    assert.deepEqual(controller._vueCompatOutputSlotCenters, [6, 26]);
    assert.equal(nodeElement.style.minWidth, "330px");

    // Switching back to Classic mode clears stale Vue layout and cached output slot centers.
    withLiteGraph({ vueNodesMode: false }, () => {
        controller.node.onDrawForeground(ctx);
    });
    assert.equal(controller._vueCompatLayout, null);
    assert.equal(controller._vueCompatOutputSlotCenters, null);
    assert.equal(nodeElement.style.minWidth, "120px");
});



