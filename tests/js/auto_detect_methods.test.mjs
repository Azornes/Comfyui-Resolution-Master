import assert from "node:assert/strict";
import test from "node:test";

import { STALE_CALCULATION } from "../../js/calculations/calculation_request.js";
import { autoDetectMethods } from "../../js/auto_detect/auto_detect_methods.js";


function createController(sourceNode = null) {
    const schedules = [];
    const requests = [];
    const appliedResults = [];
    const dimensionsSetLocally = [];
    let canvasUpdates = 0;

    const node = {
        id: 7,
        inputs: [{ link: sourceNode ? 1 : null }],
        properties: {
            autoDetect: true,
            autoDetectSource: "backend",
            autoDetectWidth: 0,
            autoDetectHeight: 0
        }
    };
    const controller = {
        node,
        app: {
            graph: {
                links: sourceNode ? { 1: { origin_id: 9 } } : {},
                getNodeById: id => id === 9 ? sourceNode : null
            }
        },
        detectedDimensions: null,
        lastBackendDimensionsTimestamp: null,
        lastLivePreviewChangeAtMs: null,
        awaitingLivePreviewUntilMs: null,
        autoDetectStartedAtMs: 1_000,
        watchedLivePreviewWidgets: new Set(),
        widthWidget: { value: 512 },
        heightWidget: { value: 512 },
        autoDetectSourceWidget: { value: "backend" },
        autoDetectWidthWidget: { value: 0 },
        autoDetectHeightWidget: { value: 0 }
    };
    Object.assign(controller, autoDetectMethods);

    controller.refreshLivePreviewWatcher = () => {};
    controller.scheduleAutoDetectCheck = delay => schedules.push(delay);
    controller.getBackendDetectedDimensions = async () => null;
    controller.requestBackendCalculation = async (action, payload) => {
        requests.push({ action, payload });
        return { ok: true, width: payload.width, height: payload.height, rescale_factor: 1 };
    };
    controller.applyBackendCalculationResult = result => { appliedResults.push(result); return true; };
    controller.setDimensions = (width, height) => dimensionsSetLocally.push({ width, height });
    controller.requestCanvasUpdate = () => {
        canvasUpdates += 1;
    };

    return {
        controller,
        schedules,
        requests,
        appliedResults,
        dimensionsSetLocally,
        get canvasUpdates() {
            return canvasUpdates;
        }
    };
}


test("fresh backend dimensions correct a different frontend preview", async () => {
    const sourceNode = {
        id: 9,
        imgs: [{ naturalWidth: 640, naturalHeight: 480, src: "preview-a.png" }],
        widgets: []
    };
    const state = createController(sourceNode);
    state.controller.getBackendDetectedDimensions = async () => ({
        width: 800,
        height: 600,
        source: "backend",
        timestamp: 2,
        signature: "backend:7:2:800x600"
    });

    await state.controller.checkForImageDimensions();

    assert.deepEqual(state.requests, [{
        action: "auto_detect",
        payload: { width: 800, height: 600 }
    }]);
    assert.equal(state.controller.node.properties.autoDetectSource, "backend");
    assert.equal(state.controller.node.properties.autoDetectWidth, 800);
    assert.equal(state.controller.node.properties.autoDetectHeight, 600);
    assert.equal(state.appliedResults.length, 1);
});


test("stale backend cache is ignored after a frontend source change", async () => {
    const sourceNode = { id: 9, imgs: [], widgets: [] };
    const state = createController(sourceNode);
    state.controller.lastLivePreviewChangeAtMs = 5_000;
    state.controller.getBackendDetectedDimensions = async () => ({
        width: 320,
        height: 240,
        source: "backend",
        timestamp: 4,
        signature: "backend:7:4:320x240"
    });

    await state.controller.checkForImageDimensions();

    assert.equal(state.requests.length, 0);
    assert.equal(state.controller.detectedDimensions, null);
    assert.deepEqual(state.schedules, [1_000]);
});


test("overlapping dimension checks are serialized and schedule one follow-up", {timeout: 2000}, async () => {
    const sourceNode = { id: 9, imgs: [], widgets: [] };
    const state = createController(sourceNode);
    let resolveBackend;
    let backendCalls = 0;
    state.controller.getBackendDetectedDimensions = () => {
        backendCalls += 1;
        return new Promise(resolve => {
            resolveBackend = resolve;
        });
    };

    const firstCheck = state.controller.checkForImageDimensions();
    await Promise.resolve();
    await state.controller.checkForImageDimensions();

    assert.equal(backendCalls, 1);
    assert.equal(state.controller._pendingDimensionCheck, true);

    resolveBackend(null);
    await firstCheck;

    assert.equal(state.controller._isCheckingDimensions, false);
    assert.equal(state.controller._pendingDimensionCheck, false);
    assert.deepEqual(state.schedules, [0]);
});


