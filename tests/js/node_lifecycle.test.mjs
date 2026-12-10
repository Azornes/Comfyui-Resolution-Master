import assert from "node:assert/strict";
import { test } from "node:test";
import { nodeLifecycleMethods } from "../../js/node/resolution_master_node_lifecycle.js";
import { canvasMethods } from "../../js/canvas/resolution_master_canvas_methods.js";
import { formatEditorMethods } from "../../js/interaction/format_editor_methods.js";
import { autoDetectMethods } from "../../js/auto_detect/auto_detect_methods.js";
import { calculationMethods } from "../../js/calculations/resolution_master_calculation_methods.js";
import { presetCategories } from "../../js/presets/preset_categories.js";

function fixture(overrides={}) {
    const node={id:5,size:[600,800],pos:[0,0],properties:{},flags:{},inputs:[],outputs:[],
        widgets:[{name:"width",value:1024},{name:"height",value:768},{name:"mode",value:"Manual"},
            {name:"auto_detect",value:false},{name:"target_resolution",value:720}],
        setSize(size){this.size=[...size];},
        ...overrides};
    const c=Object.assign({},nodeLifecycleMethods,{node,
        requestCanvasUpdate(){},stopAutoDetect(){},cancelBackendCalculation(){}});
    c.initializeProperties();
    return c;
}

test("initialization keeps saved properties and canonical package metadata",()=>{
    const c=fixture({properties:{valueX:900}});
    assert.equal(c.node.properties.valueX,900);
    assert.equal(c.node.properties.valueY,512);
    assert.equal(c.node.properties.aux_id,"Azornes/Comfyui-Resolution-Master");
    c.node.properties={cnr_id:"registry-node"};
    const saved={properties:{cnr_id:"registry-node"}};
    c.ensureCanonicalPackageMetadata(saved);
    assert.equal(saved.properties.aux_id,undefined);
    assert.equal(c.node.properties.aux_id,undefined);
});

test("new nodes default to Compact and saved explicit view preferences are preserved",()=>{
    const fresh=fixture();
    assert.equal(fresh.isCompactWorkspace(),true);
    assert.equal(fresh.calculateNeededHeight(),474);
    for(const compact of [false,true]){
        const c=fixture({properties:{section_extraControls_collapsed:compact}});
        assert.equal(c.isCompactWorkspace(),compact);
        c.initializeProperties();
        assert.equal(c.isCompactWorkspace(),compact);
    }
});

test("native fallback does not hide schema widgets or replace existing callbacks",()=>{
    const calls=[];
    const c=fixture({onConfigure(){calls.push("configure");},onSerialize(data){data.original=true;},onRemoved(){calls.push("removed");}});
    c.setupNode(); // No DOM available in Node.js: native fallback.
    assert.equal(c.workspaceSurface,null);
    assert.ok(c.node.widgets.every(w=>!w.hidden));
    c.node.widgets[0].value=2048;
    c.node.onConfigure({});
    assert.equal(c.node.properties.valueX,2048);
    const data={properties:{}};
    c.node.onSerialize(data);
    assert.equal(data.original,true);
    assert.equal(data.properties.aux_id,"Azornes/Comfyui-Resolution-Master");
    c.node.onRemoved();
    assert.deepEqual(calls,["configure","removed"]);
    assert.equal(c._disposed,true);
});

test("linked schema parameters use native controls and preserve unrelated extension widgets",()=>{
    const unrelated={name:"third_party",hidden:false};
    const c=Object.assign(fixture({inputs:[{name:"input_image",type:"IMAGE",link:1},{name:"model",type:"MODEL",link:2},{name:"width",link:null}]}),autoDetectMethods);
    c.node.widgets.push(unrelated);
    c.bindBackendWidgets();
    const custom={name:"resolution_master_ui",hidden:false};
    c.workspaceSurface={widget:custom};
    let cancelled=0;
    c.cancelBackendCalculation=()=>cancelled++;
    c.syncNativeWidgetVisibility();
    assert.equal(custom.hidden,false);
    assert.equal(c.widthWidget.hidden,true);
    assert.equal(unrelated.hidden,false);
    c.node.inputs[2].link=3;
    c.syncNativeWidgetVisibility();
    assert.equal(custom.hidden,true);
    assert.equal(c.widthWidget.hidden,false);
    assert.equal(cancelled,1);
    c.node.inputs[2].link=null;
    c.syncNativeWidgetVisibility();
    assert.equal(custom.hidden,false);
    assert.equal(c.widthWidget.hidden,true);
});

