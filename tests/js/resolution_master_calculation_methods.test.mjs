import assert from "node:assert/strict";
import test from "node:test";

import { STALE_CALCULATION } from "../../js/calculations/calculation_request.js";
import { calculationMethods } from "../../js/calculations/resolution_master_calculation_methods.js";
import { autoDetectMethods } from "../../js/auto_detect/auto_detect_methods.js";
import { formatEditorMethods } from "../../js/interaction/format_editor_methods.js";
import { interactionMethods } from "../../js/interaction/resolution_master_interaction_methods.js";
import { nodeLifecycleMethods } from "../../js/node/resolution_master_node_lifecycle.js";
import { canvasMethods } from "../../js/canvas/resolution_master_canvas_methods.js";
import { CustomValueDialogManager } from "../../js/dialogs/custom_value_dialog_manager.js";
import {
    CALCULATION_CONFIG_KEYS,
    CALCULATION_CONFIG_VERSION
} from "../../js/calculations/model_profiles.js";


test("calculation preset JSON excludes hidden presets and retains custom overrides", () => {
    const context = {
        node: { properties: { selectedCategory: "Standard" } },
        getAllPresets() {
            return {
                Standard: {
                    Hidden: { width: 1024, height: 1024, isHidden: true },
                    Visible: { width: 1280, height: 720, isHidden: false },
                    Custom: { width: 2048, height: 2048, isCustom: true, isHidden: false }
                }
            };
        }
    };

    const config = JSON.parse(calculationMethods.getCategoryPresetsJSON.call(context));
    const presets = config[CALCULATION_CONFIG_KEYS.presets];

    assert.equal(config[CALCULATION_CONFIG_KEYS.version], CALCULATION_CONFIG_VERSION);
    assert.equal(config[CALCULATION_CONFIG_KEYS.profile].strategy, "closest_aspect");
    assert.deepEqual(Object.keys(presets), ["Visible", "Custom"]);
    assert.equal(presets.Custom.isCustom, true);
});


test("applyPreset rejects a hidden preset referenced by stale UI state", async () => {
    const context = {
        node: {
            id: 7,
            properties: { selectedPreset: "Visible" }
        },
        widthWidget: { value: 640 },
        heightWidget: { value: 480 },
        getAllPresets() {
            return {
                Standard: {
                    Hidden: { width: 1024, height: 1024, isHidden: true }
                }
            };
        },
        async applyDimensionChange() {
            assert.fail("hidden preset must not trigger dimension calculation");
        },
        updateCanvasFromWidgets() {
            assert.fail("hidden preset must not update the canvas");
        }
    };

    await calculationMethods.applyPreset.call(context, "Standard", "Hidden");

    assert.equal(context.widthWidget.value, 640);
    assert.equal(context.heightWidget.value, 480);
    assert.equal(context.node.properties.selectedPreset, "Visible");
});


test("handleScaleMode requests backend for each active scaling mode and updates rescale value", async () => {
    const requests = [];
    let rescaleValueUpdated = 0;
    const context = {
        node: {
            id: 7,
            properties: {
                rescaleMode: "resolution"
            }
        },
        async requestBackendCalculation(action, payload) {
            requests.push({ action, payload });
            return { ok: true, width: 960, height: 540, rescale_factor: 1.5 };
        },
        applyBackendCalculationResult(result, options) {
            assert.deepEqual(options, { updatePreset: false, applyRescale: false });
            return true;
        },
        updateRescaleValue() {
            rescaleValueUpdated += 1;
        }
    };

    await calculationMethods.handleScaleMode.call(context, "manual");
    await calculationMethods.handleScaleMode.call(context, "resolution");
    await calculationMethods.handleScaleMode.call(context, "megapixels");

    assert.equal(requests.length, 3);
    assert.equal(requests[0].payload.rescale_mode, "manual");
    assert.equal(requests[1].payload.rescale_mode, "resolution");
    assert.equal(requests[2].payload.rescale_mode, "megapixels");
    assert.equal(rescaleValueUpdated, 3);
});