test("empty Local Image Gallery selection suppresses backend fallback", async () => {
    const sourceNode = {
        id: 9,
        type: "LocalImageGallery",
        properties: { selected_image: "none" },
        widgets: []
    };
    const state = createController(sourceNode);
    let backendCalls = 0;
    state.controller.getBackendDetectedDimensions = async () => {
        backendCalls += 1;
        return null;
    };

    await state.controller.checkForImageDimensions();

    assert.equal(backendCalls, 0);
    assert.equal(state.controller.node.properties.autoDetectSource, "frontend-empty");
    assert.equal(state.controller.node.properties.autoDetectWidth, 0);
    assert.equal(state.controller.node.properties.autoDetectHeight, 0);
    assert.equal(state.requests.length, 0);
});


test("saved detected dimensions are restored without recalculating the workflow", async () => {
    const sourceNode = {
        id: 9,
        imgs: [{ naturalWidth: 640, naturalHeight: 480, src: "saved-preview.png" }],
        widgets: []
    };
    const state = createController(sourceNode);
    state.controller.node.properties.autoDetectSource = "frontend";
    state.controller.node.properties.autoDetectWidth = 640;
    state.controller.node.properties.autoDetectHeight = 480;

    await state.controller.checkForImageDimensions();

    assert.equal(state.requests.length, 0);
    assert.equal(state.controller.detectedDimensions.width, 640);
    assert.equal(state.controller.detectedDimensions.height, 480);
    assert.equal(state.controller.node.properties.autoDetectSource, "frontend");
    assert.equal(state.canvasUpdates, 1);
});


test("loading a workflow preserves saved output even when technical detected dimensions are stale", async () => {
    const sourceNode = {
        id: 9,
        imgs: [{ naturalWidth: 640, naturalHeight: 480, src: "workflow-preview.png" }],
        widgets: []
    };
    const state = createController(sourceNode);
    state.controller.node.properties.autoDetectWidth = 320;
    state.controller.node.properties.autoDetectHeight = 240;
    state.controller.widthWidget.value = 1024;
    state.controller.heightWidget.value = 768;
    state.controller.prepareAutoDetectWorkflowRestore();

    await state.controller.checkForImageDimensions();

    assert.equal(state.requests.length, 0);
    assert.equal(state.controller.widthWidget.value, 1024);
    assert.equal(state.controller.heightWidget.value, 768);
    assert.equal(state.controller.node.properties.autoDetectWidth, 640);
    assert.equal(state.controller.node.properties.autoDetectHeight, 480);
    assert.equal(state.controller.autoDetectWorkflowRestorePending, false);
    assert.deepEqual(state.controller.restoredAutoDetectDimensions, {
        width: 640,
        height: 480
    });
});


test("restored output settings survive same-size signature and source changes", async () => {
    const preview = {
        naturalWidth: 640,
        naturalHeight: 480,
        src: "saved-preview.png"
    };
    const sourceNode = {
        id: 9,
        imgs: [preview],
        widgets: []
    };
    const state = createController(sourceNode);
    state.controller.node.properties.autoDetectWidth = 640;
    state.controller.node.properties.autoDetectHeight = 480;

    await state.controller.checkForImageDimensions();
    preview.src = "reloaded-preview.png";
    await state.controller.checkForImageDimensions();

    assert.equal(state.requests.length, 0);
    assert.equal(state.controller.detectedDimensions.width, 640);
    assert.equal(state.controller.detectedDimensions.height, 480);
    assert.match(state.controller.detectedDimensions.signature, /reloaded-preview\.png/);

    sourceNode.imgs = [];
    state.controller.getBackendDetectedDimensions = async () => ({
        width: 640,
        height: 480,
        source: "backend",
        timestamp: 2,
        signature: "backend:7:2:640x480"
    });
    await state.controller.checkForImageDimensions();

    assert.equal(state.requests.length, 0);
    assert.equal(state.controller.node.properties.autoDetectSource, "backend");

    state.controller.getBackendDetectedDimensions = async () => ({
        width: 800,
        height: 600,
        source: "backend",
        timestamp: 3,
        signature: "backend:7:3:800x600"
    });
    await state.controller.checkForImageDimensions();

    assert.deepEqual(state.requests, [{
        action: "auto_detect",
        payload: { width: 800, height: 600 }
    }]);
    assert.equal(state.controller.restoredAutoDetectDimensions, null);
});


test("async source widget callbacks notify watchers and are restored on teardown", async () => {
    const state = createController();
    const originalCallback = async value => `loaded:${value}`;
    const widget = { name: "image", value: "a.png", callback: originalCallback };

    state.controller.attachLivePreviewWidgetWatchers({ widgets: [widget] });
    const result = await widget.callback("b.png");

    assert.equal(result, "loaded:b.png");
    assert.equal(state.schedules[0], 0);
    assert.equal(state.controller._detectionRevision, 1);
    assert.ok(state.controller.isAwaitingLivePreview());
    assert.notEqual(widget.callback, originalCallback);

    state.controller.detachLivePreviewWidgetWatchers();

    assert.equal(widget.callback, originalCallback);
    assert.equal(state.controller.watchedLivePreviewWidgets.size, 0);
});

