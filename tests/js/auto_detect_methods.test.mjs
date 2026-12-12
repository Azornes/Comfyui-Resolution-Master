import assert from "node:assert/strict";
import { workspaceFeedback } from "../../js/drawing/reference_status.js";
import { resolveSize } from "../../js/canvas/resolution_math.js";
import test from "node:test";
import { autoDetectMethods } from "../../js/auto_detect/auto_detect_methods.js";
import { readSourceDescriptor, sameSource } from "../../js/auto_detect/source_descriptor.js";
import { canvasMethods } from "../../js/canvas/resolution_master_canvas_methods.js";
import { calculationMethods } from "../../js/calculations/resolution_master_calculation_methods.js";

const loader=(selection="a.png",type="LoadImage")=>({id:9,type,widgets:[{name:"image",value:selection}]});
const layer=(width=640,height=480)=>({id:9,type:"LayerForgeNode",canvasWidget:{canvas:{outputAreaBounds:{width,height,x:0,y:0}}}});
function gallery(selection="same.jpg",root="/gallery/A"){
    const node={id:9,type:"LocalImageGallery",properties:{selected_image:selection,source_folder:root,actual_source:"/gallery/other"}};
    node.widgets=["selected_image","source_folder"].map(name=>({name,value:"wrong",serializeValue:()=>node.properties[name]||""}));
    return node;
}
function fixture(source=loader()){
    const requests=[],commits=[];
    const node={id:7,graph:{},properties:{autoDetect:true,autoDetectSource:"backend",autoDetectWidth:0,autoDetectHeight:0},
        inputs:[{name:"input_image",type:"IMAGE",link:1}],getInputNode:()=>source,
        getInputLink:i=>({id:node.inputs[i].link,origin_id:9,origin_slot:0})};
    const c=Object.assign({},autoDetectMethods,{
        node,widthWidget:{value:512},heightWidget:{value:512},
        requestBackendCalculation:async(_action,overrides)=>{
            requests.push(overrides);
            const size=overrides.file_source?{width:640,height:480}:overrides;
            return {...size,source_width:size.width,source_height:size.height,ok:true,rescale_factor:1};
        },
        applyBackendCalculationResult(result){commits.push([result.width,result.height]);return true;},requestCanvasUpdate(){}
    });
    return {c,source,requests,commits};
}

test("native selection is independent of preview availability, dimensions, and versions",async()=>{
    const {c,source,requests}=fixture(loader("sub/a.png [output]","LoadImageOutput"));
    Object.defineProperty(source,"imgs",{get(){throw Error("preview must not be read");}});
    Object.defineProperty(source,"isLoading",{get(){throw Error("readiness must not be read");}});
    await c.checkForImageDimensions();
    for(let i=0;i<1000;i++)await c.checkForImageDimensions();
    assert.deepEqual(requests,[{file_source:{loader:"native",selection:"sub/a.png [output]"}}]);
    assert.equal(c.node.properties.autoDetectSource,"frontend");
    assert.equal(c.getAutoDetectLiveStatus().code,"live");
    source.widgets[0].value="sub/b.png [temp]";
    assert.equal(c.getAutoDetectLiveStatus().code,"waiting");
    await c.checkForImageDimensions();
    assert.equal(requests.length,2);
    assert.equal(requests[1].file_source.selection,"sub/b.png [temp]");
    source.inputs=[{name:"image",link:6}];
    await c.checkForImageDimensions();
    assert.equal(c.detectedDimensions,null);
    assert.equal(c.node.properties.autoDetectSource,"backend");
});

test("LayerForge output geometry truncates as canvas export and ignores position",async()=>{
    const {c,source,requests}=fixture(layer(123.9,91.9));
    const area=source.canvasWidget.canvas.outputAreaBounds;
    await c.checkForImageDimensions();
    assert.deepEqual(requests,[{width:123,height:91}]);
    area.x=90;area.y=-7;
    await c.checkForImageDimensions();assert.equal(requests.length,1);
    area.width=124.1;await c.checkForImageDimensions();
    assert.deepEqual(requests[1],{width:124,height:91});
    area.width=NaN;await c.checkForImageDimensions();
    assert.equal(c.detectedDimensions,null);
    source.canvasWidget.canvas={width:512,height:512};
    await c.checkForImageDimensions();assert.equal(requests.length,2);
});

