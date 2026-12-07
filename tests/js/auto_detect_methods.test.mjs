import assert from "node:assert/strict";
import test from "node:test";

import { STALE_CALCULATION } from "../../js/calculations/calculation_request.js";
import { autoDetectMethods } from "../../js/auto_detect/auto_detect_methods.js";
import { localImageGalleryDetector } from "../../js/auto_detect/source_detectors/local_image_gallery_detector.js";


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
    assert.deepEqual(state.schedules, [0,0]);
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

test("restored acknowledgment survives missing previews, matching cache and another save/reload", async () => {
    const preview={naturalWidth:800,naturalHeight:600,src:"saved.png"};
    const cache={width:800,height:600,source:"backend",timestamp:2,signature:"backend:7:2:800x600"};
    for (const marker of ["frontend","backend",undefined]) {
        for (const configure of [false,true]) {
            const source={id:9,imgs:[],widgets:[]};
            const state=createController(source), c=state.controller;
            Object.assign(c.node.properties,{autoDetectSource:marker,autoDetectWidth:800,autoDetectHeight:600});
            c.autoDetectSourceWidget.value=marker;
            c.autoDetectWidthWidget.value=800;c.autoDetectHeightWidget.value=600;
            c.widthWidget.value=1024;c.heightWidget.value=768;
            if(configure)c.prepareAutoDetectWorkflowRestore();
            const expected=marker==="frontend"?"frontend":"backend";
            // During an actual reload, the confirmed preview may not exist yet.
            await c.checkForImageDimensions();
            assert.equal(c.autoDetectSourceWidget.value,expected);
            if(marker==="frontend"){
                assert.deepEqual([c.autoDetectWidthWidget.value,c.autoDetectHeightWidget.value],[800,600]);
            }
            // Backend/legacy without a configure boundary need not preserve an
            // unavailable source; establish the ordinary restore context here.
            if(!configure && marker!=="frontend")c.prepareAutoDetectWorkflowRestore();
            c.getBackendDetectedDimensions=async()=>cache;
            await c.checkForImageDimensions();
            assert.equal(c.detectedDimensions.source,"backend");
            assert.equal(c.autoDetectSourceWidget.value,expected);
            assert.equal(state.requests.length,0);
            // Serialize while no preview is available and restore the actual widget values.
            const loaded=createController(source), next=loaded.controller;
            Object.assign(next.node.properties,{autoDetectSource:c.autoDetectSourceWidget.value,
                autoDetectWidth:c.autoDetectWidthWidget.value,autoDetectHeight:c.autoDetectHeightWidget.value});
            next.widthWidget.value=c.widthWidget.value;next.heightWidget.value=c.heightWidget.value;
            next.prepareAutoDetectWorkflowRestore();
            next.getBackendDetectedDimensions=async()=>cache;
            await next.checkForImageDimensions();
            assert.equal(next.autoDetectSourceWidget.value,expected);
            source.imgs=[preview];next.getBackendDetectedDimensions=async()=>null;
            await next.checkForImageDimensions();
            assert.equal(next.autoDetectSourceWidget.value,expected);
            assert.equal(next.detectedDimensions.source,"frontend");
            source.imgs=[];
            await next.checkForImageDimensions();
            assert.equal(next.autoDetectSourceWidget.value,expected);
            source.imgs=[{...preview,src:"returned.png"}];
            await next.checkForImageDimensions();
            assert.equal(next.autoDetectSourceWidget.value,expected);
            assert.deepEqual([next.widthWidget.value,next.heightWidget.value],[1024,768]);
            assert.equal(loaded.requests.length,0);
        }
    }
});

test("restored acknowledgment is invalidated on changed dimensions, disconnect, empty source or new configure", async () => {
    for(const transition of ["different","disconnect","empty","configure"]){
        const source={id:9,imgs:[{naturalWidth:800,naturalHeight:600,src:"saved.png"}],widgets:[]};
        const state=createController(source),c=state.controller;
        Object.assign(c.node.properties,{autoDetectSource:"frontend",autoDetectWidth:800,autoDetectHeight:600});
        c.prepareAutoDetectWorkflowRestore();
        await c.checkForImageDimensions();
        assert.equal(c.autoDetectSourceWidget.value,"frontend");
        if(transition==="different"){
            source.imgs=[{naturalWidth:640,naturalHeight:480,src:"different.png"}];
            c.requestBackendCalculation=async()=>null;
        }else if(transition==="disconnect"){
            c.node.inputs[0].link=null;
        }else if(transition==="empty"){
            source.type="LocalImageGallery";source.properties={selected_image:"none"};source.imgs=[];
        }else{
            Object.assign(c.node.properties,{autoDetectSource:"backend",autoDetectWidth:800,autoDetectHeight:600});
            c.prepareAutoDetectWorkflowRestore();
        }
        await c.checkForImageDimensions();
        assert.equal(c.autoDetectSourceWidget.value,transition==="empty"?"frontend-empty":"backend");
        if(transition!=="configure")assert.equal(c.restoredAutoDetectDimensions,null);
        assert.equal(c.node.properties.autoDetectSource,c.autoDetectSourceWidget.value);
    }
});

test("configure invalidates a pending observation from the previous workflow", async () => {
    const state=createController({id:9,imgs:[],widgets:[]}),c=state.controller;
    let finish;
    c.getBackendDetectedDimensions=()=>new Promise(resolve=>{finish=resolve;});
    const old=c.checkForImageDimensions();
    await Promise.resolve();
    Object.assign(c.node.properties,{autoDetectSource:"frontend",autoDetectWidth:800,autoDetectHeight:600});
    c.prepareAutoDetectWorkflowRestore();
    finish({width:640,height:480,source:"backend",timestamp:2,signature:"old"});
    await old;
    assert.equal(c.node.properties.autoDetectSource,"frontend");
    assert.equal(c.autoDetectWorkflowRestorePending,true);
    assert.equal(state.requests.length,0);
    c.getBackendDetectedDimensions=async()=>({width:800,height:600,source:"backend",timestamp:3,signature:"new"});
    await c.checkForImageDimensions();
    assert.equal(c.autoDetectSourceWidget.value,"frontend");
    assert.equal(state.requests.length,0);
});