test("buildCalculationPayload normalizes properties, clamp values, and applies snake and camel overrides", () => {
    const context = {
        node: {
            properties: {
                selectedCategory: "Flux",
                snapValue: 32,
                upscaleValue: 2.5,
                targetResolution: 720,
                targetMegapixels: 1.5,
                rescaleMode: "megapixels",
                autoFitOnChange: true,
                autoResizeOnChange: false,
                autoSnapOnChange: true,
                smartFit: true,
                useCustomCalc: false,
                preserveScalingRatio: true,
                preserveScalingSnap: true,
                valueX: 800,
                valueY: 600
            }
        },
        widthWidget: { value: 1200 },
        heightWidget: { value: 900 },
        getCategoryPresetsJSON(cat) {
            return JSON.stringify({ category: cat });
        }
    };

    const payloadDefault = calculationMethods.buildCalculationPayload.call(context, "custom_calc");
    assert.equal(payloadDefault.action, "custom_calc");
    assert.equal(payloadDefault.width, 1200);
    assert.equal(payloadDefault.height, 900);
    assert.equal(payloadDefault.selected_category, "Flux");
    assert.equal(payloadDefault.snap_value, 32);
    assert.equal(payloadDefault.upscale_value, 2.5);
    assert.equal(payloadDefault.target_resolution, 720);
    assert.equal(payloadDefault.target_megapixels, 1.5);
    assert.equal(payloadDefault.rescale_mode, "megapixels");
    assert.equal(payloadDefault.auto_fit_on_change, true);
    assert.equal(payloadDefault.auto_resize_on_change, false);
    assert.equal(payloadDefault.auto_snap_on_change, true);
    assert.equal(payloadDefault.smart_fit, true);
    assert.equal(payloadDefault.use_custom_calc, false);
    assert.equal(payloadDefault.preserve_scaling_ratio, true);
    assert.equal(payloadDefault.preserve_scaling_snap, true);
    assert.equal(payloadDefault.presets_json, JSON.stringify({ category: "Flux" }));

    // Overrides test with invalid/clamped values and mixed casing
    const payloadOverrides = calculationMethods.buildCalculationPayload.call(context, "auto_resize", {
        width: "640",
        height: 480,
        snap_value: -10, // clamped to min 1
        upscaleValue: -5, // clamped to min 0
        target_resolution: 0, // clamped to min 1
        targetMegapixels: -1, // clamped to min 0
        rescale_mode: "manual",
        selectedCategory: "SDXL",
        presetsJSON: '{"override":true}'
    });
    assert.equal(payloadOverrides.action, "auto_resize");
    assert.equal(payloadOverrides.width, 640);
    assert.equal(payloadOverrides.height, 480);
    assert.equal(payloadOverrides.selected_category, "SDXL");
    assert.equal(payloadOverrides.snap_value, 1);
    assert.equal(payloadOverrides.upscale_value, 0);
    assert.equal(payloadOverrides.target_resolution, 1080);
    assert.equal(payloadOverrides.target_megapixels, 0);
    assert.equal(payloadOverrides.rescale_mode, "manual");
    assert.equal(payloadOverrides.presets_json, '{"override":true}');
});


test("backend calculation discards out-of-order results and changed live state",{timeout:2000},async t=>{
    const pending=[];
    t.mock.method(globalThis,"fetch",(_url,options)=>new Promise(resolve=>pending.push({resolve,options})));
    const c=Object.assign({},calculationMethods,{
        node:{properties:{selectedCategory:""}},
        widthWidget:{value:1024},heightWidget:{value:768}
    });
    const reply=width=>({ok:true,json:async()=>({ok:true,width,height:768,rescale_factor:1,target_resolution:720})});
    const first=c.requestBackendCalculation("auto_snap");
    const second=c.requestBackendCalculation("auto_resize");
    assert.equal(pending[0].options.signal.aborted,true);
    pending[1].resolve(reply(2048));
    assert.equal((await second).width,2048);
    pending[0].resolve(reply(512));
    assert.equal(await first,STALE_CALCULATION);
    const third=c.requestBackendCalculation("auto_snap");
    c.widthWidget.value=1536;
    pending[2].resolve(reply(512));
    assert.equal(await third,STALE_CALCULATION);
    const fourth=c.requestBackendCalculation("target_resolution_from_scale",{scale_value:2.5});
    assert.equal(JSON.parse(pending[3].options.body).scale_value,2.5);
    c.cancelBackendCalculation();
    pending[3].resolve(reply(512));
    assert.equal(await fourth,STALE_CALCULATION);
});