test("mode and focus controls request native sizing only on explicit changes",()=>{
    const c=fixture({properties:{section_extraControls_collapsed:false}});
    c.bindBackendWidgets();
    let draws=0;
    c.workspaceSurface={requestDraw(){draws++;}};
    c.activeFormatTab="scaling";
    const before=[c.widthWidget.value,c.heightWidget.value,c.node.properties.rescaleMode];
    c.setFocusMode(true);
    assert.deepEqual([c.widthWidget.value,c.heightWidget.value,c.node.properties.rescaleMode],before);
    assert.equal(c.activeFormatTab,"scaling");
    c.setFocusMode(true);
    assert.equal(c.node.properties.section_extraControls_collapsed,true);
    assert.deepEqual(c.node.size,[600,474]);
    c.setWorkspaceMode("Manual Sliders");
    assert.equal(c.modeWidget.value,"Manual Sliders");
    assert.deepEqual(c.node.size,[600,145]);
    c.setWorkspaceMode("Manual");
    c.setFocusMode(false);
    assert.equal(c.node.size[1],800);
    assert.equal(draws,4);
});

test("cleanup is idempotent and stops async work before releasing the DOM surface",()=>{
    const calls=[];
    const c=fixture();
    c.stopAutoDetect=options=>calls.push(["stop",options]);
    c.cancelBackendCalculation=()=>calls.push("unexpected second cancel");
    c.workspaceSurface={dispose:()=>calls.push("dispose")};
    c.disposeWorkspace();
    c.disposeWorkspace();
    assert.deepEqual(calls,[["stop",{cancelAll:true}],"dispose"]);
});

test("view transition has one persisted state, preserves requested expanded size and brackets history",()=>{
    const calls=[];
    const c=fixture({size:[700,1200],properties:{section_extraControls_collapsed:false},graph:{beforeChange(){calls.push("before");},afterChange(){calls.push("after");}},updateArea(){calls.push("area");}});
    c.workspaceSurface={requestDraw(){},cancelGesture(){calls.push("cancel");}};
    assert.equal(c.setFocusMode(true),true);
    assert.equal(c.isCompactWorkspace(),true);
    assert.equal(c.node.properties.workspaceExpandedHeight,1200);
    assert.ok(c.node.size[1]<600);
    assert.equal(c.setFocusMode(true),false);
    c.setFocusMode(false);
    assert.deepEqual(c.node.size,[700,1200]);
    assert.deepEqual(calls,["before","cancel","area","after","before","cancel","area","after"]);
    c.node.properties.section_extraControls_collapsed=true;
    c.handleNativePropertyChange("section_extraControls_collapsed");
    assert.ok(c.node.size[1]<600);
    assert.equal(calls.filter(s=>s==="before").length,2);
    assert.throws(()=>c.withWorkspaceChange(()=>{throw Error("failure");}),/failure/);
    assert.equal(calls.at(-1),"after");
});
test("native parameter fallback preserves the persisted compact preference",()=>{
    const c=fixture({properties:{section_extraControls_collapsed:true},inputs:[{name:"width",type:"INT",link:7}]});
    c.bindBackendWidgets();c.workspaceSurface={widget:{hidden:false},requestDraw(){}};
    c.syncNativeWidgetVisibility();assert.ok(c.workspaceSurface.widget.hidden);
    assert.ok(c.isCompactWorkspace());
    c.node.inputs[0].link=null;c.syncNativeWidgetVisibility();
    assert.equal(c.workspaceSurface.widget.hidden,false);assert.equal(c.node.size[1],474);
    assert.ok(c.isCompactWorkspace());
});

 test("modern host canvas transaction events are paired on the owning graph",()=>{
    const c=fixture(),calls=[];const graph={beforeChange(){calls.push("graph-before");},afterChange(){calls.push("graph-after");}};
    c.node.graph=graph;c.app={canvas:{graph,emitBeforeChange(){calls.push("canvas-before");},emitAfterChange(){calls.push("canvas-after");}}};
    c.withWorkspaceChange(()=>calls.push("change"));
    assert.deepEqual(calls,["graph-before","canvas-before","change","canvas-after","graph-after"]);
    calls.length=0;c.app.canvas.graph={};c.withWorkspaceChange(()=>calls.push("change"));
    assert.deepEqual(calls,["graph-before","change","graph-after"]);
 });