test("only a current observation advances the backend timestamp", async t => {
    const {controller:c}=createController({id:9,imgs:[],widgets:[]});
    c.getBackendDetectedDimensions=autoDetectMethods.getBackendDetectedDimensions;
    let finish;
    t.mock.method(globalThis,"fetch",()=>new Promise(resolve=>{finish=resolve;}));
    c.lastBackendDimensionsTimestamp=1;
    const pending=c.checkForImageDimensions();
    c.prepareAutoDetectWorkflowRestore();
    finish({ok:true,json:async()=>({found:true,width:640,height:480,timestamp:2})});
    await pending;
    assert.equal(c.lastBackendDimensionsTimestamp,1);
    const current=c.checkForImageDimensions();
    finish({ok:true,json:async()=>({found:true,width:800,height:600,timestamp:3})});
    await current;
    assert.equal(c.lastBackendDimensionsTimestamp,3);
});

test("gallery selection work is cancelled on watcher detach, including same-element reattach", async () => {
    const listeners=new Map();
    const element={
        addEventListener(name,fn){listeners.set(name,fn);},
        removeEventListener(name){listeners.delete(name);}
    };
    const source={type:"LocalImageGallery",_gallery:{elements:{viewport:element}}};
    const calls=[];
    const c={markLivePreviewPending(){calls.push("pending");},scheduleAutoDetectCheck(){calls.push("schedule");}};
    localImageGalleryDetector.attachWatcher(c,source);
    listeners.get("click")();
    assert.deepEqual(calls,["pending"]);
    localImageGalleryDetector.detachWatcher(c);
    localImageGalleryDetector.attachWatcher(c,source);
    await new Promise(resolve=>setTimeout(resolve,0));
    assert.deepEqual(calls,["pending"]);
    listeners.get("click")();
    listeners.get("change")();
    assert.deepEqual(calls,["pending","pending"]);
    await new Promise(resolve=>setTimeout(resolve,0));
    assert.deepEqual(calls,["pending","pending","schedule"]);
    localImageGalleryDetector.detachWatcher(c);
    assert.equal(listeners.size,0);
});

test("late widget completion does not notify detached or newly attached subscribers", async () => {
    const first=createController(),second=createController();
    let finish;
    const original=()=>new Promise(resolve=>{finish=resolve;});
    const widget={name:"image",value:"a.png",callback:original};
    const source={widgets:[widget]};
    first.controller.attachLivePreviewWidgetWatchers(source);
    const pending=widget.callback();
    assert.deepEqual(first.schedules,[0]);
    first.controller.detachLivePreviewWidgetWatchers();
    first.controller.attachLivePreviewWidgetWatchers(source);
    second.controller.attachLivePreviewWidgetWatchers(source);
    finish("old");
    assert.equal(await pending,"old");
    assert.deepEqual(first.schedules,[0]);
    assert.deepEqual(second.schedules,[]);
    const current=widget.callback();
    finish("new");
    assert.equal(await current,"new");
    assert.deepEqual(first.schedules,[0,0,0]);
    assert.deepEqual(second.schedules,[0,0]);
    first.controller.detachLivePreviewWidgetWatchers();
    assert.notEqual(widget.callback,original);
    second.controller.detachLivePreviewWidgetWatchers();
    assert.equal(widget.callback,original);
});

test("foreign callback wrapping preserves both controllers and notifies each only once",async()=>{
    const first=createController(),second=createController();
    const calls=[];
    const original=function(value){calls.push([this,value]);return value;};
    const widget={name:"image",value:"a.png",callback:original};
    const source={widgets:[widget]};
    first.controller.attachLivePreviewWidgetWatchers(source);
    second.controller.attachLivePreviewWidgetWatchers(source);
    const inner=widget.callback;
    const foreign=function(...args){return inner.apply(this,args);};
    widget.callback=foreign;
    first.controller.attachLivePreviewWidgetWatchers(source);
    second.controller.attachLivePreviewWidgetWatchers(source);
    assert.equal(widget.callback("b.png"),"b.png");
    assert.equal(calls.length,1);
    assert.equal(calls[0][0],widget);
    assert.deepEqual(first.schedules,[0]);
    assert.deepEqual(second.schedules,[0]);
    first.controller.detachLivePreviewWidgetWatchers();
    second.controller.detachLivePreviewWidgetWatchers();
    assert.equal(widget.callback,foreign);
    widget.callback("c.png");
    assert.equal(calls.length,2);
    assert.deepEqual(first.schedules,[0]);
    assert.deepEqual(second.schedules,[0]);
    first.controller.attachLivePreviewWidgetWatchers(source);
    widget.callback("d.png");
    assert.deepEqual(first.schedules,[0,0]);
    first.controller.detachLivePreviewWidgetWatchers();
    assert.equal(widget.callback,foreign);
});

test("backend corrections require a real timestamp from the current detection session",async()=>{
    const source={id:9,imgs:[{naturalWidth:640,naturalHeight:480,src:"preview.png"}],widgets:[]};
    for(const previous of [null,1]){
        const state=createController(source),c=state.controller;
        c.autoDetectStartedAtMs=5000;
        c.lastBackendDimensionsTimestamp=previous;
        c.getBackendDetectedDimensions=async()=>({width:800,height:600,source:"backend",timestamp:2,signature:"old"});
        await c.checkForImageDimensions();
        assert.equal(c.detectedDimensions.source,"frontend");
        assert.deepEqual(state.requests[0].payload,{width:640,height:480});
        c.getBackendDetectedDimensions=async()=>({width:800,height:600,source:"backend",timestamp:6,signature:"fresh"});
        await c.checkForImageDimensions();
        assert.equal(c.detectedDimensions.source,"backend");
        assert.deepEqual(state.requests.at(-1).payload,{width:800,height:600});
    }
});
test("missing cache timestamp remains unknown instead of becoming epoch zero",async t=>{
    const {controller:c}=createController();
    t.mock.method(globalThis,"fetch",async()=>({ok:true,json:async()=>({found:true,width:640,height:480,timestamp:null})}));
    const result=await autoDetectMethods.getBackendDetectedDimensions.call(c);
    assert.equal(result.timestamp,null);
    assert.match(result.signature,/no-ts/);
    c.lastLivePreviewChangeAtMs=0;
    assert.equal(c.isBackendCacheStaleForLivePreviewChange(result),true);
});