test("preset application commits only after its model rules complete",{timeout:2000},async()=>{
    let finish;
    const c=Object.assign({},calculationMethods,{
        node:{properties:{selectedCategory:"Standard",selectedPreset:"old",useCustomCalc:true}},
        widthWidget:{value:640},heightWidget:{value:480},
        getAllPresets:()=>({Standard:{new:{width:1024,height:768}}}),
        requestBackendCalculation:()=>new Promise(resolve=>{finish=resolve;}),
        setDimensions(w,h){this.widthWidget.value=w;this.heightWidget.value=h;return true;},
        syncBackendFallbackWidgets(){},requestCanvasUpdate(){}
    });
    const first=c.applyPreset("Standard","new");
    assert.deepEqual([c.widthWidget.value,c.heightWidget.value],[640,480]);
    assert.equal(c.node.properties.selectedPreset,"old");
    finish(STALE_CALCULATION);
    assert.equal(await first,false);
    assert.deepEqual([c.widthWidget.value,c.heightWidget.value],[640,480]);
    const second=c.applyPreset("Standard","new");
    finish({width:1152,height:896,rescale_factor:1});
    assert.equal(await second,true);
    assert.deepEqual([c.widthWidget.value,c.heightWidget.value],[1152,896]);
    assert.equal(c.node.properties.selectedPreset,null);
});

test("obsolete rejected transport cannot trigger dimension fallback; current rejection still can", async t => {
    const pending = [];
    t.mock.method(globalThis, "fetch", () => new Promise((_resolve, reject) => pending.push(reject)));
    const c = Object.assign({}, calculationMethods, {
        node: {properties: {selectedCategory: ""}}, widthWidget: {value: 640}, heightWidget: {value: 480}
    });
    const stale = c.requestBackendCalculation("auto_detect", {width: 1024, height: 768}, {silent: true});
    c.node.properties.targetResolution = 720;
    pending[0](new Error("offline"));
    assert.equal(await stale, STALE_CALCULATION);
    const current = c.requestBackendCalculation("auto_detect", {}, {silent: true});
    pending[1](new Error("offline"));
    assert.equal(await current, null);
    const linked = c.requestBackendCalculation("auto_detect", {}, {silent: true});
    c.hasLinkedParameter = () => true;
    pending[2](new Error("offline"));
    assert.equal(await linked, STALE_CALCULATION);
});

test("non-finite payload settings normalize before JSON serialization", () => {
    const c = Object.assign({}, calculationMethods, {
        node: {properties: {selectedCategory: "", snapValue: Infinity, targetResolution: Infinity, targetMegapixels: NaN, upscaleValue: Infinity}},
        widthWidget: {value: Infinity}, heightWidget: {value: 480}
    });
    const p = c.buildCalculationPayload("rescale", {scale_value: Infinity});
    assert.deepEqual([p.width, p.height, p.snap_value, p.target_resolution, p.target_megapixels, p.upscale_value, p.scale_value], [1, 480, 64, 1080, 2, 1, 1]);
    assert.deepEqual(JSON.parse(JSON.stringify(p)), p);
});

test("local and backend rescale share widget projection without accepting a missing factor", () => {
    const c = Object.assign({}, calculationMethods, {
        node: {properties: {rescaleMode: "manual", upscaleValue: 1.5}},
        rescaleModeWidget: {}, rescaleValueWidget: {}
    });
    c.updateRescaleValue();
    assert.equal(c.rescaleValueWidget.value, 1.5);
    assert.equal(c.node.properties.rescaleValue, 1.5);
    c.applyRescaleResult({rescale_factor: null});
    assert.equal(c.rescaleValueWidget.value, 1.5);
    c.applyRescaleResult({rescale_factor: 200});
    assert.equal(c.rescaleValueWidget.value, 100);
    assert.equal(c.node.properties.rescaleValue, 100);
    assert.equal(c.rescaleModeWidget.value, "manual");
});

test("backend result with invalid dimensions is a failure, not a successful commit", async t => {
    t.mock.method(globalThis, "fetch", async () => ({ok:true,json:async()=>({ok:true,width:null,height:480,rescale_factor:1})}));
    const c = Object.assign({}, calculationMethods, {node:{properties:{selectedCategory:""}},widthWidget:{value:640},heightWidget:{value:480}});
    assert.equal(await c.requestBackendCalculation("auto_resize", {}, {silent:true}), null);
});