test("restored invalid scaling widget values normalize without overwriting linked native authority",()=>{
    const c=fixture();
    c.node.widgets.push({name:"upscale_value",value:Infinity},{name:"target_megapixels",value:0});
    c.bindBackendWidgets();
    c.restoreWidgetState();
    assert.equal(c.backendFallbackWidgets.upscaleValue.value,1);
    assert.equal(c.node.properties.upscaleValue,1);
    assert.equal(c.node.properties.targetMegapixels,0);
    c.node.inputs=[{name:"upscale_value",type:"FLOAT",link:9}];
    c.backendFallbackWidgets.upscaleValue.value=Infinity;
    c.restoreWidgetState();
    assert.equal(c.backendFallbackWidgets.upscaleValue.value,Infinity);
});

test("native fallback cannot restart frontend detection from connection or widget events",()=>{
    const c=fixture(),calls=[];
    c.startAutoDetect=()=>calls.push("start");
    c.setupNode();
    c.autoDetectWidget.value=true;
    c.node.properties.autoDetect=true;
    c.node.onConnectionsChange();
    c.node.onWidgetChanged();
    assert.deepEqual(calls,[]);
    c.workspaceSurface={available:false,widget:{hidden:false},requestDraw(){}};
    c.node.onConnectionsChange();
    c.node.onWidgetChanged();
    assert.deepEqual(calls,[]);
    assert.equal(c.workspaceSurface.widget.hidden,true);
    assert.equal(c.widthWidget.hidden,false);
    c.workspaceSurface.available=true;
    c.node.graph={};
    c.node.onConnectionsChange(1,0,true,null,{name:"input_image"});
    c.node.onWidgetChanged();
    assert.ok(calls.includes("start"));
    assert.equal(calls[0],"start");
    assert.equal(c.workspaceSurface.widget.hidden,false);
});

test("restore, native fallback and removal terminate gestures before stale input can commit",()=>{
    const c=fixture(),calls=[];
    c.setupNode();
    c.finishFormatDrag=()=>{if(c.formatDrag){calls.push("finish");c.formatDrag=null;}};
    c.workspaceSurface={widget:{hidden:false},requestDraw(){},cancelGesture(){calls.push("cancel");},dispose(){calls.push("dispose");},resume(){calls.push("resume");}};
    c.formatDrag={old:true};
    c.node.onConfigure({});
    assert.equal(c.formatDrag,null);
    assert.deepEqual(calls.slice(0,2),["cancel","finish"]);
    calls.length=0;c.formatDrag={old:true};
    c.node.inputs=[{name:"width",type:"INT",link:7}];
    c.node.onConnectionsChange();
    assert.equal(c.formatDrag,null);
    assert.deepEqual(calls,["cancel","finish"]);
    calls.length=0;c.formatDrag={old:true};c._pendingCanvasUpdate=true;
    c.node.onRemoved();
    assert.equal(c.formatDrag,null);
    assert.equal(c._pendingCanvasUpdate,false);
    c.node.onRemoved();
    assert.deepEqual(calls,["dispose","finish"]);
    c.node.inputs=[];c.node.onAdded();
    assert.equal(c._disposed,false);
    assert.equal(c.workspaceSurface.widget.hidden,false);
    assert.equal(calls.filter(x=>x==="resume").length,1);
});

test("configure and native widget transitions share detection eligibility and mode teardown",()=>{
    const c=fixture(),calls=[];
    c.startAutoDetect=()=>calls.push("start");
    c.stopAutoDetect=()=>calls.push("stop");
    c.setupNode();
    c.node.graph={};
    c.workspaceSurface={widget:{hidden:false},requestDraw(){},cancelGesture(){calls.push("gesture");}};
    c.autoDetectWidget.value=true;
    c.node.onWidgetChanged();
    assert.ok(calls.includes("start"));
    calls.length=0;
    c.autoDetectWidget.value=false;
    c.node.onConfigure({});
    assert.deepEqual(calls,["gesture","stop"]);
    calls.length=0;
    c.modeWidget.value="Manual Sliders";
    c.node.onWidgetChanged();
    assert.deepEqual(calls,["gesture","stop"]);
    calls.length=0;
    c.setWorkspaceMode("Manual");
    assert.deepEqual(calls,["gesture"]);
    calls.length=0;
    c.workspaceSurface.available=false;
    const size=[...c.node.size];
    c.resizeWorkspace(true);
    assert.deepEqual(c.node.size,size);
    assert.deepEqual(calls,[]);
});