test("a backend correction stays stable across polls of the same preview and cache",async()=>{
    const source={id:9,imgs:[{naturalWidth:640,naturalHeight:480,src:"preview-a.png"}],widgets:[]};
    const state=createController(source),c=state.controller;
    c.getBackendDetectedDimensions=async()=>({width:800,height:600,source:"backend",timestamp:2,signature:"cache-2"});
    await c.checkForImageDimensions();
    assert.equal(c.detectedDimensions.source,"backend");
    await c.checkForImageDimensions();
    await c.checkForImageDimensions();
    assert.equal(c.detectedDimensions.source,"backend");
    assert.equal(state.requests.length,1);
    source.imgs[0]={naturalWidth:640,naturalHeight:480,src:"preview-b.png"};
    await c.checkForImageDimensions();
    assert.equal(c.detectedDimensions.source,"frontend");
    assert.equal(state.requests.length,2);
});
test("source invalidation revokes prior backend correction even for the same preview signature",async()=>{
    const source={id:9,imgs:[{naturalWidth:640,naturalHeight:480,src:"preview.png"}],widgets:[]};
    const state=createController(source),c=state.controller;
    const cache={width:800,height:600,source:"backend",timestamp:2,signature:"cache-2"};
    c.getBackendDetectedDimensions=async()=>cache;
    await c.checkForImageDimensions();
    assert.equal(c.detectedDimensions.source,"backend");
    c._detectionRevision=(c._detectionRevision??0)+1;
    await c.checkForImageDimensions();
    assert.equal(c.detectedDimensions.source,"frontend");
});

test("disposal and configure abort the current backend cache request and release the check",async t=>{
    const state=createController({id:9,imgs:[],widgets:[]}),c=state.controller;
    c.getBackendDetectedDimensions=autoDetectMethods.getBackendDetectedDimensions;
    let signal;
    t.mock.method(globalThis,"fetch",(_url,options)=>{
        signal=options.signal;
        return new Promise((_resolve,reject)=>signal.addEventListener("abort",()=>reject(Error("aborted")),{once:true}));
    });
    let pending=c.checkForImageDimensions();
    assert.equal(signal.aborted,false);
    c.prepareAutoDetectWorkflowRestore();
    assert.equal(signal.aborted,true);
    await pending;
    assert.equal(c._backendDimensionsRequest,null);
    assert.equal(c._isCheckingDimensions,false);
    pending=c.checkForImageDimensions();
    assert.equal(signal.aborted,false);
    c.stopAutoDetect();
    assert.equal(signal.aborted,true);
    await pending;
    assert.equal(c._backendDimensionsRequest,null);
    assert.equal(c._isCheckingDimensions,false);
    assert.equal(state.requests.length,0);
});

test("polled preview replacement invalidates pending GET even on the same source",async()=>{
    const source={id:9,imgs:[{naturalWidth:640,naturalHeight:480,src:"old.png"}],widgets:[]};
    const state=createController(source),c=state.controller;
    c.refreshLivePreviewWatcher=autoDetectMethods.refreshLivePreviewWatcher;
    let finish;
    c.getBackendDetectedDimensions=()=>new Promise(resolve=>finish=resolve);
    const pending=c.checkForImageDimensions();
    source.imgs[0]={naturalWidth:1024,naturalHeight:768,src:"new.png"};
    c.refreshLivePreviewWatcher();
    finish(null);await pending;
    assert.equal(state.appliedResults.length,0);
    c.getBackendDetectedDimensions=async()=>null;
    await c.checkForImageDimensions();
    assert.deepEqual(state.requests.map(x=>x.payload),[{width:1024,height:768}]);
    assert.equal(c.autoDetectSourceWidget.value,"frontend");
});

test("preview replacement without a watcher notification invalidates the response",async()=>{
    const source={id:9,imgs:[{naturalWidth:640,naturalHeight:480,src:"old.png"}],widgets:[]};
    const state=createController(source),c=state.controller;
    let finish;
    c.getBackendDetectedDimensions=()=>new Promise(resolve=>finish=resolve);
    const pending=c.checkForImageDimensions();
    source.imgs[0]={naturalWidth:1024,naturalHeight:768,src:"new.png"};
    finish(null);await pending;
    assert.equal(state.requests.length,0);
    assert.deepEqual(state.schedules,[0]);
    c.getBackendDetectedDimensions=async()=>null;
    await c.checkForImageDimensions();
    assert.deepEqual(state.requests.map(x=>x.payload),[{width:1024,height:768}]);
});

test("source invalidation aborts only its own calculation and retries unfinished observation once",async()=>{
    const state=createController({id:9,imgs:[{naturalWidth:640,naturalHeight:480,src:"same.png"}],widgets:[]}),c=state.controller;
    let calls=0,started;
    const ready=new Promise(resolve=>started=resolve);
    c.requestBackendCalculation=()=>{
        calls++;
        const request=new AbortController();
        c._calculationRequest=request;
        started();
        return new Promise(resolve=>request.signal.addEventListener("abort",()=>{
            if(c._calculationRequest===request)c._calculationRequest=null;
            resolve(STALE_CALCULATION);
        },{once:true}));
    };
    const pending=c.checkForImageDimensions();await ready;
    const oldRequest=c._calculationRequest;
    c.markLivePreviewPending();
    assert.equal(oldRequest.signal.aborted,true);
    await pending;
    assert.equal(state.appliedResults.length,0);
    c.requestBackendCalculation=async()=>{calls++;return {ok:true,width:640,height:480,rescale_factor:1};};
    const manual=new AbortController();
    c._calculationRequest=manual;
    await c.checkForImageDimensions();
    assert.equal(manual.signal.aborted,false);
    assert.equal(calls,1);
    c._calculationRequest=null;
    await c.checkForImageDimensions();await c.checkForImageDimensions();
    assert.equal(calls,2);
    assert.equal(state.appliedResults.length,1);
    assert.equal(c.autoDetectSourceWidget.value,"frontend");
});

test("manual supersession does not turn an unchanged stale auto calculation into a retry",async()=>{
    const state=createController({id:9,imgs:[{naturalWidth:640,naturalHeight:480,src:"same.png"}],widgets:[]}),c=state.controller;
    let finish,started,calls=0;
    const ready=new Promise(resolve=>started=resolve);
    const auto=new AbortController(),manual=new AbortController();
    c.requestBackendCalculation=()=>{calls++;c._calculationRequest=auto;started();return new Promise(resolve=>finish=resolve);};
    const pending=c.checkForImageDimensions();await ready;
    auto.abort();c._calculationRequest=manual;
    c.markLivePreviewPending();
    finish(STALE_CALCULATION);await pending;
    assert.equal(manual.signal.aborted,false);
    c._calculationRequest=null;
    c.requestBackendCalculation=async()=>{calls++;return null;};
    await c.checkForImageDimensions();
    assert.equal(calls,1);
    assert.equal(state.appliedResults.length,0);
});