test("rescale projection follows committed dimensions when backend output exceeds host bounds", () => {
    const c = Object.assign({}, calculationMethods, {
        node: {properties: {selectedCategory:"",rescaleMode:"megapixels",targetMegapixels:2}},
        widthWidget:{value:512}, heightWidget:{value:512}, rescaleValueWidget:{},
        setDimensions(w,h){this.widthWidget.value=Math.min(w,32768);this.heightWidget.value=Math.min(h,32768);return true;},
        syncBackendFallbackWidgets(){}, requestCanvasUpdate(){}
    });
    const result={width:40000,height:512,rescale_factor:Math.sqrt(2e6/(40000*512))};
    assert.equal(c.applyBackendCalculationResult(result),true);
    assert.equal(c.rescaleValueWidget.value,Math.sqrt(2e6/(32768*512)));
    assert.equal(c.applyBackendCalculationResult({width:1024,height:512,rescale_factor:Math.sqrt(2e6/(1024*512))}),true);
    assert.equal(c.rescaleValueWidget.value,Math.sqrt(2e6/(1024*512)));
});

test("custom resolution response must contain a finite positive target", async t => {
    t.mock.method(globalThis, "fetch", async () => ({ok:true,json:async()=>({ok:true,width:640,height:480,target_resolution:null})}));
    const c = Object.assign({}, calculationMethods, {node:{properties:{selectedCategory:""}},widthWidget:{value:640},heightWidget:{value:480}});
    assert.equal(await c.requestBackendCalculation("target_resolution_from_scale", {scale_value:2}, {silent:true}), null);
});

test("custom scaling inputs project rescale once after the new setting is committed", async () => {
    const properties = {rescaleMode:"manual"};
    let projections = 0;
    const c = Object.assign({}, autoDetectMethods, calculationMethods, {
        node: {properties}, backendFallbackWidgets:{upscaleValue:{value:1},targetMegapixels:{value:2}},
        updateRescaleValue(){projections++;}, requestCanvasUpdate(){}
    });
    const dialog = new CustomValueDialogManager(c);
    await dialog.applyCustomValue("upscaleValue", 1.25, "Scale Factor");
    assert.equal(properties.upscaleValue, 1.25);
    assert.equal(c.backendFallbackWidgets.upscaleValue.value,1.25);
    assert.equal(projections, 1);
    properties.rescaleMode = "megapixels";
    await dialog.applyCustomValue("targetMegapixels", 3, "Megapixels");
    assert.equal(properties.targetMegapixels, 3);
    assert.equal(c.backendFallbackWidgets.targetMegapixels.value,3);
    assert.equal(projections, 2);
});

test("model calculation publishes the rescale for actual committed dimensions", async () => {
    const c = Object.assign({}, calculationMethods, {
        node:{properties:{selectedCategory:"Standard",useCustomCalc:true,rescaleMode:"megapixels",targetMegapixels:2}},
        widthWidget:{value:512},heightWidget:{value:512},rescaleValueWidget:{},
        requestBackendCalculation:async()=>({width:40000,height:512,rescale_factor:Math.sqrt(2e6/(40000*512))}),
        setDimensions(w,h,options){assert.equal(options.updateBackend,false);this.widthWidget.value=Math.min(w,32768);this.heightWidget.value=h;return true;}
    });
    assert.equal(await c.applyDimensionChange(1024,512),true);
    assert.equal(c.rescaleValueWidget.value,Math.sqrt(2e6/(32768*512)));
});