test("EmptyImage is known only for positive literal unlinked dimensions",async()=>{
    const source={id:9,type:"EmptyImage",widgets:[{name:"width",value:112},{name:"height",value:72}]};
    const {c,requests}=fixture(source);
    await c.checkForImageDimensions();assert.deepEqual(requests,[{width:112,height:72}]);
    source.inputs=[{name:"width",link:8}];
    await c.checkForImageDimensions();assert.equal(c.detectedDimensions,null);
    source.inputs[0].link=null;source.widgets[0].value=0;
    await c.checkForImageDimensions();assert.equal(requests.length,1);
    source.widgets[0].value=144;await c.checkForImageDimensions();
    assert.deepEqual(requests[1],{width:144,height:72});
});

test("Gallery uses actual serialized selection and root, not browsing or thumbnail state",async()=>{
    const {c,source,requests,commits}=fixture(gallery());
    Object.defineProperty(source,"_gallery",{get(){throw Error("thumbnail state must not be read");}});
    const original=source.widgets[0].serializeValue;
    await c.checkForImageDimensions();
    assert.deepEqual(requests[0],{file_source:{loader:"gallery",selection:"same.jpg",root:"/gallery/A"}});
    source.properties.actual_source="/gallery/B";
    source.widgets[1].value="/gallery/B";
    await c.checkForImageDimensions();assert.equal(requests.length,1);
    source.properties.source_folder="/gallery/B";
    await c.checkForImageDimensions();assert.equal(requests.length,2);
    assert.equal(commits.length,2); // same geometry, distinct source
    assert.equal(requests[1].file_source.root,"/gallery/B");
    assert.equal(source.widgets[0].serializeValue,original);
    source.properties.source_folder="__ALL__";
    await c.checkForImageDimensions();assert.equal(c.detectedDimensions,null);
    source.properties.source_folder="";
    await c.checkForImageDimensions();assert.equal(requests.length,2);
    source.properties.selected_image="";
    await c.checkForImageDimensions();
    assert.equal(c.node.properties.autoDetectSource,"frontend-empty");
    assert.equal(c.node.properties.autoDetectWidth,0);
    source.inputs=[{name:"selected_image",link:8}];
    await c.checkForImageDimensions();assert.equal(c.node.properties.autoDetectSource,"backend");
});

test("graph, effective input and output identity are preserved without arbitrary graph inference",async()=>{
    const {c,source,requests}=fixture(layer());
    const first=readSourceDescriptor(c.node);
    c.node.graph={};assert.equal(sameSource(first,readSourceDescriptor(c.node)),false);
    await c.checkForImageDimensions();
    c.node.inputs.push({name:"input_image",link:2});
    await c.checkForImageDimensions();assert.equal(requests.length,1);
    c.node.inputs[0].link=null;
    await c.checkForImageDimensions();assert.equal(requests.length,2);
    c.node.inputs[1].link=null;
    await c.checkForImageDimensions();assert.equal(c.getAutoDetectLiveStatus().code,"disconnected");
    c.node.inputs[1].link=3;source.type="ArbitraryNode";
    await c.checkForImageDimensions();assert.equal(requests.length,2);
    assert.equal(c.detectedDimensions,null);
    source.type="LayerForgeNode";
    c.node.getInputLink=()=>({id:3,origin_id:9,origin_slot:1});
    await c.checkForImageDimensions();assert.equal(requests.length,2);
});