test("cache transport error retains current correction; authoritative miss releases it",async t=>{
    const state=createController({id:9,imgs:[{naturalWidth:640,naturalHeight:480,src:"a.png"}],widgets:[]}),c=state.controller;
    c.getBackendDetectedDimensions=autoDetectMethods.getBackendDetectedDimensions;
    let payload={found:true,width:800,height:600,timestamp:2},fail=false;
    t.mock.method(globalThis,"fetch",async()=>{if(fail)throw Error("temporary");return {ok:true,json:async()=>payload};});
    await c.checkForImageDimensions();
    assert.equal(c.detectedDimensions.source,"backend");
    fail=true;await c.checkForImageDimensions();
    assert.equal(c.detectedDimensions.source,"backend");
    fail=false;await c.checkForImageDimensions();
    assert.equal(state.requests.length,1);
    payload={found:false};await c.checkForImageDimensions();
    assert.equal(c.detectedDimensions.source,"frontend");
    payload={found:true,width:800,height:600,timestamp:3};await c.checkForImageDimensions();
    assert.equal(c.detectedDimensions.source,"backend");
    assert.equal(state.requests.length,3);
});

test("configure revokes old widget completion and leaves other controllers subscribed",async()=>{
    const first=createController(),second=createController();
    let finish;
    const widget={name:"image",value:"a",callback:()=>new Promise(resolve=>finish=resolve)};
    const source={widgets:[widget]};
    first.controller.attachLivePreviewWidgetWatchers(source);
    second.controller.attachLivePreviewWidgetWatchers(source);
    const pending=widget.callback();
    first.controller.prepareAutoDetectWorkflowRestore();
    first.controller.attachLivePreviewWidgetWatchers(source);
    const revision=first.controller._detectionRevision;
    finish("old");await pending;
    assert.equal(first.controller._detectionRevision,revision);
    assert.deepEqual(first.schedules,[0]);
    assert.deepEqual(second.schedules,[0,0]);
    const current=widget.callback();finish("new");await current;
    assert.deepEqual(first.schedules,[0,0,0]);
    assert.deepEqual(second.schedules,[0,0,0,0]);
    first.controller.detachLivePreviewWidgetWatchers();second.controller.detachLivePreviewWidgetWatchers();
});

test("preview replacement during POST is rejected even before the next watcher poll",async()=>{
    const source={id:9,imgs:[{naturalWidth:640,naturalHeight:480,src:"old.png"}],widgets:[]};
    const state=createController(source),c=state.controller;
    let finish,started;
    const ready=new Promise(resolve=>started=resolve);
    c.requestBackendCalculation=()=>{started();return new Promise(resolve=>finish=resolve);};
    const pending=c.checkForImageDimensions();await ready;
    source.imgs[0]={naturalWidth:1024,naturalHeight:768,src:"new.png"};
    finish({ok:true,width:640,height:480,rescale_factor:1});await pending;
    assert.equal(state.appliedResults.length,0);
    assert.deepEqual(state.schedules,[0]);
    c.requestBackendCalculation=async(_action,payload)=>({ok:true,...payload,rescale_factor:1});
    await c.checkForImageDimensions();
    assert.deepEqual(state.appliedResults.map(x=>[x.width,x.height]),[[1024,768]]);
    assert.equal(c.autoDetectSourceWidget.value,"frontend");
});

test("configure cancels queued gallery selection and revokes an old widget animation frame",async()=>{
    const state=createController(),c=state.controller,frames=[],listeners=new Map();
    const previous=Object.getOwnPropertyDescriptor(globalThis,"requestAnimationFrame");
    Object.defineProperty(globalThis,"requestAnimationFrame",{configurable:true,writable:true,value:fn=>{frames.push(fn);return frames.length;}});
    const viewport={addEventListener(n,fn){listeners.set(n,fn);},removeEventListener(n){listeners.delete(n);}};
    const widget={name:"image",value:"a",callback:()=>{}};
    const source={type:"LocalImageGallery",widgets:[widget],_gallery:{elements:{viewport}}};
    try{
        c.attachLivePreviewWidgetWatchers(source);
        localImageGalleryDetector.attachWatcher(c,source);
        widget.callback();
        assert.equal(frames.length,1);
        assert.deepEqual(state.schedules,[0]);
        listeners.get("click")();
        c.prepareAutoDetectWorkflowRestore();
        c.attachLivePreviewWidgetWatchers(source);
        localImageGalleryDetector.attachWatcher(c,source);
        const revision=c._detectionRevision;
        frames.shift()();
        await new Promise(resolve=>setTimeout(resolve,0));
        assert.equal(c._detectionRevision,revision);
        assert.deepEqual(state.schedules,[0]);
        widget.callback();
        frames.shift()();
        assert.deepEqual(state.schedules,[0,0,0]);
        listeners.get("change")();
        await new Promise(resolve=>setTimeout(resolve,0));
        assert.deepEqual(state.schedules,[0,0,0,0]);
    }finally{
        c.teardownLivePreviewWatcher();
        if(previous)Object.defineProperty(globalThis,"requestAnimationFrame",previous);
        else delete globalThis.requestAnimationFrame;
    }
});

test("backend-only observation survives transport and HTTP failures without duplicate automation",async t=>{
    const source={id:9,imgs:[],widgets:[]},state=createController(source),c=state.controller;
    c.refreshLivePreviewWatcher=autoDetectMethods.refreshLivePreviewWatcher;
    c.getBackendDetectedDimensions=autoDetectMethods.getBackendDetectedDimensions;
    let mode="ok",payload={found:true,width:800,height:600,timestamp:2};
    t.mock.method(globalThis,"fetch",async()=>{
        if(mode==="offline")throw Error("offline");
        return {ok:mode!=="http",json:async()=>payload};
    });
    await c.checkForImageDimensions();
    for(const modeValue of ["offline","http","ok"]){
        mode=modeValue;await c.checkForImageDimensions();
        assert.equal(c.detectedDimensions?.source,"backend");
        assert.deepEqual([c.autoDetectWidthWidget.value,c.autoDetectHeightWidget.value],[800,600]);
        assert.equal(state.requests.length,1);
    }
    payload={found:false};await c.checkForImageDimensions();
    assert.equal(c.detectedDimensions,null);
    assert.deepEqual([c.autoDetectWidthWidget.value,c.autoDetectHeightWidget.value],[0,0]);
    payload={found:true,width:1024,height:768,timestamp:3};await c.checkForImageDimensions();
    assert.equal(state.requests.length,2);
    c.node.inputs[0].link=null;mode="offline";await c.checkForImageDimensions();
    assert.equal(c.detectedDimensions,null);
});