test("response validation rejects coerced success fields and preserves zero factor", async t => {
    const good={ok:true,width:640,height:480,rescale_factor:0};
    let data=good;
    t.mock.method(globalThis,"fetch",async()=>({ok:true,json:async()=>data}));
    const c=Object.assign({},calculationMethods,canvasMethods,{
        node:{properties:{selectedCategory:"",rescaleMode:"manual",upscaleValue:0}},widthWidget:{value:512},heightWidget:{value:512},
        rescaleValueWidget:{value:1},syncBackendFallbackWidgets(){},requestCanvasUpdate(){}
    });
    for(const invalid of [{ok:"false"},{width:true},{height:[512]},{width:0.1},{width:Number.MAX_SAFE_INTEGER+1},{height:"480"},{rescale_factor:false},{rescale_factor:""},{rescale_factor:null},{rescale_factor:-1},{selected_preset:7}]){
        data={...good,...invalid};
        assert.equal(await c.requestBackendCalculation("auto_resize",{},{silent:true}),null,JSON.stringify(invalid));
        if(!Object.hasOwn(invalid,"ok"))assert.equal(c.applyBackendCalculationResult(data),false);
        assert.deepEqual([c.widthWidget.value,c.heightWidget.value],[512,512]);
    }
    data=good;
    const valid=await c.requestBackendCalculation("auto_resize");
    assert.equal(c.applyBackendCalculationResult(valid),true);
    assert.deepEqual([c.widthWidget.value,c.heightWidget.value,c.rescaleValueWidget.value],[640,480,0]);
});

test("exact latent edits and equal-payload restore invalidate pending requests", {timeout:2000}, async t => {
    const pending=[];
    t.mock.method(globalThis,"fetch",()=>new Promise((resolve,reject)=>pending.push({resolve,reject})));
    const c=Object.assign({},nodeLifecycleMethods,calculationMethods,formatEditorMethods,{
        node:{properties:{selectedCategory:"",formatSizing:"exact",rescaleMode:"manual",upscaleValue:1},inputs:[]},
        widthWidget:{value:512},heightWidget:{value:512},latentTypeWidget:{value:"latent_4x8"},requestCanvasUpdate(){}
    });
    const good={ok:true,json:async()=>({ok:true,width:512,height:512,rescale_factor:1})};
    let p=c.requestBackendCalculation("auto_resize");
    assert.equal(c.changeLatentFormat("latent_128x16"),true);
    pending[0].resolve(good);
    assert.equal(await p,STALE_CALCULATION);
    p=c.requestBackendCalculation("auto_resize",{}, {silent:true});
    c.restoreWidgetState();
    pending[1].reject(new Error("offline"));
    assert.equal(await p,STALE_CALCULATION);
    p=c.requestBackendCalculation("auto_resize");
    pending[2].resolve(good);
    assert.equal((await p).width,512);
});

test("obsolete resolution dialog operations cannot commit or close a replacement", async () => {
    const pending=[], writes=[];
    const c={node:{properties:{targetResolution:1080}},validateWidgets:()=>true,
        requestBackendCalculation:()=>new Promise(resolve=>pending.push(resolve)),
        commitScalingSetting(key,value){writes.push(value);this.node.properties[key]=value;}};
    const dialog=new CustomValueDialogManager(c);
    const open=()=>{dialog.inputDialogActive=true;dialog.closeWrapper=()=>{dialog.inputDialogActive=false;dialog.closeWrapper=null;};};
    const reply=value=>({target_resolution:value});
    open();
    const cancelled=dialog.applyCustomValue("targetResolution",2,"Resolution Scale");
    dialog.closeCustomInputDialog();
    open();
    const replacement=dialog.applyCustomValue("targetResolution",3,"Resolution Scale");
    pending[0](reply(720));await cancelled;
    assert.equal(dialog.inputDialogActive,true);
    assert.deepEqual(writes,[]);
    const latest=dialog.applyCustomValue("targetResolution",4,"Resolution Scale");
    pending[1](STALE_CALCULATION);await replacement;
    assert.equal(dialog.inputDialogActive,true);
    pending[2](reply(1440));await latest;
    assert.deepEqual(writes,[1440]);
    assert.equal(dialog.inputDialogActive,false);
    open();
    const failure=dialog.applyCustomValue("targetResolution",2,"Resolution Scale");
    pending[3](null);await failure;
    assert.deepEqual(writes,[1440]);
    assert.equal(dialog.inputDialogActive,false);
    open();
    const stale=dialog.applyCustomValue("targetResolution",2,"Resolution Scale");
    pending[4](STALE_CALCULATION);await stale;
    assert.deepEqual(writes,[1440]);
    assert.equal(dialog.inputDialogActive,false);
});

test("explicit calculation cancellation supersedes a queued auto-detection retry",()=>{
    const c=Object.assign({},calculationMethods,autoDetectMethods,{_sourceObservation:{state:"queued"},_calculationRequest:new AbortController()});
    const pending=c._calculationRequest;
    c.cancelBackendCalculation();
    assert.equal(c._sourceObservation.state,"manual");
    assert.equal(c._calculationRequest,null);
    assert.equal(pending.signal.aborted,true);
});