test("a response for a previous file cannot commit even before the next timer sample",async()=>{
    const {c,source,commits}=fixture();
    const original=c.requestBackendCalculation;
    let resolve;
    c.requestBackendCalculation=()=>new Promise(r=>resolve=r);
    const old=c.checkForImageDimensions();
    source.widgets[0].value="b.png";
    resolve({width:800,height:600,source_width:800,source_height:600});
    await old;assert.deepEqual(commits,[]);
    c.requestBackendCalculation=original;
    await c.checkForImageDimensions();assert.deepEqual(commits,[[640,480]]);
});

test("restore preserves manual geometry until the next selection, even one of equal size",async()=>{
    const {c,source,requests,commits}=fixture(gallery());
    Object.assign(c.node.properties,{autoDetectSource:"frontend",autoDetectWidth:640,autoDetectHeight:480});
    c.prepareAutoDetectWorkflowRestore();
    await c.checkForImageDimensions();assert.equal(requests.length,1);
    assert.deepEqual(commits,[]);assert.equal(c.node.properties.autoDetectSource,"frontend");
    source.properties.selected_image="b.png";await c.checkForImageDimensions();
    assert.equal(requests.length,2);assert.deepEqual(commits,[[640,480]]);
    source.properties.selected_image="c.png";
    c.requestBackendCalculation=async()=>({width:800,height:600,source_width:800,source_height:600});
    await c.checkForImageDimensions();
    assert.deepEqual(commits,[[640,480],[800,600]]);assert.equal(c.node.properties.autoDetectWidth,800);
});

test("failed file and malformed geometry never commit defaults or retry on unchanged samples",async()=>{
    const {c,source,commits}=fixture();let calls=0;
    c.requestBackendCalculation=async()=>{calls++;return null;};
    await c.checkForImageDimensions();await c.checkForImageDimensions();
    assert.equal(calls,1);assert.deepEqual(commits,[]);
    assert.equal(c.detectedDimensions,null);assert.equal(c.node.properties.autoDetectSource,"backend");
    source.widgets[0].value="b.png";
    c.requestBackendCalculation=async()=>({width:512,height:512});
    await c.checkForImageDimensions();assert.deepEqual(commits,[]);
    assert.equal(c.node.properties.autoDetectWidth,0);
});

test("a failed source calculation never substitutes or acknowledges an unverified fallback",async()=>{
    const {c}=fixture(layer());let fallback=0;
    c.requestBackendCalculation=async()=>null;
    c.setDimensions=(w,h)=>{assert.deepEqual([w,h],[640,480]);fallback++;};
    await c.checkForImageDimensions();await c.checkForImageDimensions();
    assert.equal(fallback,0);assert.equal(c.getAutoDetectLiveStatus().code,"failed");assert.equal(c.node.properties.autoDetectSource,"backend");
});

test("explicit refresh rereads a replaced filename; renderer suspension alone does not",async()=>{
    const {c,requests,commits}=fixture();
    await c.checkForImageDimensions();
    c.startAutoDetect();const timer=c.dimensionCheckInterval;c.startAutoDetect();
    try{assert.ok(timer!=null);assert.equal(c.dimensionCheckInterval,timer);assert.equal(requests.length,1);}
    finally{c.stopAutoDetect();}
    c.startAutoDetect();
    try{assert.equal(requests.length,1);}
    finally{c.stopAutoDetect();}
    c.requestBackendCalculation=async()=>({width:800,height:600,source_width:800,source_height:600});
    c.startAutoDetect({refresh:true});
    try{
        for(let i=0;i<10;i++)await Promise.resolve();
        assert.deepEqual(commits,[[640,480],[800,600]]);
    }finally{c.stopAutoDetect();}
    c.isWorkspaceActive=()=>false;c.startAutoDetect();assert.equal(c.dimensionCheckInterval,null);
});

test("independent nodes and detached workspaces do not share observations or mutate source callbacks",async()=>{
    const first=fixture(),second=fixture(first.source);
    const callback=()=>{};first.source.widgets[0].callback=callback;
    await first.c.checkForImageDimensions();await second.c.checkForImageDimensions();
    first.c.node.graph=null;first.source.widgets[0].value="c.png";
    await first.c.checkForImageDimensions();await second.c.checkForImageDimensions();
    assert.equal(first.requests.length,1);assert.equal(second.requests.length,2);
    assert.equal(first.source.widgets[0].callback,callback);
});