test("poll confirmation preserves explicit source-change time but invalidates stale requests",async()=>{
    const source={id:9,imgs:[{naturalWidth:640,naturalHeight:480,src:"a.png"}],widgets:[]};
    const state=createController(source),c=state.controller;
    c.refreshLivePreviewWatcher=autoDetectMethods.refreshLivePreviewWatcher;
    const originalNow=Date.now;let now=10000;
    Date.now=()=>now;
    try{
        await c.checkForImageDimensions();
        now=11000;c.markLivePreviewPending();
        // An intermediate poll still sees the previous preview.
        await c.checkForImageDimensions();
        source.imgs[0]={naturalWidth:1024,naturalHeight:768,src:"b.png"};
        now=12000;c.getBackendDetectedDimensions=async()=>({width:1200,height:800,source:"backend",timestamp:11.5,signature:"cache-b"});
        c.refreshLivePreviewWatcher();
        assert.equal(c.lastLivePreviewChangeAtMs,11000);
        await c.checkForImageDimensions();await c.checkForImageDimensions();
        assert.deepEqual(state.requests.map(x=>x.payload),[{width:640,height:480},{width:1200,height:800}]);
        now=13000;source.imgs[0]={naturalWidth:900,naturalHeight:700,src:"c.png"};
        c.refreshLivePreviewWatcher();await c.checkForImageDimensions();
        assert.equal(c.lastLivePreviewChangeAtMs,13000);
        assert.equal(c.detectedDimensions.source,"frontend");
        assert.deepEqual(state.requests.at(-1).payload,{width:900,height:700});
    }finally{Date.now=originalNow;}
});

test("backend-only unavailable cache does not retain observations across a changed source generation",async t=>{
    let source={id:9,imgs:[],widgets:[]};
    const state=createController(source),c=state.controller;
    c.getConnectedSourceNode=()=>source;
    c.refreshLivePreviewWatcher=autoDetectMethods.refreshLivePreviewWatcher;
    c.getBackendDetectedDimensions=autoDetectMethods.getBackendDetectedDimensions;
    let offline=false,payload={found:true,width:800,height:600,timestamp:2};
    t.mock.method(globalThis,"fetch",async()=>{if(offline)throw Error("offline");return {ok:true,json:async()=>payload};});
    const originalNow=Date.now;let now=10000;Date.now=()=>now;
    try{
        await c.checkForImageDimensions();
        assert.equal(c.detectedDimensions.width,800);
        source={id:10,imgs:[],widgets:[]};offline=true;
        now=11000;c.refreshLivePreviewWatcher();
        now=12500;await c.checkForImageDimensions();
        assert.equal(c.detectedDimensions,null);
        assert.deepEqual([c.autoDetectWidthWidget.value,c.autoDetectHeightWidget.value],[0,0]);
        offline=false;payload={found:true,width:900,height:700,timestamp:12};
        await c.checkForImageDimensions();
        assert.deepEqual(state.requests.map(x=>x.payload),[{width:800,height:600},{width:900,height:700}]);
    }finally{Date.now=originalNow;}
});

test("actual preview load confirms pending source change without moving cache freshness cutoff",async()=>{
    const listeners=new Map();
    const image={naturalWidth:640,naturalHeight:480,src:"a.png",
        addEventListener(name,fn){listeners.set(name,fn);},removeEventListener(name){listeners.delete(name);}};
    const source={id:9,imgs:[image],widgets:[]};
    const state=createController(source),c=state.controller;
    c.refreshLivePreviewWatcher=autoDetectMethods.refreshLivePreviewWatcher;
    const originalNow=Date.now;let now=10000;Date.now=()=>now;
    try{
        await c.checkForImageDimensions();
        now=11000;c.markLivePreviewPending();
        c.getBackendDetectedDimensions=async()=>({width:1200,height:800,source:"backend",timestamp:11.5,signature:"cache-b"});
        now=12000;image.src="b.png";image.naturalWidth=1024;image.naturalHeight=768;
        listeners.get("load")();
        assert.equal(c.lastLivePreviewChangeAtMs,11000);
        await c.checkForImageDimensions();
        assert.deepEqual(state.requests.map(x=>x.payload),[{width:640,height:480},{width:1200,height:800}]);
        // Duplicate readiness and polling-before-load must not invalidate
        // the accepted correction or establish a new source event.
        const revision=c._detectionRevision;
        now=12500;listeners.get("load")();await c.checkForImageDimensions();
        assert.equal(c._detectionRevision,revision);
        assert.equal(c.lastLivePreviewChangeAtMs,11000);
        assert.equal(c.detectedDimensions.source,"backend");
        assert.equal(state.requests.length,2);
        now=13000;image.src="c.png";image.naturalWidth=900;image.naturalHeight=700;
        listeners.get("load")();await c.checkForImageDimensions();
        assert.equal(c.lastLivePreviewChangeAtMs,13000);
        assert.deepEqual(state.requests.at(-1).payload,{width:900,height:700});
        // Unannounced source transition with poll before load.
        now=14000;image.src="d.png";image.naturalWidth=1000;image.naturalHeight=800;
        c.refreshLivePreviewWatcher();
        c.getBackendDetectedDimensions=async()=>({width:1100,height:900,source:"backend",timestamp:14.2,signature:"cache-d"});
        now=14500;await c.checkForImageDimensions();
        const polledRevision=c._detectionRevision;
        now=15000;listeners.get("load")();await c.checkForImageDimensions();
        assert.equal(c.lastLivePreviewChangeAtMs,14000);
        assert.equal(c._detectionRevision,polledRevision);
        assert.equal(c.detectedDimensions.source,"backend");
        assert.deepEqual(state.requests.at(-1).payload,{width:1100,height:900});
    }finally{c.teardownLivePreviewWatcher();Date.now=originalNow;}
});

async function withSourceEvents(run){
    const originalNow=Date.now;
    let now=10000;
    Date.now=()=>now;
    const listeners=new Map(),operations=[];
    const image={naturalWidth:640,naturalHeight:480,src:"a.png",
        addEventListener(name,fn){listeners.set(name,fn);},removeEventListener(name){listeners.delete(name);}};
    const original=function(...args){
        let resolve,reject;
        const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
        operations.push({receiver:this,args,promise,resolve,reject});
        return promise;
    };
    const widget={name:"image",value:"a.png",callback:original};
    const source={id:9,imgs:[image],widgets:[widget]};
    const state=createController(source),c=state.controller;
    c.refreshLivePreviewWatcher=autoDetectMethods.refreshLivePreviewWatcher;
    const clock=time=>{now=time;};
    const load=(name,width,height)=>{
        Object.assign(image,{src:name,naturalWidth:width,naturalHeight:height});
        listeners.get("load")();
    };
    const cache=(width,height,timestamp)=>{
        c.getBackendDetectedDimensions=async()=>({width,height,source:"backend",timestamp,signature:"cache-"+timestamp});
    };
    try{
        await c.checkForImageDimensions();
        await run({c,state,widget,source,image,listeners,operations,original,clock,load,cache});
    }finally{
        c.teardownLivePreviewWatcher();
        Date.now=originalNow;
    }
}