test("disabling auto detect while a calculation is in flight discards its result", {timeout: 2000}, async () => {
    const state = createController({id:9, imgs:[{naturalWidth:640,naturalHeight:480,src:"image.png"}],widgets:[]});
    const c=state.controller;
    let finish, started;
    const ready=new Promise(resolve=>{started=resolve;});
    c.requestBackendCalculation=()=>{started(); return new Promise(resolve=>{finish=resolve;});};
    const pending=c.checkForImageDimensions();
    await ready;
    c.node.properties.autoDetect=false;
    c.stopAutoDetect();
    finish({ok:true,width:640,height:480,rescale_factor:1});
    await pending;
    assert.equal(state.appliedResults.length,0);
    assert.equal(state.dimensionsSetLocally.length,0);
});

test("source resolution uses the node's graph and native input API", () => {
    const c=createController().controller;
    const source={id:99};
    c.node.inputs=[{name:"model",type:"MODEL",link:44},{name:"input_image",type:"IMAGE",link:null}];
    c.node.graph={};
    c.node.getInputNode=index=>{assert.equal(index,1);return source;};
    assert.equal(c.getConnectedSourceNode(),source);
});

test("only committed frontend automation acknowledges matching tensor dimensions", {timeout:2000}, async () => {
    for (const outcome of [null, STALE_CALCULATION, {ok:true,width:1600,height:1200,rescale_factor:2}]) {
        const state=createController({id:9,imgs:[{naturalWidth:800,naturalHeight:600,src:"source.png"}],widgets:[]});
        const c=state.controller;
        let finish, started, count=0;
        const ready=new Promise(resolve=>{started=resolve;});
        c.requestBackendCalculation=()=>{count++;started();return new Promise(resolve=>{finish=resolve;});};
        const pending=c.checkForImageDimensions();
        await ready;
        assert.equal(c.autoDetectSourceWidget.value,"backend");
        assert.deepEqual([c.autoDetectWidthWidget.value,c.autoDetectHeightWidget.value],[800,600]);
        finish(outcome);await pending;
        assert.equal(c.autoDetectSourceWidget.value,outcome && outcome!==STALE_CALCULATION?"frontend":"backend");
        assert.equal(state.appliedResults.length,outcome && outcome!==STALE_CALCULATION?1:0);
        assert.equal(state.dimensionsSetLocally.length,outcome===null?1:0);
        await c.checkForImageDimensions();
        assert.equal(count,1,"unchanged source must not loop or silently acknowledge a failed result");
        assert.equal(c.autoDetectSourceWidget.value,outcome && outcome!==STALE_CALCULATION?"frontend":"backend");
    }
});

test("rejected dimension commit never acknowledges frontend automation", async () => {
    const c=createController({id:9,imgs:[{naturalWidth:800,naturalHeight:600,src:"source.png"}],widgets:[]}).controller;
    c.applyBackendCalculationResult=()=>false;
    await c.checkForImageDimensions();
    assert.equal(c.autoDetectSourceWidget.value,"backend");
});

test("restoring output cannot promote an unacknowledged frontend observation", async () => {
    const source={id:9,imgs:[{naturalWidth:800,naturalHeight:600,src:"source.png"}],widgets:[]};
    for (const [marker,width,height] of [["backend",800,600],["backend",512,512],[undefined,512,512],["frontend",1600,1200]]) {
        for (const configure of [false,true]) {
            const state=createController(source), c=state.controller;
            Object.assign(c.node.properties,{autoDetectSource:marker,autoDetectWidth:800,autoDetectHeight:600});
            c.widthWidget.value=width;c.heightWidget.value=height;
            if(configure)c.prepareAutoDetectWorkflowRestore();
            await c.checkForImageDimensions();
            await c.checkForImageDimensions();
            assert.equal(c.autoDetectSourceWidget.value,marker==="frontend"?"frontend":"backend");
            assert.deepEqual([c.widthWidget.value,c.heightWidget.value],[width,height]);
            assert.equal(state.requests.length,0);
        }
    }
});

test("saved frontend acknowledgment is not transferred to different raw dimensions", async () => {
    const state=createController({id:9,imgs:[{naturalWidth:800,naturalHeight:600,src:"changed.png"}],widgets:[]});
    const c=state.controller;
    Object.assign(c.node.properties,{autoDetectSource:"frontend",autoDetectWidth:640,autoDetectHeight:480});
    c.prepareAutoDetectWorkflowRestore();
    await c.checkForImageDimensions();
    assert.equal(c.autoDetectSourceWidget.value,"backend");
    assert.equal(state.requests.length,0);
});
