import assert from "node:assert/strict";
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

test("restored output and acknowledgment survive equal observed geometry, not a different size",async()=>{
    const {c,source,requests,commits}=fixture(gallery());
    Object.assign(c.node.properties,{autoDetectSource:"frontend",autoDetectWidth:640,autoDetectHeight:480});
    c.prepareAutoDetectWorkflowRestore();
    await c.checkForImageDimensions();assert.equal(requests.length,1);
    assert.deepEqual(commits,[]);assert.equal(c.node.properties.autoDetectSource,"frontend");
    source.properties.selected_image="b.png";await c.checkForImageDimensions();
    assert.equal(requests.length,2);assert.deepEqual(commits,[]);
    source.properties.selected_image="c.png";
    c.requestBackendCalculation=async()=>({width:800,height:600,source_width:800,source_height:600});
    await c.checkForImageDimensions();
    assert.deepEqual(commits,[[800,600]]);assert.equal(c.node.properties.autoDetectWidth,800);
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

test("direct known geometry remains usable on failed automation but is not acknowledged",async()=>{
    const {c}=fixture(layer());let fallback=0;
    c.requestBackendCalculation=async()=>null;
    c.setDimensions=(w,h)=>{assert.deepEqual([w,h],[640,480]);fallback++;};
    await c.checkForImageDimensions();await c.checkForImageDimensions();
    assert.equal(fallback,1);assert.equal(c.node.properties.autoDetectSource,"backend");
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
test("Detection preserves raw source and original request while acknowledging grid-normalized commits",async()=>{
    for(const [latent,raw,result,expected,marker] of [
        ["latent_auto",[4,32],[4,32],[8,32],"frontend"],
        ["latent_auto",[80,48],[80,48],[80,48],"frontend"],
        ["latent_auto",[80,48],[1,1],[8,8],"frontend-automated"],
        ["latent_auto",[64,48],[16,12],[16,8],"frontend-automated"],
        ["latent_auto",[64,48],[32,24],[32,24],"frontend-automated"],
        ["latent_auto",[64,48],[40000,8],[32768,8],"frontend-automated"],
        ["latent_4x8",[4,32],[4,32],[8,32],"frontend"],
        ["latent_128x16",[4,32],[4,32],[16,32],"frontend"],
        ["latent_auto",[40000,8],[40000,8],[32768,8],"backend"]
    ]){
        const {c}=fixture(layer(...raw));
        Object.assign(c,canvasMethods,calculationMethods,{
            latentTypeWidget:{value:latent},resolutionIntentWidget:{value:""},
            requestBackendCalculation:async()=>({width:result[0],height:result[1],rescale_factor:1}),
            requestCanvasUpdate(){},syncBackendFallbackWidgets(){},cancelBackendCalculation(){},
            updateRescaleValue(){}
        });
        await c.checkForImageDimensions();
        assert.deepEqual([c.widthWidget.value,c.heightWidget.value],expected,latent+" "+raw+" "+result);
        assert.equal(c.node.properties.autoDetectSource,marker);
        assert.deepEqual(c.getResolutionIntent().action,{kind:"detect",width:result[0],height:result[1]});
        if(raw.every(v=>v<=32768))assert.deepEqual([c.node.properties.autoDetectWidth,c.node.properties.autoDetectHeight],raw);
    }
    const {c}=fixture(layer(4,32));
    Object.assign(c,canvasMethods,calculationMethods,{
        latentTypeWidget:{value:"latent_auto"},
        requestBackendCalculation:async()=>({width:4,height:32,rescale_factor:1}),
        requestCanvasUpdate(){},syncBackendFallbackWidgets(){},cancelBackendCalculation(){},
        updateRescaleValue(){}
    });
    // The projected value can equal the host's lower grid bound while
    // the source acknowledgment still records the original geometry.
    let width=512;
    c.widthWidget={get value(){return width;},set value(v){width=Math.max(8,v);}};
    await c.checkForImageDimensions();
    assert.equal(c.widthWidget.value,8);
    assert.equal(c.node.properties.autoDetectSource,"frontend");
    assert.equal(c.node.properties.autoDetectWidth,4);
});

test("Auto committed origin survives restoration but not a same-value editor edit",async()=>{
    const {c,source}=fixture(layer(64,48));
    Object.assign(c,canvasMethods,calculationMethods,{
        latentTypeWidget:{value:"latent_auto"},
        requestBackendCalculation:async()=>({width:16,height:12,rescale_factor:.25}),
        requestCanvasUpdate(){},syncBackendFallbackWidgets(){},cancelBackendCalculation(){},
        updateRescaleValue(){}
    });
    c.autoDetectSourceWidget={value:"backend"};
    await c.checkForImageDimensions();
    assert.equal(c.node.properties.autoDetectSource,"frontend-automated");
    assert.equal(c.autoDetectSourceWidget.value,"frontend-automated");
    c.prepareAutoDetectWorkflowRestore();
    await c.checkForImageDimensions();
    assert.equal(c.node.properties.autoDetectSource,"frontend-automated");
    c.setDimensions(16,12);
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
    let result={width:160,height:120,source_width:640,source_height:480,rescale_factor:.25},calls=0;
    Object.assign(c,canvasMethods,calculationMethods,{
        latentTypeWidget:{value:"latent_auto"},
        requestBackendCalculation:async()=>{calls++;return result;},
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