test("late async widget settlement cannot revoke already accepted backend correction",async()=>{
    await withSourceEvents(async({c,state,widget,operations,clock,load,cache})=>{
        clock(11000);widget.value="b.png";const pending=widget.callback("b.png");
        clock(11200);load("b.png",1024,768);
        clock(11500);cache(1200,800,11.5);
        clock(11600);await c.checkForImageDimensions();
        assert.equal(c.detectedDimensions.source,"backend");
        const revision=c._detectionRevision;
        clock(12500);operations[0].resolve("loaded");assert.equal(await pending,"loaded");
        await c.checkForImageDimensions();
        assert.equal(c.detectedDimensions.source,"backend");
        assert.deepEqual(state.requests.map(x=>x.payload),[{width:640,height:480},{width:1200,height:800}]);
        assert.equal(c.lastLivePreviewChangeAtMs,11000);
        assert.equal(c._detectionRevision,revision);
    });
});

test("widget-only poll is not readiness; cache stays eligible across later preview confirmation",async()=>{
    await withSourceEvents(async({c,state,widget,operations,clock,load,cache})=>{
        clock(11000);widget.value="b.png";const pending=widget.callback();
        clock(11200);c.refreshLivePreviewWatcher();
        assert.equal(c.lastLivePreviewChangeAtMs,11000);
        assert.ok(Number.isFinite(c.awaitingLivePreviewUntilMs));
        clock(11500);cache(1200,800,11.5);
        await c.checkForImageDimensions();
        assert.equal(c.detectedDimensions.source,"backend");
        const count=state.requests.length;
        clock(12000);load("b.png",1024,768);
        await c.checkForImageDimensions();
        assert.equal(c.detectedDimensions.source,"backend");
        assert.equal(c.lastLivePreviewChangeAtMs,11000);
        assert.equal(c.awaitingLivePreviewUntilMs,null);
        assert.equal(state.requests.length,count);
        clock(12500);operations[0].resolve();await pending;await c.checkForImageDimensions();
        assert.equal(state.requests.length,count);
    });
});

test("overlapping source intents and out-of-order rejected or fulfilled callbacks preserve newest observation",async()=>{
    await withSourceEvents(async({c,state,widget,operations,clock,load,cache,listeners})=>{
        const receiver={name:"host receiver"};
        clock(11000);widget.value="b.png";const first=widget.callback.call(receiver,"b.png",17);
        const firstRejection=first.catch(error=>error);
        clock(12000);widget.value="c.png";const second=widget.callback("c.png");
        assert.equal(first,operations[0].promise);
        assert.equal(second,operations[1].promise);
        assert.equal(operations[0].receiver,receiver);
        assert.deepEqual(operations[0].args,["b.png",17]);
        clock(12100);load("c.png",1024,768);
        clock(12200);cache(1200,800,12.2);await c.checkForImageDimensions();
        assert.equal(c.detectedDimensions.source,"backend");
        const revision=c._detectionRevision,count=state.requests.length;
        clock(12300);operations[1].resolve("second");assert.equal(await second,"second");
        clock(12500);const rejection=Error("older source failed");operations[0].reject(rejection);
        assert.equal(await firstRejection,rejection);
        listeners.get("error")();
        await c.checkForImageDimensions();
        assert.equal(c.detectedDimensions.source,"backend");
        assert.equal(c.lastLivePreviewChangeAtMs,12000);
        assert.equal(c._detectionRevision,revision);
        assert.equal(state.requests.length,count);
        clock(13000);widget.value="d.png";const third=widget.callback();
        clock(13100);operations[2].resolve();await third;
        clock(13200);c.refreshLivePreviewWatcher();
        clock(13500);cache(1400,900,13.5);
        clock(14100);load("d.png",1000,700);await c.checkForImageDimensions();
        assert.equal(c.lastLivePreviewChangeAtMs,13000);
        assert.equal(c.detectedDimensions.source,"backend");
        assert.deepEqual(state.requests.at(-1).payload,{width:1400,height:900});
    });
});

for(const phase of ["GET","POST"]){
    test("same-signature widget invocation invalidates pending "+phase+" before callback settles",async()=>{
        await withSourceEvents(async({c,state,widget,operations,clock,load})=>{
            clock(11000);load("b.png",1024,768);
            let finish,started;
            const ready=new Promise(resolve=>started=resolve);
            if(phase==="GET")c.getBackendDetectedDimensions=()=>{started();return new Promise(resolve=>finish=resolve);};
            else c.requestBackendCalculation=()=>{started();return new Promise(resolve=>finish=resolve);};
            const before=state.appliedResults.length;
            const checking=c.checkForImageDimensions();await ready;
            const revision=c._detectionRevision;
            clock(12000);const pending=widget.callback();
            assert.ok(c._detectionRevision>revision);
            finish(phase==="GET"?null:{ok:true,width:1024,height:768,rescale_factor:1});
            await checking;
            assert.equal(state.appliedResults.length,before);
            operations[0].resolve();await pending;
            c.getBackendDetectedDimensions=async()=>null;
            c.requestBackendCalculation=async(_action,payload)=>({ok:true,...payload,rescale_factor:1});
            await c.checkForImageDimensions();await c.checkForImageDimensions();
            assert.equal(state.appliedResults.length,before+1);
            assert.equal(c.autoDetectSourceWidget.value,"frontend");
        });
    });
}

test("deferred gallery confirmation cannot replace an accepted cache cutoff",async()=>{
    const listeners=new Map();
    const viewport={addEventListener(n,f){listeners.set(n,f);},removeEventListener(n){listeners.delete(n);}};
    const source={id:9,type:"LocalImageGallery",widgets:[],_gallery:{
        selectedImage:"a.png",selectedImageWidth:640,selectedImageHeight:480,elements:{viewport}
    }};
    const state=createController(source),c=state.controller;
    c.refreshLivePreviewWatcher=autoDetectMethods.refreshLivePreviewWatcher;
    const originalNow=Date.now;let now=10000;Date.now=()=>now;
    try{
        await c.checkForImageDimensions();
        now=11000;listeners.get("click")();listeners.get("change")();
        now=11200;Object.assign(source._gallery,{selectedImage:"b.png",selectedImageWidth:1024,selectedImageHeight:768});
        c.refreshLivePreviewWatcher();
        now=11500;c.getBackendDetectedDimensions=async()=>({width:1200,height:800,source:"backend",timestamp:11.5,signature:"cache-b"});
        await c.checkForImageDimensions();
        assert.equal(c.detectedDimensions.source,"backend");
        const revision=c._detectionRevision;
        now=12500;await new Promise(resolve=>setTimeout(resolve,0));
        await c.checkForImageDimensions();
        assert.equal(c.lastLivePreviewChangeAtMs,11000);
        assert.equal(c._detectionRevision,revision);
        assert.equal(c.detectedDimensions.source,"backend");
        assert.deepEqual(state.requests.map(x=>x.payload),[{width:640,height:480},{width:1200,height:800}]);
    }finally{c.teardownLivePreviewWatcher();Date.now=originalNow;}
});

