import assert from "node:assert/strict";
import test from "node:test";
import { autoDetectMethods } from "../../js/auto_detect/auto_detect_methods.js";
import { sameSnapshot } from "../../js/auto_detect/source_snapshot.js";

function gallery(name="a.png") {
    return {id:9,type:"LocalImageGallery",widgets:[],_gallery:{
        selectedImage:name,selectedImageSource:"folder",selectedImageWidth:10,selectedImageHeight:10,
        availableImages:[{original_name:"a.png",source:"folder",width:640,height:480},
            {original_name:"b.png",source:"folder",width:640,height:480},
            {original_name:"c.png",source:"folder",width:800,height:600}]
    }};
}

function fixture(source=gallery()) {
    const requests=[],commits=[];
    const node={id:7,graph:{},properties:{autoDetect:true,autoDetectSource:"backend",autoDetectWidth:0,autoDetectHeight:0},
        inputs:[{name:"input_image",type:"IMAGE",link:1}],getInputNode:()=>source,
        getInputLink:i=>({id:node.inputs[i].link,origin_id:9,origin_slot:i})};
    const c=Object.assign({},autoDetectMethods,{
        node,widthWidget:{value:512},heightWidget:{value:512},
        requestBackendCalculation:async(_action,size)=>{requests.push(size);return {...size,ok:true,rescale_factor:1};},
        applyBackendCalculationResult(result){commits.push(result.width);return true;},requestCanvasUpdate(){}
    });
    return {c,source,requests,commits};
}

test("unchanged source is idle; a same-size gallery replacement recalculates",async()=>{
    const {c,source,requests}=fixture();
    await c.checkForImageDimensions();await c.checkForImageDimensions();
    assert.equal(requests.length,1);
    source._gallery.selectedImage="b.png";await c.checkForImageDimensions();
    assert.equal(requests.length,2);
    assert.equal(c.node.properties.autoDetectSource,"frontend");
});

test("no-op gallery interaction has no watcher or invalidation",async()=>{
    const {c,source,requests}=fixture();
    let listeners=0;source._gallery.elements={viewport:{addEventListener(){listeners++;}}};
    const callback=()=>{};source.widgets=[{name:"selected_image",value:"a.png",callback}];
    await c.checkForImageDimensions();await c.checkForImageDimensions();
    assert.equal(listeners,0);assert.equal(source.widgets[0].callback,callback);
    assert.equal(requests.length,1);
});

test("unknown gallery selections preserve identity and reject previous calculation",async()=>{
    const {c,source,commits}=fixture();
    let resolve;c.requestBackendCalculation=()=>new Promise(r=>resolve=r);
    const old=c.checkForImageDimensions();
    source._gallery.selectedImage="missing-a.png";source._gallery.availableImages=[];
    c.observeImage();const a=c.imageSnapshot;
    source._gallery.selectedImage="missing-b.png";c.observeImage();
    assert.equal(a.kind,"unknown");assert.equal(c.imageSnapshot.kind,"unknown");
    assert.equal(sameSnapshot(a,c.imageSnapshot),false);
    resolve({width:640,height:480});await old;
    assert.deepEqual(commits,[]);assert.equal(c.detectedDimensions,null);
    assert.equal(c.node.properties.autoDetectSource,"backend");
});

test("source changes between response and poll reject stale commits",async()=>{
    const {c,source,commits}=fixture();
    let resolve;c.requestBackendCalculation=()=>new Promise(r=>resolve=r);
    const old=c.checkForImageDimensions();source._gallery.selectedImage="c.png";
    resolve({width:640,height:480});await old;assert.deepEqual(commits,[]);
    c.requestBackendCalculation=async(_a,size)=>size;await c.checkForImageDimensions();
    assert.deepEqual(commits,[800]);
});

test("source-bound metadata survives pagination only for unchanged selection",async()=>{
    const {c,source,requests}=fixture();
    await c.checkForImageDimensions();assert.equal(c.detectedDimensions.width,640);
    source._gallery.availableImages=[];await c.checkForImageDimensions();
    assert.equal(c.detectedDimensions.width,640);assert.equal(requests.length,1);
    source._gallery.selectedImage="b.png";await c.checkForImageDimensions();
    assert.equal(c.detectedDimensions,null);
    source._gallery.availableImages=[{original_name:"b.png",source:"other",width:900,height:900}];
    await c.checkForImageDimensions();assert.equal(c.detectedDimensions,null);
    source._gallery.availableImages.push({original_name:"b.png",source:"folder",width:1024,height:768});
    await c.checkForImageDimensions();assert.equal(c.detectedDimensions.width,1024);
    source._gallery.selectedImage="";await c.checkForImageDimensions();
    assert.equal(c.node.properties.autoDetectSource,"frontend-empty");
});