test("native property mode notification cancels gesture even after property assignment",()=>{
    const c=fixture(),calls=[];
    c.setupNode();
    c.workspaceSurface={widget:{hidden:false},requestDraw(){},cancelGesture(){calls.push("cancel");}};
    c.finishFormatDrag=()=>{if(c.formatDrag){calls.push("finish");c.formatDrag=null;}};
    c.formatDrag={old:true};
    c.node.properties.mode="Manual Sliders";
    c.node.onPropertyChanged("mode");
    assert.deepEqual(calls,["cancel","finish"]);
    assert.equal(c.formatDrag,null);
    assert.equal(c.modeWidget.value,"Manual Sliders");
    calls.length=0;
    c.node.onPropertyChanged("mode");
    assert.deepEqual(calls,[]);
    c.setWorkspaceMode("Manual");
    assert.deepEqual(calls,["cancel"]);
});

test("output notifications do not announce image intent but retain visibility synchronization",()=>{
    const c=fixture(),calls=[];
    c.startAutoDetect=()=>calls.push("start");
    c.setupNode();
    c.node.properties.autoDetect=true;c.node.graph={};
    c.workspaceSurface={widget:{hidden:false},requestDraw(){}};
    c.node.onConnectionsChange(2,0,true,{id:5},{name:"width"});
    assert.deepEqual(calls,["start"]);
    calls.length=0;
    c.node.onConnectionsChange(1,0,true,{id:6},{name:"input_image"});
    assert.deepEqual(calls,["start"]);
});

test("configure ends only the owning node's preset session before reloading saved data",()=>{
    const a=fixture(),b=fixture(),calls=[];
    a.setupNode();b.setupNode();
    a.presetManagerDialog={hide(){calls.push("close A");}};
    b.presetManagerDialog={hide(){calls.push("close B");}};
    a.customPresetsManager={loadCustomPresets(){calls.push("reload A");}};
    b.customPresetsManager={loadCustomPresets(){calls.push("reload B");}};
    a.node.onConfigure({});
    assert.deepEqual(calls,["close A","reload A"]);
});

test("native dimension callbacks revoke automated origin only on a changed commit; link revoke persists on disconnect",()=>{
    const c=Object.assign(fixture(),autoDetectMethods,{getVisiblePresetsJSON:()=>"[]"});
    c.node.widgets.push({name:"latent_type",value:"latent_auto"},
        {name:"auto_detect_source",value:"backend"},{name:"auto_detect_width",value:0},{name:"auto_detect_height",value:0});
    const calls=[];
    c.node.widgets[0].callback=function(value){calls.push([this.name,value]);};
    c.setupNode();
    const origin=()=>{
        c.setRawAutoDetectDimensions({width:128,height:128});
        c.setAutoDetectSource("frontend-automated");
    };
    origin();
    const callback=c.widthWidget.callback;
    c.bindBackendWidgets();
    assert.equal(c.widthWidget.callback,callback);
    c.widthWidget.callback(1024);
    assert.equal(c.node.properties.autoDetectSource,"frontend-automated");
    c.widthWidget.value=512;
    c.widthWidget.callback(512);
    assert.equal(c.node.properties.autoDetectSource,"frontend");
    assert.deepEqual(calls,[["width",1024],["width",512]]);
    assert.equal(c.node.properties.valueX,512);
    origin();
    c.node.inputs=[{name:"batch_size",type:"INT",link:7}];
    c.node.onConnectionsChange();
    assert.equal(c.node.properties.autoDetectSource,"frontend-automated");
    c.node.inputs.push({name:"width",type:"INT",link:8});
    c.node.onConnectionsChange();
    assert.equal(c.node.properties.autoDetectSource,"frontend");
    c.node.inputs[1].link=null;
    c.node.onConnectionsChange();
    assert.equal(c.node.properties.autoDetectSource,"frontend");
    origin();
    c.latentTypeWidget.value="latent_4x8";
    c.latentTypeWidget.callback("latent_4x8");
    assert.equal(c.node.properties.autoDetectSource,"frontend");
});