function detectionFixture(t) {
    const pending=[],commits=[];
    t.mock.method(globalThis,"fetch",(_url,options)=>new Promise((resolve,reject)=>{
        pending.push({resolve,options});
        options.signal.addEventListener("abort",()=>reject(Error("aborted")),{once:true});
    }));
    const source={id:9,type:"LayerForgeNode",canvasWidget:{canvas:{outputAreaBounds:{width:640,height:480}}}};
    const node={id:7,graph:{},properties:{autoDetect:true,selectedCategory:""},inputs:[{name:"input_image",type:"IMAGE",link:1}],
        getInputNode:()=>source,getInputLink:i=>({id:node.inputs[i].link,origin_id:9,origin_slot:0})};
    const c=Object.assign({},calculationMethods,autoDetectMethods,nodeLifecycleMethods,{
        node,widthWidget:{value:512},heightWidget:{value:512},
        workspaceSurface:{widget:{hidden:false},dispose(){},resume(){},requestDraw(){},cancelGesture(){}},
        startAutoDetect(){},resizeWorkspace(){},requestCanvasUpdate(){},
        applyBackendCalculationResult(result){commits.push(result.width);this.widthWidget.value=result.width;this.heightWidget.value=result.height;return true;}
    });
    const reply=(i,width,height=480)=>pending[i].resolve({ok:true,json:async()=>({ok:true,width,height,rescale_factor:1})});
    return {c,source,pending,commits,reply};
}

for (const transition of ["remove/readd","linked/unlinked","disable/enable","configure","manual","source"]) {
    test("actual calculation ownership survives "+transition,{timeout:2000},async t=>{
        const {c,source,pending,commits,reply}=detectionFixture(t);
        const first=c.checkForImageDimensions();
        assert.equal(pending.length,1);
        let manual;
        if(transition==="remove/readd")c.disposeWorkspace();
        else if(transition==="linked/unlinked"){c.node.inputs.push({name:"width",type:"INT",link:2});c.syncNativeWidgetVisibility();}
        else if(transition==="disable/enable"){c.node.properties.autoDetect=false;c.stopAutoDetect();}
        else if(transition==="configure")c.prepareAutoDetectWorkflowRestore();
        else if(transition==="manual")manual=c.requestBackendCalculation("auto_resize");
        else {source.canvasWidget.canvas.outputAreaBounds.width=800;c.observeSource();}
        assert.equal(pending[0].options.signal.aborted,true);
        await first;
        assert.deepEqual(commits,[]);
        if(transition==="remove/readd")c._disposed=false;
        if(transition==="linked/unlinked")c.node.inputs.pop();
        if(transition==="disable/enable")c.node.properties.autoDetect=true;
        if(manual){reply(1,800);await manual;assert.equal(pending[1].options.signal.aborted,false);}
        const resumed=c.checkForImageDimensions();
        if(transition==="manual"||transition==="configure"){
            await resumed;assert.equal(pending.length,transition==="manual"?2:1);assert.deepEqual(commits,[]);return;
        }
        assert.equal(pending.length,2);
        reply(1,transition==="source"?800:640);await resumed;
        assert.equal(c.node.properties.autoDetectSource,"frontend");
        await c.checkForImageDimensions();assert.equal(pending.length,2);
    });
}

test("toggle suspension preserves acknowledgment and observes a changed source",async t=>{
    const {c,source,pending,commits,reply}=detectionFixture(t);
    const toggle=()=>interactionMethods.handleToggleClick.call(c,"autoDetectToggle");
    const first=c.checkForImageDimensions();reply(0,640);await first;
    assert.equal(c.node.properties.autoDetectSource,"frontend");
    toggle();assert.equal(c.node.properties.autoDetect,false);
    toggle();assert.equal(c.node.properties.autoDetect,true);
    await c.checkForImageDimensions();assert.equal(pending.length,1);
    assert.equal(c.node.properties.autoDetectSource,"frontend");
    toggle();
    source.canvasWidget.canvas.outputAreaBounds.width=800;
    toggle();const changed=c.checkForImageDimensions();
    assert.equal(pending.length,2);reply(1,800);await changed;
    assert.deepEqual(commits,[640,800]);assert.equal(c.node.properties.autoDetectSource,"frontend");
});

