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


test("calculation preset JSON includes every visible group and keeps nominal values",()=>{
    const context={getAllPresets:()=>({General:{Hidden:{width:1024,height:1024,isHidden:true},
        Visible:{width:1280,height:720}},Custom:{Visible:{width:915,height:1144,isCustom:true}}})};
    assert.deepEqual(JSON.parse(calculationMethods.getVisiblePresetsJSON.call(context)),[
        {group:"General",name:"Visible",width:1280,height:720},
        {group:"Custom",name:"Visible",width:915,height:1144}
    ]);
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
        setDimensions() {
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


test("payload distinguishes source geometry and committed base and carries native grid/lock",()=>{
    const context={node:{properties:{upscaleValue:2.5,targetResolution:720,targetMegapixels:1.5,
        rescaleMode:"megapixels",autoFitOnChange:true,autoResizeOnChange:false}},
        widthWidget:{value:1200},heightWidget:{value:900},getResolutionGrid:()=>16,
        resolutionIntentWidget:{value:JSON.stringify({v:1,lock:"width",target:1200,action:{kind:"pair",width:1200,height:900}})},
        getVisiblePresetsJSON:()=> "[]"};
    const p=calculationMethods.buildCalculationPayload.call(context,"auto_detect",{width:"640",height:480,
        upscaleValue:-5,target_resolution:0,targetMegapixels:-1,rescale_mode:"manual"});
    assert.deepEqual(p.current,[1200,900]);
    assert.deepEqual([p.width,p.height,p.divisor],[640,480,16]);
    assert.equal(p.resolution_intent,context.resolutionIntentWidget.value);
    assert.deepEqual([p.upscale_value,p.target_resolution,p.target_megapixels,p.rescale_mode],[0,1080,0,"manual"]);
    assert.equal(p.auto_fit_on_change,true);
    assert.equal(p.auto_resize_on_change,false);
    for(const key of ["selected_category","snap_value","smart_fit","preserve_scaling_snap","auto_snap_on_change"])
        assert.equal(Object.hasOwn(p,key),false);
});

const actionReply=(width,height,base=[512,512])=>({kind:"automation",base,automatic:true,steps:[{kind:"detect",width,height}]});
const transportDefaults={getResolutionGrid:()=>8,getVisiblePresetsJSON:()=>"[]"};
test("backend calculation discards out-of-order results and changed live state",{timeout:2000},async t=>{
    const pending=[];
    t.mock.method(globalThis,"fetch",(_url,options)=>new Promise(resolve=>pending.push({resolve,options})));
    const c=Object.assign({},calculationMethods,transportDefaults,{
        node:{properties:{selectedPresetGroup:""}},
        widthWidget:{value:1024},heightWidget:{value:768}
    });
    const reply=width=>({ok:true,json:async()=>({ok:true,width,height:768,rescale_factor:1,target_resolution:720,resolution_action:actionReply(width,768)})});
    const first=c.requestBackendCalculation("auto_fit");
    const second=c.requestBackendCalculation("auto_resize");
    assert.equal(pending[0].options.signal.aborted,true);
    pending[1].resolve(reply(2048));
    assert.equal((await second).width,2048);
    pending[0].resolve(reply(512));
    assert.equal(await first,STALE_CALCULATION);
    const third=c.requestBackendCalculation("auto_fit");
    c.widthWidget.value=1536;
    pending[2].resolve(reply(512));
    assert.equal(await third,STALE_CALCULATION);
    const fourth=c.requestBackendCalculation("target_resolution_from_scale",{scale_value:2.5});
    assert.equal(JSON.parse(pending[3].options.body).scale_value,2.5);
    c.cancelBackendCalculation();
    pending[3].resolve(reply(512));
    assert.equal(await fourth,STALE_CALCULATION);
});

test("preset uses nominal dimensions without retired model rules and rejects incompatible locks",async()=>{
    const c=Object.assign({},canvasMethods,calculationMethods,formatEditorMethods,{
        node:{properties:{selectedPresetGroup:"Standard",selectedPreset:"old",useCustomCalc:true,valueX:640,valueY:480}},
        widthWidget:{value:640},heightWidget:{value:480},latentTypeWidget:{value:"latent_128x16"},resolutionIntentWidget:{value:""},
        getAllPresets:()=>({Standard:{new:{width:1920,height:1080}}}),
        requestBackendCalculation(){assert.fail("preset must not execute model heuristics");},
        syncBackendFallbackWidgets(){},requestCanvasUpdate(){}
    });
    c.toggleResolutionLock("width");
    const before=c.resolutionIntentWidget.value;
    assert.equal(await c.applyPreset("Standard","new"),false);
    assert.deepEqual(c.currentResolution(),[640,480]);
    assert.equal(c.resolutionIntentWidget.value,before);
    c.toggleResolutionLock("width");
    assert.equal(await c.applyPreset("Standard","new"),true);
    assert.deepEqual(c.currentResolution(),[1920,1072]);
    assert.deepEqual(c.getResolutionIntent().action,{kind:"preset",width:1920,height:1080});
    assert.deepEqual(c.getSelectedPreset(),{group:"Standard",name:"new",width:1920,height:1080,adjusted:true});
    assert.equal(c.changeLatentFormat("latent_4x8"),true);
    assert.deepEqual(c.currentResolution(),[1920,1080]);
    assert.deepEqual(c.getSelectedPreset(),{group:"Standard",name:"new",width:1920,height:1080,adjusted:false});
    assert.equal(c.changeLatentFormat("latent_128x16"),true);
    assert.deepEqual(c.currentResolution(),[1920,1072]);
    assert.equal(c.getSelectedPreset().adjusted,true);
    assert.equal(c.commitResolution({kind:"height",value:1200}),true);
    assert.equal(c.getSelectedPreset(),null);
    assert.equal(c.node.properties.selectedPreset,null);
});

test("obsolete rejected transport cannot trigger dimension fallback; current rejection still can", async t => {
    const pending = [];
    t.mock.method(globalThis, "fetch", () => new Promise((_resolve, reject) => pending.push(reject)));
    const c = Object.assign({}, calculationMethods, transportDefaults, {
        node: {properties: {selectedPresetGroup: ""}}, widthWidget: {value: 640}, heightWidget: {value: 480}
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
    const c = Object.assign({}, calculationMethods, transportDefaults, {
        node: {properties: {selectedPresetGroup: "", targetResolution: Infinity, targetMegapixels: NaN, upscaleValue: Infinity}},
        widthWidget: {value: Infinity}, heightWidget: {value: 480}
    });
    const p = c.buildCalculationPayload("rescale", {scale_value: Infinity});
    assert.deepEqual([p.width, p.height, p.target_resolution, p.target_megapixels, p.upscale_value, p.scale_value], [1, 480, 1080, 2, 1, 1]);
    assert.deepEqual(JSON.parse(JSON.stringify(p)), p);
});

test("local and backend rescale share widget projection without accepting a missing factor", () => {
    const c = Object.assign({}, calculationMethods, transportDefaults, {
        node: {properties: {rescaleMode: "manual", upscaleValue: 1.5}},
        rescaleModeWidget: {}, rescaleValueWidget: {}
    });
    c.updateRescaleValue();
    assert.equal(c.rescaleValueWidget.value, 1.5);
    assert.equal(c.node.properties.rescaleValue, 1.5);
    c.applyRescaleResult({rescale_factor: null});
    assert.equal(c.rescaleValueWidget.value, 1.5);
    c.applyRescaleResult({rescale_factor: 200});
    assert.equal(c.rescaleValueWidget.value, 200);
    assert.equal(c.node.properties.rescaleValue, 200);
    assert.equal(c.rescaleModeWidget.value, "manual");
});

test("backend result with invalid dimensions is a failure, not a successful commit", async t => {
    t.mock.method(globalThis, "fetch", async () => ({ok:true,json:async()=>({ok:true,width:null,height:480,rescale_factor:1})}));
    const c = Object.assign({}, calculationMethods, transportDefaults, {node:{properties:{selectedPresetGroup:""}},widthWidget:{value:640},heightWidget:{value:480}});
    assert.equal(await c.requestBackendCalculation("auto_resize", {}, {silent:true}), null);
});

test("automation rejects a mismatched server result and projects output only after atomic commit",()=>{
    const c=Object.assign({},canvasMethods,calculationMethods,{node:{properties:{rescaleMode:"megapixels",targetMegapixels:2}},
        widthWidget:{value:512},heightWidget:{value:512},resolutionIntentWidget:{value:""},rescaleValueWidget:{},
        syncBackendFallbackWidgets(){},requestCanvasUpdate(){}});
    const result={width:32768,height:512,rescale_factor:Math.sqrt(2e6/(32768*512)),resolution_action:actionReply(40000,512)};
    assert.equal(c.applyBackendCalculationResult({...result,width:40000}),false);
    assert.deepEqual(c.currentResolution(),[512,512]);
    assert.equal(c.applyBackendCalculationResult(result),true);
    assert.equal(c.rescaleValueWidget.value,Math.sqrt(2e6/(32768*512)));
});

test("custom resolution response must contain a finite positive target", async t => {
    t.mock.method(globalThis, "fetch", async () => ({ok:true,json:async()=>({ok:true,width:640,height:480,target_resolution:null})}));
    const c = Object.assign({}, calculationMethods, transportDefaults, {node:{properties:{selectedPresetGroup:""}},widthWidget:{value:640},heightWidget:{value:480}});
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
    await dialog.applyCustomValue("upscaleValue", 1.25);
    assert.equal(properties.upscaleValue, 1.25);
    assert.equal(c.backendFallbackWidgets.upscaleValue.value,1.25);
    assert.equal(projections, 1);
    properties.rescaleMode = "megapixels";
    await dialog.applyCustomValue("targetMegapixels", 3);
    assert.equal(properties.targetMegapixels, 3);
    assert.equal(c.backendFallbackWidgets.targetMegapixels.value,3);
    assert.equal(projections, 2);
});

test("response validation rejects coerced success fields and preserves zero factor", async t => {
    const good={ok:true,width:640,height:480,rescale_factor:0,resolution_action:actionReply(640,480)};
    let data=good;
    t.mock.method(globalThis,"fetch",async()=>({ok:true,json:async()=>data}));
    const c=Object.assign({},calculationMethods,canvasMethods,transportDefaults,{
        node:{properties:{selectedPresetGroup:"",rescaleMode:"manual",upscaleValue:0}},widthWidget:{value:512},heightWidget:{value:512},
        rescaleValueWidget:{value:1},syncBackendFallbackWidgets(){},requestCanvasUpdate(){}
    });
    for(const invalid of [{ok:"false"},{width:true},{height:[512]},{width:0.1},{width:Number.MAX_SAFE_INTEGER+1},{height:"480"},{rescale_factor:false},{rescale_factor:""},{rescale_factor:null},{rescale_factor:-1},{selected_preset_identity:7}]){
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
    const c=Object.assign({},nodeLifecycleMethods,calculationMethods,canvasMethods,formatEditorMethods,{getVisiblePresetsJSON:()=>"[]",
        node:{properties:{selectedPresetGroup:"",formatSizing:"exact",rescaleMode:"manual",upscaleValue:1},inputs:[]},
        widthWidget:{value:512},heightWidget:{value:512},latentTypeWidget:{value:"latent_4x8"},requestCanvasUpdate(){}
    });
    const good={ok:true,json:async()=>({ok:true,width:512,height:512,rescale_factor:1,resolution_action:actionReply(512,512)})};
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
    const c={node:{properties:{targetResolution:1080}},widthWidget:{value:640},heightWidget:{value:480},validateWidgets:canvasMethods.validateWidgets,
        requestBackendCalculation:()=>new Promise(resolve=>pending.push(resolve)),
        commitScalingSetting(key,value){writes.push(value);this.node.properties[key]=value;}};
    const dialog=new CustomValueDialogManager(c);
    const open=()=>{dialog.inputDialogActive=true;dialog.closeWrapper=()=>{dialog.inputDialogActive=false;dialog.closeWrapper=null;};};
    const reply=value=>({target_resolution:value,width:640,height:480});
    open();
    const cancelled=dialog.applyCustomValue("targetResolution",2);
    dialog.closeCustomInputDialog();
    open();
    const replacement=dialog.applyCustomValue("targetResolution",3);
    pending[0](reply(720));await cancelled;
    assert.equal(dialog.inputDialogActive,true);
    assert.deepEqual(writes,[]);
    const latest=dialog.applyCustomValue("targetResolution",4);
    pending[1](STALE_CALCULATION);await replacement;
    assert.equal(dialog.inputDialogActive,true);
    pending[2](reply(1440));await latest;
    assert.deepEqual(writes,[1440]);
    assert.equal(dialog.inputDialogActive,false);
    open();
    const failure=dialog.applyCustomValue("targetResolution",2);
    pending[3](null);await failure;
    assert.deepEqual(writes,[1440]);
    assert.equal(dialog.inputDialogActive,true);
    const stale=dialog.applyCustomValue("targetResolution",2);
    pending[4](STALE_CALCULATION);await stale;
    assert.deepEqual(writes,[1440]);
    assert.equal(dialog.inputDialogActive,true);
    dialog.closeCustomInputDialog();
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
    const node={id:7,graph:{},properties:{autoDetect:true,selectedPresetGroup:""},inputs:[{name:"input_image",type:"IMAGE",link:1}],
        getInputNode:()=>source,getInputLink:i=>({id:node.inputs[i].link,origin_id:9,origin_slot:0})};
    const c=Object.assign({},calculationMethods,autoDetectMethods,nodeLifecycleMethods,transportDefaults,{
        node,widthWidget:{value:512},heightWidget:{value:512},
        workspaceSurface:{widget:{hidden:false},dispose(){},resume(){},requestDraw(){},cancelGesture(){}},
        startAutoDetect(){},resizeWorkspace(){},requestCanvasUpdate(){},
        applyBackendCalculationResult(result){commits.push(result.width);this.widthWidget.value=result.width;this.heightWidget.value=result.height;return true;}
    });
    const reply=(i,width,height=480)=>pending[i].resolve({ok:true,json:async()=>({ok:true,width,height,rescale_factor:1,resolution_action:actionReply(width,height)})});
    return {c,source,pending,commits,reply};
}

test("factor conversion can finish or cancel independently of image adoption",async t=>{
    const {c,source,pending,commits,reply}=detectionFixture(t);
    c.validateWidgets=canvasMethods.validateWidgets;
    const dialog=new CustomValueDialogManager(c);
    const convert=()=>dialog.applyCustomValue("targetResolution",2);
    const converted=(i,width=512,height=512,target=768)=>pending[i].resolve({
        ok:true,json:async()=>({ok:true,width,height,rescale_factor:1,target_resolution:target})});
    const image=c.checkForImageDimensions();
    const cancelled=convert();
    dialog.closeCustomInputDialog();
    assert.equal(pending[0].options.signal.aborted,false);
    assert.equal(pending[1].options.signal.aborted,true);
    assert.equal(await cancelled,false);
    const first=convert();
    converted(2);
    assert.equal(await first,true);
    assert.equal(c.node.properties.targetResolution,768);
    reply(0,640);await image;
    assert.deepEqual(commits,[640]);
    const stale=convert();
    source.canvasWidget.canvas.outputAreaBounds.width=800;
    const next=c.checkForImageDimensions();
    // Both transports settle before either consumer resumes.
    reply(4,800);converted(3,640,480,831);
    await next;
    assert.deepEqual(commits,[640,800]);
    assert.equal(await stale,false);
    assert.equal(c.node.properties.targetResolution,768);
});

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

test("preset transport extracts nominal values without serializing incidental custom object data",()=>{
    const cyclic={width:1024,height:1024};cyclic.self=cyclic;
    const context={getAllPresets:()=>({Custom:{Visible:{width:640,height:480}},Other:{Cyclic:cyclic}})};
    assert.deepEqual(JSON.parse(calculationMethods.getVisiblePresetsJSON.call(context)),[
        {group:"Custom",name:"Visible",width:640,height:480},{group:"Other",name:"Cyclic",width:1024,height:1024}
    ]);
});

test("future scale settings do not discard an image event in flight",async t=>{
    const {c,pending,commits,reply}=detectionFixture(t);
    const reading=c.checkForImageDimensions();
    c.commitScalingSetting("upscaleValue",2);
    c.handleNativePropertyChange("upscaleValue");
    c.node.properties.autoResizeOnChange=true;
    assert.equal(pending[0].options.signal.aborted,false);
    reply(0,640);
    await reading;
    assert.deepEqual(commits,[640]);
});