test("raw geometry beyond serialized schema remains backend-authoritative",async()=>{
    const {c}=fixture(layer(40000,8));
    await c.checkForImageDimensions();
    assert.deepEqual(c.detectedDimensions,{width:40000,height:8});
    assert.equal(c.node.properties.autoDetectWidth,0);
    assert.equal(c.node.properties.autoDetectHeight,0);
    assert.equal(c.node.properties.autoDetectSource,"backend");
});

// Exercise the real calculation and canvas commit methods, not a simulated
// successful acknowledgment, for the observed tiny-image boundary.
function automationReply(c, raw, factor=null){
    const base=c.currentResolution(),steps=[{kind:"detect",width:raw[0],height:raw[1]}];
    if(factor!==null){
        const pair=resolveSize({current:base,divisor:c.getResolutionGrid(),action:steps[0]});
        steps.push({kind:"resize",factor,width:pair[0]*factor,height:pair[1]*factor});
    }
    const resolution_action={kind:"automation",base,automatic:true,steps};
    const [width,height]=resolveSize({current:base,divisor:c.getResolutionGrid(),action:resolution_action});
    return {width,height,rescale_factor:factor??1,resolution_action};
}

test("Detection preserves raw source and original request while acknowledging grid-normalized commits",async()=>{
    for(const [latent,raw,factor,expected,marker] of [
        ["latent_auto",[4,32],null,[8,32],"frontend"],
        ["latent_auto",[80,48],null,[80,48],"frontend"],
        ["latent_auto",[64,48],.25,[16,8],"frontend-automated"],
        ["latent_auto",[64,48],.5,[32,24],"frontend-automated"],
        ["latent_4x8",[4,32],null,[8,32],"frontend"],
        ["latent_128x16",[4,32],null,[16,32],"frontend"],
        ["latent_auto",[40000,8],null,[32768,8],"backend"]
    ]){
        const {c}=fixture(layer(...raw));
        Object.assign(c,canvasMethods,calculationMethods,{
            latentTypeWidget:{value:latent},resolutionIntentWidget:{value:""},
            requestBackendCalculation:async()=>automationReply(c,raw,factor),
            requestCanvasUpdate(){},syncBackendFallbackWidgets(){},cancelBackendCalculation(){},
            updateRescaleValue(){}
        });
        await c.checkForImageDimensions();
        assert.deepEqual([c.widthWidget.value,c.heightWidget.value],expected,latent+" "+raw);
        assert.equal(c.node.properties.autoDetectSource,marker);
        assert.deepEqual(c.getResolutionIntent().action.steps[0],{kind:"detect",width:raw[0],height:raw[1]});
        if(raw.every(v=>v<=32768))assert.deepEqual([c.node.properties.autoDetectWidth,c.node.properties.autoDetectHeight],raw);
    }
});

test("Auto committed origin survives restoration but not a same-value editor edit",async()=>{
    const {c,source}=fixture(layer(64,48));
    Object.assign(c,canvasMethods,calculationMethods,{
        latentTypeWidget:{value:"latent_auto"},resolutionIntentWidget:{value:""},
        requestBackendCalculation:async()=>automationReply(c,[source.canvasWidget.canvas.outputAreaBounds.width,48],.25),
        requestCanvasUpdate(){},syncBackendFallbackWidgets(){},cancelBackendCalculation(){},updateRescaleValue(){}
    });
    c.autoDetectSourceWidget={value:"backend"};
    await c.checkForImageDimensions();
    assert.equal(c.node.properties.autoDetectSource,"frontend-automated");
    assert.equal(c.autoDetectSourceWidget.value,"frontend-automated");
    c.prepareAutoDetectWorkflowRestore();
    await c.checkForImageDimensions();
    assert.equal(c.node.properties.autoDetectSource,"frontend-automated");
    c.setDimensions(16,8);
    assert.equal(c.node.properties.autoDetectSource,"frontend");
    assert.equal(c.autoDetectSourceWidget.value,"frontend");
    assert.deepEqual([c.node.properties.autoDetectWidth,c.node.properties.autoDetectHeight],[64,48]);
    await c.checkForImageDimensions();
    assert.equal(c.node.properties.autoDetectSource,"frontend");
    source.canvasWidget.canvas.outputAreaBounds.width=80;
    await c.checkForImageDimensions();
    assert.equal(c.node.properties.autoDetectSource,"frontend-automated");
    c.endAutomatedOrigin();
    assert.equal(c.node.properties.autoDetectSource,"frontend");
});