test("manual transport owns request while new observation waits",async t=>{
    const {c,pending,commits,reply}=detectionFixture(t);
    const manual=c.requestBackendCalculation("auto_resize");
    await c.checkForImageDimensions();assert.equal(pending.length,1);
    assert.equal(pending[0].options.signal.aborted,false);
    reply(0,512);await manual;
    const detection=c.checkForImageDimensions();assert.equal(pending.length,2);
    reply(1,640);await detection;assert.deepEqual(commits,[640]);
});

for(const transition of ["remove/readd","manual","source"]){
    test("settled transport cannot commit after "+transition,{timeout:2000},async t=>{
        const {c,source,pending,commits,reply}=detectionFixture(t);
        const first=c.checkForImageDimensions();reply(0,640);
        for(let i=0;c._calculationRequest&&i<20;i++)await Promise.resolve();
        assert.equal(c._calculationRequest,null);
        assert.equal(c._sourceObservation.state,"pending");
        let manual;
        if(transition==="manual")manual=c.requestBackendCalculation("auto_resize");
        else if(transition==="remove/readd")c.disposeWorkspace();
        else source.canvasWidget.canvas.outputAreaBounds.width=800;
        await first;assert.deepEqual(commits,[]);
        if(manual){reply(1,512);await manual;await c.checkForImageDimensions();assert.equal(pending.length,2);return;}
        c._disposed=false;
        const resumed=c.checkForImageDimensions();assert.equal(pending.length,2);
        reply(1,transition==="source"?800:640);await resumed;
        assert.deepEqual(commits,[transition==="source"?800:640]);
    });
}

test("native connection notifications resample only the effective input",async t=>{
    const {c,pending,commits,reply}=detectionFixture(t);
    Object.assign(c.node,{widgets:[{name:"width",value:512},{name:"height",value:512},{name:"auto_detect",value:true}],outputs:[{name:"width",links:[]}],size:[600,800],pos:[0,0],flags:{}});
    c.node.inputs.push({name:"input_image",type:"IMAGE",link:null});
    c.setupNode();
    c.workspaceSurface={widget:{hidden:false},requestDraw(){},cancelGesture(){}};
    c.startAutoDetect=()=>c.observeSource();
    const first=c.checkForImageDimensions();reply(0,640);await first;
    c.node.outputs[0].links=[3];c.node.onConnectionsChange(2,0,true,{id:3},c.node.outputs[0]);
    c.node.inputs[1].link=4;c.node.onConnectionsChange(1,1,true,{id:4},c.node.inputs[1]);
    await c.checkForImageDimensions();assert.equal(pending.length,1);
    c.node.inputs[0].link=null;c.node.onConnectionsChange(1,0,false,{id:1},c.node.inputs[0]);
    const changed=c.checkForImageDimensions();assert.equal(pending.length,2);reply(1,640);await changed;
    assert.deepEqual(commits,[640,640]);
});

test("new frontend serializes an explicit absent profile and never falls back to legacy JSON on serialization failure", () => {
    const cyclic = {width: 1024, height: 1024};
    cyclic.self = cyclic;
    const context = {
        node: {properties: {selectedCategory: "Custom"}},
        getAllPresets: () => ({Custom: {Visible: {width: 640, height: 480}}, Flux: {Broken: cyclic}})
    };
    const custom = JSON.parse(calculationMethods.getCategoryPresetsJSON.call(context));
    assert.equal(custom[CALCULATION_CONFIG_KEYS.version], 1);
    assert.equal(custom[CALCULATION_CONFIG_KEYS.profile], null);
    assert.deepEqual(custom[CALCULATION_CONFIG_KEYS.presets], {Visible: {width: 640, height: 480}});
    const failed = JSON.parse(calculationMethods.getCategoryPresetsJSON.call(context, "Flux"));
    assert.equal(failed[CALCULATION_CONFIG_KEYS.version], 1);
    assert.equal(failed[CALCULATION_CONFIG_KEYS.profile].strategy, "flux_like");
    assert.deepEqual(failed[CALCULATION_CONFIG_KEYS.presets], {});
});