test("ambiguous or invalid metadata never uses stale raw fields",async()=>{
    const {c,source,requests}=fixture();
    source._gallery.availableImages.push({...source._gallery.availableImages[0]});
    await c.checkForImageDimensions();assert.equal(requests.length,0);
    source._gallery.availableImages=[{original_name:"a.png",source:"folder",width:0,height:480}];
    await c.checkForImageDimensions();assert.equal(c.detectedDimensions,null);
});

test("native file preview must be complete, full-size, and match actual selection",async()=>{
    const source={id:9,type:"LoadImage",widgets:[{name:"image",value:"folder/a.png"}],
        imgs:[{complete:true,naturalWidth:640,naturalHeight:480,src:"/view?filename=a.png&subfolder=folder&type=input"}]};
    const {c,requests}=fixture(source);
    await c.checkForImageDimensions();assert.equal(requests.length,1);
    source.widgets[0].value="folder/b.png";await c.checkForImageDimensions();assert.equal(c.detectedDimensions,null);
    source.imgs[0].src="/view?filename=b.png&subfolder=folder&type=input";source.imgs[0].complete=false;
    await c.checkForImageDimensions();assert.equal(requests.length,1);
    source.imgs[0].complete=true;source.imgs[0].dataset={fullSrc:source.imgs[0].src};
    await c.checkForImageDimensions();assert.equal(requests.length,1);
    delete source.imgs[0].dataset;await c.checkForImageDimensions();assert.equal(requests.length,2);
});

test("unattributable arbitrary output waits; execution never changes widgets",async()=>{
    const {c,requests}=fixture({id:9,type:"Other",imgs:[{complete:true,naturalWidth:640,naturalHeight:480}]});
    await c.checkForImageDimensions();assert.equal(requests.length,0);
    c.recordAutoDetectExecution({resolution_master_dimensions:[{input_width:800,input_height:600,output_width:1024,output_height:768}]});
    assert.equal(c.lastRunDimensions.input_width,800);assert.equal(c.widthWidget.value,512);
    assert.equal(c.detectedDimensions,null);assert.equal(c.node.properties.autoDetectSource,"backend");
    c.prepareAutoDetectWorkflowRestore();assert.equal(c.lastRunDimensions,null);
});

test("old execution cannot revoke current live acknowledgment",async()=>{
    const {c,source,requests}=fixture();
    await c.checkForImageDimensions();source._gallery.selectedImage="c.png";await c.checkForImageDimensions();
    c.recordAutoDetectExecution({resolution_master_dimensions:[{input_width:640,input_height:480,output_width:512,output_height:512}]});
    assert.equal(c.detectedDimensions.width,800);assert.equal(c.node.properties.autoDetectSource,"frontend");
    assert.equal(c.node.properties.autoDetectWidth,800);assert.equal(requests.length,2);
});

test("effective duplicate input, disconnect and reconnect are actual topology changes",async()=>{
    const {c,requests}=fixture();await c.checkForImageDimensions();
    c.node.inputs.push({name:"input_image",link:2});await c.checkForImageDimensions();assert.equal(requests.length,1);
    c.node.inputs[0].link=null;await c.checkForImageDimensions();assert.equal(requests.length,2);
    c.node.inputs[1].link=null;await c.checkForImageDimensions();assert.equal(c.detectedDimensions,null);
    c.node.inputs[1].link=3;await c.checkForImageDimensions();assert.equal(requests.length,3);
});

test("restore preserves saved output until dimensions actually change",async()=>{
    const {c,source,requests}=fixture();
    Object.assign(c.node.properties,{autoDetectSource:"frontend",autoDetectWidth:640,autoDetectHeight:480});
    c.prepareAutoDetectWorkflowRestore();await c.checkForImageDimensions();
    assert.equal(c.node.properties.autoDetectSource,"frontend");assert.equal(requests.length,0);
    source._gallery.selectedImage="b.png";await c.checkForImageDimensions();assert.equal(requests.length,0);
    source._gallery.selectedImage="c.png";await c.checkForImageDimensions();assert.equal(requests.length,1);
});