test("automated origin is not inferred from old or invalid acknowledgments",()=>{
    const {c}=fixture();
    Object.assign(c.node.properties,{autoDetectSource:"frontend-automated",autoDetectWidth:0,autoDetectHeight:48});
    c.endAutomatedOrigin();
    assert.equal(c.node.properties.autoDetectSource,"backend");
    assert.equal(c.node.properties.autoDetectHeight,0);
    c.setAutoDetectSource("frontend");
    c.endAutomatedOrigin();
    assert.equal(c.node.properties.autoDetectSource,"frontend");
});

test("Auto file refresh and suspension preserve a committed candidate; a different file cannot inherit it",async()=>{
    const {c,source}=fixture();
    let result, calls=0;
    Object.assign(c,canvasMethods,calculationMethods,{
        latentTypeWidget:{value:"latent_auto"},
        requestBackendCalculation:async()=>{calls++;return result===null?null:{...automationReply(c,[640,480],.25),source_width:640,source_height:480};},
        requestCanvasUpdate(){},syncBackendFallbackWidgets(){},cancelBackendCalculation(){},
        updateRescaleValue(){}
    });
    await c.checkForImageDimensions();
    assert.equal(c.node.properties.autoDetectSource,"frontend-automated");
    c.node.properties.autoDetect=false;
    await c.checkForImageDimensions();
    c.node.properties.upscaleValue=.5;
    c.node.properties.autoDetect=true;
    c.startAutoDetect({refresh:true});
    try{
        for(let i=0;i<10;i++)await Promise.resolve();
        assert.equal(calls,2);
        assert.equal(c.node.properties.autoDetectSource,"frontend-automated");
        assert.deepEqual([c.widthWidget.value,c.heightWidget.value],[160,120]);
    }finally{c.stopAutoDetect();}
    source.widgets[0].value="different.png";
    result=null;
    await c.checkForImageDimensions();
    assert.equal(c.node.properties.autoDetectSource,"backend");
    assert.equal(c.node.properties.autoDetectWidth,0);
});

test("only execution-only inputs claim run-time detection, only live inputs enable commands",async()=>{
    const {c,source}=fixture(loader(""));
    const p=c.node.properties;
    Object.assign(p,{autoResizeOnChange:true,rescaleValue:2});
    const feedback=(lockMode="none")=>workspaceFeedback(c,512,512,{ratio:1,targetMP:.262144,actualMP:.262144,lockMode});
    assert.equal(feedback().source,"Select an image");
    source.widgets[0].value="a.png";
    assert.doesNotMatch(feedback().short,/Run to read/);
    const read=c.checkForImageDimensions();
    assert.match(feedback().short,/Reading/);
    assert.equal(c.runImageSteps(),false);
    await read;
    assert.equal(feedback().canUse,true);
    assert.equal(feedback().runReason,"");
    assert.equal(feedback("all").canUse,false);
    assert.equal(feedback("all").runReason,"Unfreeze size");
    p.autoDetect=false;
    source.widgets[0].value="b.png";
    assert.equal(feedback().source,"Use current image on enable");
    assert.equal(c.handleDetectedClick(),false);
    p.autoDetect=true;
    assert.equal(feedback().canUse,false);
    c.requestBackendCalculation=async()=>null;
    await c.checkForImageDimensions();
    assert.equal(feedback().short,"Image read failed");
    source.inputs=[{name:"image",link:2}];
    assert.equal(feedback().short,"Run to read image size");
    assert.doesNotMatch(feedback().details,/Run size/);
    assert.equal(c.handleDetectedClick(),false);
});