test("synchronous widget throw retains original error and announces intent exactly once",()=>{
    const state=createController(),c=state.controller,error=Error("original callback failed");
    const original=function(){throw error;};
    const widget={name:"image",value:"a.png",callback:original};
    c.attachLivePreviewWidgetWatchers({widgets:[widget]});
    let caught;
    try{widget.callback();}catch(e){caught=e;}
    assert.equal(caught,error);
    assert.equal(c._detectionRevision,1);
    assert.deepEqual(state.schedules,[0]);
    c.detachLivePreviewWidgetWatchers();
    assert.equal(widget.callback,original);
});

test("requested image URL during loading is not completed preview readiness",async()=>{
    await withSourceEvents(async({c,state,widget,image,operations,clock,load,cache})=>{
        image.complete=true;
        clock(11000);widget.value="b.png";const pending=widget.callback();
        clock(11100);image.src="b.png";image.complete=false;
        c.refreshLivePreviewWatcher();
        assert.equal(c.lastLivePreviewChangeAtMs,11000);
        assert.ok(Number.isFinite(c.awaitingLivePreviewUntilMs));
        clock(11500);cache(1200,800,11.5);
        clock(12200);image.complete=true;load("b.png",1024,768);
        await c.checkForImageDimensions();
        assert.equal(c.lastLivePreviewChangeAtMs,11000);
        assert.equal(c.detectedDimensions.source,"backend");
        clock(12500);operations[0].resolve();await pending;await c.checkForImageDimensions();
        assert.deepEqual(state.requests.map(x=>x.payload),[{width:640,height:480},{width:1200,height:800}]);
    });
});

test("LayerForge visibility setting is distinct from output geometry readiness",async()=>{
    let finish;
    const widget={name:"show_preview",value:true,callback:()=>new Promise(resolve=>finish=resolve)};
    const bounds={width:640,height:480,x:0,y:0};
    const source={id:9,type:"LayerForgeNode",widgets:[widget],canvasWidget:{canvas:{outputAreaBounds:bounds}}};
    const state=createController(source),c=state.controller;
    c.refreshLivePreviewWatcher=autoDetectMethods.refreshLivePreviewWatcher;
    const originalNow=Date.now;let now=10000;Date.now=()=>now;
    try{
        await c.checkForImageDimensions();
        now=11000;widget.value=false;const pending=widget.callback();
        now=11200;c.refreshLivePreviewWatcher();
        assert.equal(c.lastLivePreviewChangeAtMs,11000);
        assert.ok(Number.isFinite(c.awaitingLivePreviewUntilMs));
        now=11500;c.getBackendDetectedDimensions=async()=>({width:1200,height:800,source:"backend",timestamp:11.5,signature:"cache-b"});
        now=12000;Object.assign(bounds,{width:1024,height:768});
        c.refreshLivePreviewWatcher();await c.checkForImageDimensions();
        assert.equal(c.lastLivePreviewChangeAtMs,11000);
        assert.equal(c.detectedDimensions.source,"backend");
        now=12500;finish();await pending;await c.checkForImageDimensions();
        assert.deepEqual(state.requests.map(x=>x.payload),[{width:640,height:480},{width:1200,height:800}]);
    }finally{c.teardownLivePreviewWatcher();Date.now=originalNow;}
});

test("gallery upload/paste selection uses metadata for the selected file instead of stale geometry",async()=>{
    const source={id:9,type:"LocalImageGallery",widgets:[],_gallery:{
        selectedImage:"a.png",selectedImageSource:"folder",selectedImageWidth:640,selectedImageHeight:480,
        availableImages:[{original_name:"a.png",source:"folder",width:640,height:480},
            {original_name:"b.png",source:"folder",width:1024,height:768},
            {original_name:"b.png",source:"other",width:300,height:200}]
    }};
    const state=createController(source),c=state.controller;
    c.refreshLivePreviewWatcher=autoDetectMethods.refreshLivePreviewWatcher;
    const originalNow=Date.now;let now=10000;Date.now=()=>now;
    try{
        await c.checkForImageDimensions();
        now=11000;c.markLivePreviewPending();
        now=11100;source._gallery.selectedImage="b.png";c.refreshLivePreviewWatcher();
        assert.equal(c.getConnectedPreviewDimensions().width,1024);
        now=11500;c.getBackendDetectedDimensions=async()=>({width:1200,height:800,source:"backend",timestamp:11.5,signature:"cache-b"});
        await c.checkForImageDimensions();
        assert.equal(c.detectedDimensions.source,"backend");
        now=12000;source._gallery.selectedImageWidth=1024;source._gallery.selectedImageHeight=768;
        c.refreshLivePreviewWatcher();await c.checkForImageDimensions();
        assert.equal(c.lastLivePreviewChangeAtMs,11000);
        assert.equal(c.detectedDimensions.source,"backend");
        assert.deepEqual(state.requests.map(x=>x.payload),[{width:640,height:480},{width:1200,height:800}]);
    }finally{c.teardownLivePreviewWatcher();Date.now=originalNow;}
});

test("gallery restore waits for matching image metadata, never treats old unbound dimensions as current",async()=>{
    const source={id:9,type:"LocalImageGallery",widgets:[],_gallery:{
        selectedImage:"b.png",selectedImageSource:"folder",selectedImageWidth:640,selectedImageHeight:480,
        availableImages:[{original_name:"a.png",source:"folder",width:640,height:480},
            {original_name:"b.png",source:"other",width:300,height:200}]
    }};
    const state=createController(source),c=state.controller;
    c.refreshLivePreviewWatcher=autoDetectMethods.refreshLivePreviewWatcher;
    assert.equal(c.getConnectedPreviewDimensions(),null);
    await c.checkForImageDimensions();assert.equal(state.requests.length,0);
    source._gallery.availableImages.push({original_name:"b.png",source:"folder",width:1024,height:768});
    await c.checkForImageDimensions();
    assert.deepEqual(state.requests.at(-1).payload,{width:1024,height:768});
    source._gallery.selectedImage="";
    await c.checkForImageDimensions();
    assert.equal(c.autoDetectSourceWidget.value,"frontend-empty");
    c.teardownLivePreviewWatcher();
});