test("restoring a retired built-in keeps exact widget geometry without a false preset match", () => {
    const c = fixture({properties: {selectedPresetGroup: "SDXL", selectedPreset: "4:5 Portrait"}});
    c.widthWidget = {value: 915};
    c.heightWidget = {value: 1144};
    c.getAllPresets = () => presetCategories;
    c.getSelectedPreset = calculationMethods.getSelectedPreset;
    c.reconcileExactPreset = calculationMethods.reconcileExactPreset;
    c.restoreWidgetState();
    assert.equal(c.node.properties.selectedPreset, null);
    assert.deepEqual([c.node.properties.valueX, c.node.properties.valueY], [915, 1144]);
    assert.deepEqual([c.widthWidget.value, c.heightWidget.value], [915, 1144]);
});

test("legacy positional and named workflows migrate locks rather than inherit setup intent",()=>{
    for(const named of [false,true])for(const mp of [false,true])for(const ratio of [false,true]){
        const c=fixture();
        Object.assign(c,canvasMethods,formatEditorMethods,{requestCanvasUpdate(){},updateRescaleValue(){}});
        c.node.widgets.push({name:"resolution_intent",value:""},{name:"latent_type",value:"latent_4x8"});
        c.bindBackendWidgets();
        // Native host provides the restored values before onConfigure.
        c.restoreResolutionIntent();
        c.widthWidget.value=1000;c.heightWidget.value=1008;
        Object.assign(c.node.properties,{valueX:1000,valueY:1008,megapixelLock:mp,aspectLock:ratio,
            aspectLockRatio:125/126,baseTargetMegapixels:1,baseAlignment:64});
        c.restoreResolutionIntent(named?{widgets_values_named:{width:1000,height:1008}}:{widgets_values:[1000,1008,"Manual",false,720]});
        const intent=c.getResolutionIntent();
        assert.equal(intent.lock,mp?"mp":ratio?"ratio":"none");
        assert.deepEqual(intent.action,{kind:"pair",width:1000,height:1008});
        assert.equal(c.node.properties.baseAlignment,undefined);
        assert.equal(c.node.properties.megapixelLock,undefined);
        assert.equal(c.node.properties.aspectLock,undefined);
        if(mp&&ratio)assert.match(c.formatNotice.detail,/MP takes precedence/);
    }
});
test("native numeric callback receives raw input and resolves actual preview",()=>{
    const c=fixture();
    Object.assign(c,canvasMethods,formatEditorMethods,{requestCanvasUpdate(){},updateRescaleValue(){}});
    c.node.widgets.push({name:"resolution_intent",value:""},{name:"latent_type",value:"latent_128x16"});
    for(const widget of c.node.widgets.slice(0,2))widget.options={step2:16};
    c.bindBackendWidgets();c.restoreWidgetState();c.restoreResolutionIntent();
    c.widthWidget.callback(1000);
    assert.deepEqual(c.currentResolution(),[992,768]);
    assert.equal(c.getResolutionIntent().action.value,1000);
    c.toggleResolutionLock("ratio");
    c.widthWidget.callback(1103);
    assert.equal(c.widthWidget.value%16,0);
    assert.equal(c.heightWidget.value%16,0);
    assert.equal(c.getResolutionIntent().target,992/768);
});

test("legacy native widget arrays migrate surviving values by name, not new positions",()=>{
    const c=Object.assign({},nodeLifecycleMethods,{
        node:{properties:{selectedCategory:"Old custom",autoSnapOnChange:true},inputs:[],widgets:[
            {name:"width",value:512},{name:"height",value:512},{name:"upscale_value",value:64},
            {name:"target_resolution",value:1},{name:"batch_size",value:1},{name:"resolution_intent",value:"stale"}
        ]}
    });
    c.resolutionIntentWidget=c.node.widgets.at(-1);
    c.restoreLegacyResolutionWidgets({properties:{resolutionMasterWorkspaceVersion:1},widgets_values:[
        "Manual","latent_auto",1003,667,true,"frontend",640,480,true,false,true,false,false,true,"Flux",64,1.5,720,2,"{}","manual",1.5,3,false
    ]});
    assert.deepEqual(c.node.widgets.map(w=>w.value),[1003,667,1.5,720,3,""]);
    assert.equal(c.node.properties.selectedPresetGroup,"Old custom");
    assert.equal(c.node.properties.selectedCategory,undefined);
    assert.equal(c.node.properties.autoSnapOnChange,undefined);
    assert.equal(c.formatNotice.short,"Workflow migrated");assert.match(c.formatNotice.detail,/retired/);
});