test("repeated steps start from the raw image once, preserve the original fallback and support raw override",async()=>{
    const {c}=fixture(layer(64,48));
    const p=c.node.properties;
    Object.assign(p,{autoResizeOnChange:true,upscaleValue:2,rescaleMode:"manual"});
    let transactions=0;
    Object.assign(c,canvasMethods,calculationMethods,{
        latentTypeWidget:{value:"latent_auto"},resolutionIntentWidget:{value:""},
        requestBackendCalculation:async(action,overrides)=>{
            assert.equal(action,"auto_detect");
            assert.deepEqual([overrides.width,overrides.height],[64,48]);
            return automationReply(c,[64,48],overrides.auto_resize_on_change===false?null:2);
        },
        requestCanvasUpdate(){},syncBackendFallbackWidgets(){},
        withWorkspaceChange(fn){
            if(this.inChange)return fn();
            this.inChange=true;transactions++;
            try{return fn();}finally{this.inChange=false;}
        }
    });
    await c.checkForImageDimensions();
    const first=c.resolutionIntentWidget.value;
    assert.deepEqual(c.currentResolution(),[128,96]);
    assert.equal(p.autoDetectSource,"frontend-automated");
    assert.equal(await c.runImageSteps(),true);
    assert.equal(transactions,1);
    assert.equal(c.resolutionIntentWidget.value,first);
    assert.equal(await c.handleDetectedClick(),true);
    assert.equal(transactions,2);
    assert.equal(p.autoDetectSource,"frontend");
    assert.deepEqual([p.autoDetectWidth,p.autoDetectHeight],[64,48]);
    assert.deepEqual(c.currentResolution(),[64,48]);
    assert.equal(p.autoResizeOnChange,true);
    await c.checkForImageDimensions();
    assert.equal(transactions,2);
    assert.equal(await c.runImageSteps(),true);
    assert.deepEqual(c.currentResolution(),[128,96]);
    assert.equal(transactions,3);
});

test("a rejected image keeps its dimensions available without replacing the base or acknowledging success",async()=>{
    const {c,commits}=fixture(layer(1,1));
    Object.assign(c.node.properties,{autoResizeOnChange:true,rescaleValue:2});
    c.getResolutionIntent=()=>({lock:"ratio"});
    c.requestBackendCalculation=async()=>({width:512,height:512,skipped:["Detect"],
        resolution_action:{kind:"automation",base:[512,512],automatic:true,steps:[]}});
    await c.checkForImageDimensions();
    assert.equal(await c.runImageSteps(),false);
    assert.deepEqual(commits,[]);
    assert.equal(c.node.properties.autoDetectSource,"backend");
    const f=workspaceFeedback(c,512,512,{ratio:1,lockMode:"ratio",targetMP:.262144,actualMP:.262144});
    assert.equal(f.short,"Ratio locked · Unlock ratio");
    assert.equal(f.source,"Image 1 × 1");
    assert.equal(f.canUse,true);
});

test("suspension cancels a pending raw command without replaying it as automation",async()=>{
    const {c,commits}=fixture(layer());
    await c.checkForImageDimensions();
    c.node.properties.autoResizeOnChange=true;
    let release,calls=0;
    c.requestBackendCalculation=()=>{calls++;return new Promise(resolve=>{release=resolve;});};
    const raw=c.handleDetectedClick();
    assert.equal(c.getAutoDetectLiveStatus().code,"applying");
    c.stopAutoDetect();
    release({width:1280,height:960});
    await raw;
    await c.checkForImageDimensions();
    assert.equal(calls,1);
    assert.deepEqual(commits,[[640,480]]);
    assert.equal(c.getAutoDetectLiveStatus().code,"live");
});