test("effective image input link changes invalidate cache even when upstream node is unchanged",async()=>{
    const source={id:9,imgs:[{naturalWidth:640,naturalHeight:480,src:"a.png"}],widgets:[]};
    const state=createController(source),c=state.controller;
    c.node.inputs=[{name:"input_image",type:"IMAGE",link:1},{name:"input_image",type:"IMAGE",link:2}];
    c.app.graph.links={1:{id:1,origin_id:9,origin_slot:0},2:{id:2,origin_id:9,origin_slot:1}};
    c.refreshLivePreviewWatcher=autoDetectMethods.refreshLivePreviewWatcher;
    const originalNow=Date.now;let now=10000;Date.now=()=>now;
    try{
        c.getBackendDetectedDimensions=async()=>({width:800,height:600,source:"backend",timestamp:10.1,signature:"cache-a"});
        await c.checkForImageDimensions();
        assert.equal(c.detectedDimensions.source,"backend");
        now=11000;c.node.inputs[1].link=null;c.refreshLivePreviewWatcher();
        await c.checkForImageDimensions();
        assert.equal(c.detectedDimensions.source,"backend");
        assert.equal(c.lastLivePreviewChangeAtMs,null);
        now=12000;c.node.inputs[1].link=2;c.node.inputs[0].link=null;c.refreshLivePreviewWatcher();
        await c.checkForImageDimensions();
        assert.equal(c.lastLivePreviewChangeAtMs,12000);
        assert.equal(c.detectedDimensions.source,"frontend");
        const revision=c._detectionRevision;
        c.refreshLivePreviewWatcher();await c.checkForImageDimensions();
        assert.equal(c._detectionRevision,revision);
        assert.deepEqual(state.requests.map(x=>x.payload),[{width:800,height:600},{width:640,height:480}]);
    }finally{c.teardownLivePreviewWatcher();Date.now=originalNow;}
});

test("gallery filtering and pagination preserve verified dimensions of an unchanged selection only",async()=>{
    const source={id:9,type:"LocalImageGallery",widgets:[],_gallery:{
        selectedImage:"a.png",selectedImageSource:"folder",selectedImageWidth:10,selectedImageHeight:10,
        availableImages:[{original_name:"a.png",source:"folder",width:640,height:480}]
    }};
    const state=createController(source),c=state.controller;
    c.refreshLivePreviewWatcher=autoDetectMethods.refreshLivePreviewWatcher;
    await c.checkForImageDimensions();
    const revision=c._detectionRevision;
    source._gallery.availableImages=[{original_name:"b.png",source:"folder",width:800,height:600}];
    await c.checkForImageDimensions();
    assert.equal(c.getConnectedPreviewDimensions().width,640);
    assert.equal(c._detectionRevision,revision);
    assert.equal(state.requests.length,1);
    source._gallery.selectedImage="c.png";
    assert.equal(c.getConnectedPreviewDimensions(),null);
    source._gallery.availableImages.push({original_name:"c.png",source:"folder",width:640,height:480});
    await c.checkForImageDimensions();
    assert.equal(state.requests.length,2);
    assert.equal(c.getConnectedPreviewDimensions().width,640);
    c.teardownLivePreviewWatcher();
});

test("same upstream node with replaced output link rejects in-flight cache read before next poll",async()=>{
    const source={id:9,imgs:[{naturalWidth:640,naturalHeight:480,src:"a.png"}],widgets:[]};
    const state=createController(source),c=state.controller;
    c.node.inputs=[{name:"input_image",type:"IMAGE",link:1}];
    c.app.graph.links={1:{id:1,origin_id:9,origin_slot:0},2:{id:2,origin_id:9,origin_slot:1}};
    c.refreshLivePreviewWatcher=autoDetectMethods.refreshLivePreviewWatcher;
    const originalNow=Date.now;let now=10000;Date.now=()=>now;
    try{
        let finish;
        c.getBackendDetectedDimensions=()=>new Promise(resolve=>finish=resolve);
        const old=c.checkForImageDimensions();
        now=11000;c.node.inputs[0].link=2;
        finish({width:800,height:600,source:"backend",timestamp:10.1,signature:"cache-old"});
        await old;
        assert.equal(state.requests.length,0);
        c.getBackendDetectedDimensions=async()=>null;
        await c.checkForImageDimensions();
        assert.deepEqual(state.requests.map(x=>x.payload),[{width:640,height:480}]);
        now=12000;c.node.inputs[0].link=null;await c.checkForImageDimensions();
        assert.equal(c.detectedDimensions,null);
        now=13000;c.node.inputs[0].link=2;await c.checkForImageDimensions();
        assert.equal(c.lastLivePreviewChangeAtMs,13000);
        assert.equal(state.requests.length,2);
    }finally{c.teardownLivePreviewWatcher();Date.now=originalNow;}
});

test("response-boundary link discovery and later polling share one freshness cutoff",async()=>{
    const source={id:9,imgs:[{naturalWidth:640,naturalHeight:480,src:"a.png"}],widgets:[]};
    const state=createController(source),c=state.controller;
    c.node.inputs=[{name:"input_image",type:"IMAGE",link:1}];
    c.app.graph.links={1:{id:1,origin_id:9,origin_slot:0},2:{id:2,origin_id:9,origin_slot:1}};
    c.refreshLivePreviewWatcher=autoDetectMethods.refreshLivePreviewWatcher;
    const originalNow=Date.now;let now=10000;Date.now=()=>now;
    try{
        let finish;c.getBackendDetectedDimensions=()=>new Promise(resolve=>finish=resolve);
        const old=c.checkForImageDimensions();
        now=11000;c.node.inputs[0].link=2;
        finish({width:800,height:600,source:"backend",timestamp:10.1,signature:"cache-old"});
        await old;
        assert.equal(state.requests.length,0);
        assert.equal(c.lastLivePreviewChangeAtMs,11000);
        const revision=c._detectionRevision;
        now=12000;c.getBackendDetectedDimensions=async()=>({width:1200,height:800,source:"backend",timestamp:11.5,signature:"cache-new"});
        await c.checkForImageDimensions();
        assert.equal(c.lastLivePreviewChangeAtMs,11000);
        assert.equal(c._detectionRevision,revision);
        assert.equal(c.detectedDimensions.source,"backend");
        assert.deepEqual(state.requests.map(x=>x.payload),[{width:1200,height:800}]);
    }finally{c.teardownLivePreviewWatcher();Date.now=originalNow;}
});