test("failed calculation never acknowledges frontend automation",async()=>{
    const {c}=fixture();c.requestBackendCalculation=async()=>null;
    let fallback=0;c.setDimensions=()=>fallback++;
    await c.checkForImageDimensions();await c.checkForImageDimensions();
    assert.equal(c.node.properties.autoDetectSource,"backend");assert.equal(fallback,1);
});

test("one active observer; stopping or unavailable workspace does not restart",async()=>{
    const {c}=fixture();c.startAutoDetect();const timer=c.dimensionCheckInterval;c.startAutoDetect();
    try{assert.ok(timer!=null);assert.equal(c.dimensionCheckInterval,timer);}
    finally{c.stopAutoDetect();}
    assert.equal(c.dimensionCheckInterval,null);
    c.isWorkspaceActive=()=>false;c.startAutoDetect();assert.equal(c.dimensionCheckInterval,null);
});

test("temporary loss of a matching restored preview does not erase its acknowledgment",async()=>{
    const source={id:9,type:"LoadImage",widgets:[{name:"image",value:"a.png"}],
        imgs:[{complete:true,naturalWidth:640,naturalHeight:480,src:"/view?filename=a.png&type=input"}]};
    const {c,requests}=fixture(source);
    Object.assign(c.node.properties,{autoDetectSource:"frontend",autoDetectWidth:640,autoDetectHeight:480});
    c.prepareAutoDetectWorkflowRestore();await c.checkForImageDimensions();
    const image=source.imgs[0];source.imgs=[];await c.checkForImageDimensions();
    assert.equal(c.getAutoDetectLiveStatus().code,"waiting");
    assert.equal(c.node.properties.autoDetectSource,"frontend");
    source.imgs=[image];await c.checkForImageDimensions();assert.equal(requests.length,0);
    assert.equal(c.node.properties.autoDetectSource,"frontend");
    source.widgets[0].value="b.png";await c.checkForImageDimensions();
    assert.equal(c.node.properties.autoDetectSource,"backend");
    assert.equal(c.node.properties.autoDetectWidth,0);
});

test("restoring an unresolved selection cannot suppress a new known selection",async()=>{
    const {c,source,requests}=fixture(gallery("missing.png"));
    Object.assign(c.node.properties,{autoDetectSource:"frontend",autoDetectWidth:640,autoDetectHeight:480});
    c.prepareAutoDetectWorkflowRestore();await c.checkForImageDimensions();
    assert.equal(requests.length,0);
    source._gallery.selectedImage="c.png";await c.checkForImageDimensions();
    assert.equal(requests.length,1);assert.equal(c.detectedDimensions.width,800);
});

test("linked gallery file parameters are not a certified frontend source",async()=>{
    const {c,source,requests}=fixture();
    source.inputs=[{name:"source_folder",link:3}];
    await c.checkForImageDimensions();assert.equal(requests.length,0);assert.equal(c.detectedDimensions,null);
});

test("independent controllers neither modify foreign callbacks nor share observations",async()=>{
    const first=fixture(),second=fixture(first.source);
    const callback=()=>{};first.source.widgets=[{name:"selected_image",value:"a.png",callback}];
    await first.c.checkForImageDimensions();await second.c.checkForImageDimensions();
    first.c.stopAutoDetect();first.source._gallery.selectedImage="c.png";first.source.widgets[0].value="c.png";
    await second.c.checkForImageDimensions();
    assert.equal(first.c.detectedDimensions.width,640);
    assert.equal(second.c.detectedDimensions.width,800);
    assert.equal(first.source.widgets[0].callback,callback);
});

test("serialized gallery selection is authoritative during upstream restore",async()=>{
    const source=gallery("");
    source.widgets=[{name:"selected_image",value:"a.png"},{name:"source_folder",value:"folder"}];
    const {c}=fixture(source);
    await c.checkForImageDimensions();
    assert.equal(c.detectedDimensions.width,640);
    assert.equal(c.node.properties.autoDetectSource,"frontend");
});
