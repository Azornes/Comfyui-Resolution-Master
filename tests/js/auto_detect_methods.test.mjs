import assert from "node:assert/strict";
import test, { beforeEach, afterEach } from "node:test";
import { autoDetectMethods } from "../../js/auto_detect/auto_detect_methods.js";
import { sameSnapshot } from "../../js/auto_detect/source_snapshot.js";

function galleryRecord(original_name,source,width,height,version=1) {
    return {original_name,source,width,height,
        preview_url:"/imagegallery/thumb?filename="+encodeURIComponent(original_name)+"&source="+encodeURIComponent(source)+"&t="+version};
}

const nativeFetch=globalThis.fetch,nativeBitmap=globalThis.createImageBitmap;
let gallerySources=[],galleryLoads=[];
function thumbnailResponse(width,height,generated=true) {
    return {ok:true,headers:new Map([["content-type","image/webp"],
        ["cache-control",generated?"public, max-age=86400":""]]),
        blob:async()=>({width,height}),body:{cancel:async()=>{}}};
}
beforeEach(()=>{
    gallerySources=[];galleryLoads=[];
    globalThis.fetch=async(url,options)=>{
        galleryLoads.push({url,options});
        const record=gallerySources.flatMap(s=>s._gallery.availableImages??[])
            .find(r=>r.preview_url&&new URL(r.preview_url,"http://localhost").href===url);
        if(!record)throw Error("unmatched test gallery URL: "+url);
        const scale=Math.min(1,400/Math.max(record.width,record.height));
        return thumbnailResponse(record.thumbWidth??Math.max(1,Math.round(record.width*scale)),
            record.thumbHeight??Math.max(1,Math.round(record.height*scale)),record.generated!==false);
    };
    globalThis.createImageBitmap=async blob=>({...blob,close(){}});
});
afterEach(()=>{
    globalThis.fetch=nativeFetch;
    if(nativeBitmap===undefined)delete globalThis.createImageBitmap;
    else globalThis.createImageBitmap=nativeBitmap;
});

// Existing identity/ownership regressions wait for the mocked native
// thumbnail read; the real controller still decides source and geometry.
async function settleGallery(c) {
    if(c.node.getInputNode()?.type!=="LocalImageGallery")return;
    c.observeImage();
    for(let i=0;i<20&&c.originalImageRead?.cancel;i++)await Promise.resolve();
    assert.ok(!c.originalImageRead?.cancel);
}
async function check(c) {
    await settleGallery(c);
    return c.checkForImageDimensions();
}

function gallery(name="a.png") {
    return {id:9,type:"LocalImageGallery",widgets:[],_gallery:{
        selectedImage:name,selectedImageSource:"folder",selectedImageWidth:10,selectedImageHeight:10,
        availableImages:[galleryRecord("a.png","folder",640,480),
            galleryRecord("b.png","folder",640,480),
            galleryRecord("c.png","folder",800,600)]
    }};
}

function fixture(source=gallery()) {
    if(source.type==="LocalImageGallery")gallerySources.push(source);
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
    await check(c);await check(c);
    assert.equal(requests.length,1);
    source._gallery.selectedImage="b.png";await check(c);
    assert.equal(requests.length,2);
    assert.equal(c.node.properties.autoDetectSource,"frontend");
});

test("no-op gallery interaction has no watcher or invalidation",async()=>{
    const {c,source,requests}=fixture();
    let listeners=0;source._gallery.elements={viewport:{addEventListener(){listeners++;}}};
    const callback=()=>{};source.widgets=[{name:"selected_image",value:"a.png",callback}];
    await check(c);await check(c);
    assert.equal(listeners,0);assert.equal(source.widgets[0].callback,callback);
    assert.equal(requests.length,1);
});

test("unknown gallery selections preserve identity and reject previous calculation",async()=>{
    const {c,source,commits}=fixture();
    await settleGallery(c);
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
    await settleGallery(c);
    let resolve;c.requestBackendCalculation=()=>new Promise(r=>resolve=r);
    const old=c.checkForImageDimensions();source._gallery.selectedImage="c.png";
    resolve({width:640,height:480});await old;assert.deepEqual(commits,[]);
    c.requestBackendCalculation=async(_a,size)=>size;await check(c);
    assert.deepEqual(commits,[800]);
});

test("source-bound metadata survives pagination only for unchanged selection",async()=>{
    const {c,source,requests}=fixture();
    await check(c);assert.equal(c.detectedDimensions.width,640);
    source._gallery.availableImages=[];await check(c);
    assert.equal(c.detectedDimensions.width,640);assert.equal(requests.length,1);
    source._gallery.selectedImage="b.png";await check(c);
    assert.equal(c.detectedDimensions,null);
    source._gallery.availableImages=[galleryRecord("b.png","other",900,900)];
    await check(c);assert.equal(c.detectedDimensions,null);
    source._gallery.availableImages.push(galleryRecord("b.png","folder",1024,768));
    await check(c);assert.equal(c.detectedDimensions.width,1024);
    source._gallery.selectedImage="";await check(c);
    assert.equal(c.node.properties.autoDetectSource,"frontend-empty");
});

test("ambiguous or invalid metadata never uses stale raw fields",async()=>{
    const {c,source,requests}=fixture();
    source._gallery.availableImages.push({...source._gallery.availableImages[0]});
    await check(c);assert.equal(requests.length,0);
    source._gallery.availableImages=[galleryRecord("a.png","folder",0,480)];
    await check(c);assert.equal(c.detectedDimensions,null);
});

test("native file preview must be complete, full-size, and match actual selection",async()=>{
    const source={id:9,type:"LoadImage",widgets:[{name:"image",value:"folder/a.png"}],
        imgs:[{complete:true,naturalWidth:640,naturalHeight:480,src:"/view?filename=a.png&subfolder=folder&type=input"}]};
    const {c,requests}=fixture(source);
    await check(c);assert.equal(requests.length,1);
    source.widgets[0].value="folder/b.png";await check(c);assert.equal(c.detectedDimensions,null);
    source.imgs[0].src="/view?filename=b.png&subfolder=folder&type=input";source.imgs[0].complete=false;
    await check(c);assert.equal(requests.length,1);
    source.imgs[0].complete=true;source.imgs[0].dataset={fullSrc:source.imgs[0].src};
    await check(c);assert.equal(requests.length,1);
    delete source.imgs[0].dataset;await check(c);assert.equal(requests.length,2);
});

test("unattributable arbitrary output waits; execution never changes widgets",async()=>{
    const {c,requests}=fixture({id:9,type:"Other",imgs:[{complete:true,naturalWidth:640,naturalHeight:480}]});
    await check(c);assert.equal(requests.length,0);
    c.recordAutoDetectExecution({resolution_master_dimensions:[{input_width:800,input_height:600,output_width:1024,output_height:768}]});
    assert.equal(c.lastRunDimensions.input_width,800);assert.equal(c.widthWidget.value,512);
    assert.equal(c.detectedDimensions,null);assert.equal(c.node.properties.autoDetectSource,"backend");
    c.prepareAutoDetectWorkflowRestore();assert.equal(c.lastRunDimensions,null);
});

test("old execution cannot revoke current live acknowledgment",async()=>{
    const {c,source,requests}=fixture();
    await check(c);source._gallery.selectedImage="c.png";await check(c);
    c.recordAutoDetectExecution({resolution_master_dimensions:[{input_width:640,input_height:480,output_width:512,output_height:512}]});
    assert.equal(c.detectedDimensions.width,800);assert.equal(c.node.properties.autoDetectSource,"frontend");
    assert.equal(c.node.properties.autoDetectWidth,800);assert.equal(requests.length,2);
});

test("effective duplicate input, disconnect and reconnect are actual topology changes",async()=>{
    const {c,requests}=fixture();await check(c);
    c.node.inputs.push({name:"input_image",link:2});await check(c);assert.equal(requests.length,1);
    c.node.inputs[0].link=null;await check(c);assert.equal(requests.length,2);
    c.node.inputs[1].link=null;await check(c);assert.equal(c.detectedDimensions,null);
    c.node.inputs[1].link=3;await check(c);assert.equal(requests.length,3);
});

test("restore preserves saved output until dimensions actually change",async()=>{
    const {c,source,requests}=fixture();
    Object.assign(c.node.properties,{autoDetectSource:"frontend",autoDetectWidth:640,autoDetectHeight:480});
    c.prepareAutoDetectWorkflowRestore();await check(c);
    assert.equal(c.node.properties.autoDetectSource,"frontend");assert.equal(requests.length,0);
    source._gallery.selectedImage="b.png";await check(c);assert.equal(requests.length,0);
    source._gallery.selectedImage="c.png";await check(c);assert.equal(requests.length,1);
});

test("failed calculation never acknowledges frontend automation",async()=>{
    const {c}=fixture();c.requestBackendCalculation=async()=>null;
    let fallback=0;c.setDimensions=()=>fallback++;
    await check(c);await check(c);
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
    c.prepareAutoDetectWorkflowRestore();await check(c);
    const image=source.imgs[0];source.imgs=[];await check(c);
    assert.equal(c.getAutoDetectLiveStatus().code,"waiting");
    assert.equal(c.node.properties.autoDetectSource,"frontend");
    source.imgs=[image];await check(c);assert.equal(requests.length,0);
    assert.equal(c.node.properties.autoDetectSource,"frontend");
    source.widgets[0].value="b.png";await check(c);
    assert.equal(c.node.properties.autoDetectSource,"backend");
    assert.equal(c.node.properties.autoDetectWidth,0);
});

test("restoring an unresolved selection cannot suppress a new known selection",async()=>{
    const {c,source,requests}=fixture(gallery("missing.png"));
    Object.assign(c.node.properties,{autoDetectSource:"frontend",autoDetectWidth:640,autoDetectHeight:480});
    c.prepareAutoDetectWorkflowRestore();await check(c);
    assert.equal(requests.length,0);
    source._gallery.selectedImage="c.png";await check(c);
    assert.equal(requests.length,1);assert.equal(c.detectedDimensions.width,800);
});

test("linked gallery file parameters are not a certified frontend source",async()=>{
    const {c,source,requests}=fixture();
    source.inputs=[{name:"source_folder",link:3}];
    await check(c);assert.equal(requests.length,0);assert.equal(c.detectedDimensions,null);
});

test("independent controllers neither modify foreign callbacks nor share observations",async()=>{
    const first=fixture(),second=fixture(first.source);
    const callback=()=>{};first.source.widgets=[{name:"selected_image",value:"a.png",callback}];
    await check(first.c);await check(second.c);
    first.c.stopAutoDetect();first.source._gallery.selectedImage="c.png";first.source.widgets[0].value="c.png";
    await check(second.c);
    assert.equal(first.c.detectedDimensions.width,640);
    assert.equal(second.c.detectedDimensions.width,800);
    assert.equal(first.source.widgets[0].callback,callback);
});

test("serialized gallery selection is authoritative during upstream restore",async()=>{
    const source=gallery("");
    source.widgets=[{name:"selected_image",value:"a.png"},{name:"source_folder",value:"folder"}];
    const {c}=fixture(source);
    await check(c);
    assert.equal(c.detectedDimensions.width,640);
    assert.equal(c.node.properties.autoDetectSource,"frontend");
});

test("gallery follows the actual upstream serialized properties, not displayed widgets",async()=>{
    const source=gallery("same.png");
    source.properties={selected_image:"same.png",source_folder:"folder-B",actual_source:"folder-A"};
    let serializerCalls=0;
    source.widgets=[{name:"selected_image",value:"other.png",serializeValue:()=>{serializerCalls++;return source.properties.selected_image;}},
        {name:"source_folder",value:"folder-A",serializeValue:()=>{serializerCalls++;return source.properties.source_folder;}}];
    source._gallery.availableImages=[
        galleryRecord("same.png","folder-A",800,600),
        galleryRecord("same.png","folder-B",1280,720)];
    const {c,requests}=fixture(source);
    await check(c);
    assert.deepEqual(requests,[{width:1280,height:720}]);assert.equal(serializerCalls,0);
    source.properties.source_folder="__ALL__";await check(c);assert.equal(c.detectedDimensions,null);
    source.properties.source_folder="";await check(c);assert.equal(c.detectedDimensions,null);
    source.properties.source_folder="folder-A";await check(c);
    assert.deepEqual(requests.at(-1),{width:800,height:600});
    source.properties.selected_image="";await check(c);
    assert.equal(c.node.properties.autoDetectSource,"frontend-empty");
});

function nativeReader(t,source) {
    const {c,requests,commits}=fixture(source),images=[];
    const previous=globalThis.Image;
    globalThis.Image=class {
        complete=false;
        naturalWidth=0;
        naturalHeight=0;
        set src(url){this.url=url;images.push(this);}
        removeAttribute(name){if(name==="src")this.cancelled=true;}
        finish(width,height){this.naturalWidth=width;this.naturalHeight=height;this.complete=true;
            (width&&height?this.onload:this.onerror)?.();}
    };
    t.after(()=>{if(previous===undefined)delete globalThis.Image;else globalThis.Image=previous;});
    c.app={api:{apiURL:path=>"/api"+path}};
    return {c,requests,commits,images};
}

test("native original preview needs no duplicate image load",async t=>{
    const source={type:"LoadImage",widgets:[{name:"image",value:"large.png"}],
        imgs:[{complete:true,naturalWidth:2048,naturalHeight:1152,src:"/api/view?filename=large.png&type=input"}]};
    const {c,images,requests}=nativeReader(t,source);
    await c.checkForImageDimensions();await c.checkForImageDimensions();
    assert.deepEqual(requests,[{width:2048,height:1152}]);assert.equal(images.length,0);
});

test("Vue downscaled previews use their native original URL once, never the thumbnail size",async t=>{
    const source={type:"LoadImage",widgets:[{name:"image",value:"large image.png"}],
        imgs:[{complete:true,naturalWidth:1024,naturalHeight:576,src:"blob:preview",
            dataset:{fullSrc:"/api/view?filename=large%20image.png&type=input&rand=abc"}}]};
    const {c,images,requests}=nativeReader(t,source);
    await c.checkForImageDimensions();await c.checkForImageDimensions();
    assert.equal(images.length,1);assert.equal(images[0].url,"http://localhost/api/view?filename=large%20image.png&type=input&rand=abc");
    assert.equal(requests.length,0);
    images[0].finish(2048,1152);await c.checkForImageDimensions();await c.checkForImageDimensions();
    assert.deepEqual(requests,[{width:2048,height:1152}]);assert.equal(images.length,1);
    assert.equal(c.originalImageRead.cancel,null);
    assert.deepEqual(c.originalImageRead.size,{width:2048,height:1152});
    source.imgs[0].dataset.fullSrc="/api/view?filename=large%20image.png&type=input&rand=next";
    await c.checkForImageDimensions();assert.equal(images.length,2);assert.equal(c.detectedDimensions,null);
    images[1].finish(3072,1728);await c.checkForImageDimensions();
    assert.deepEqual(requests.at(-1),{width:3072,height:1728});
});

test("unavailable preview loads only after host opportunity; stale original is released",async t=>{
    const source={type:"LoadImage",widgets:[{name:"image",value:"a.png"}]};
    const {c,images,requests}=nativeReader(t,source);
    await c.checkForImageDimensions();assert.equal(images.length,0);
    await c.checkForImageDimensions();assert.equal(images.length,1);
    source.widgets[0].value="b.png";await c.checkForImageDimensions();assert.equal(images[0].cancelled,true);
    await c.checkForImageDimensions();assert.equal(images.length,2);
    images[0].finish(2048,1152);await c.checkForImageDimensions();assert.equal(requests.length,0);
    images[1].finish(1600,1200);await c.checkForImageDimensions();await c.checkForImageDimensions();
    assert.deepEqual(requests,[{width:1600,height:1200}]);assert.equal(images.length,2);
    c.stopAutoDetect();assert.deepEqual(c.originalImageRead.size,{width:1600,height:1200});
    c._disposed=true;c.stopAutoDetect();assert.equal(c.originalImageRead,null);
});

test("native preview wins when it appears before a second sample; collapsed source can read immediately",async t=>{
    const source={type:"LoadImage",widgets:[{name:"image",value:"a.png"}]};
    const {c,images,requests}=nativeReader(t,source);
    await c.checkForImageDimensions();
    source.imgs=[{complete:true,naturalWidth:640,naturalHeight:480,src:"/api/view?filename=a.png&type=input"}];
    await c.checkForImageDimensions();assert.equal(images.length,0);assert.equal(requests.length,1);
    source.widgets[0].value="b.png";source.imgs=undefined;source.flags={collapsed:true};
    await c.checkForImageDimensions();assert.equal(images.length,1);
    images[0].finish(0,0);await c.checkForImageDimensions();await c.checkForImageDimensions();
    assert.equal(images.length,1);assert.equal(requests.length,1);
});

test("native annotations are normalized on both sides; mismatched roots and resized previews are not certified",async()=>{
    const source={type:"LoadImageOutput",widgets:[{name:"image",value:"folder/out.png [output]"}],
        imgs:[{complete:true,naturalWidth:640,naturalHeight:480,src:"/view?filename=out.png%20%5Boutput%5D&subfolder=folder&type=output"}]};
    const {c,requests}=fixture(source);
    await c.checkForImageDimensions();assert.equal(requests.length,1);
    source.widgets[0].value="folder/out.png [temp]";await c.checkForImageDimensions();assert.equal(c.detectedDimensions,null);
    source.imgs[0].src="/view?filename=out.png&subfolder=folder&type=temp";await c.checkForImageDimensions();assert.equal(requests.length,2);
    source.imgs[0].src+="&res=1024";await c.checkForImageDimensions();assert.equal(c.detectedDimensions,null);
    source.widgets[0].value="out.png";source.imgs[0].src="/view?filename=out.png&type=output";await c.checkForImageDimensions();assert.equal(c.detectedDimensions,null);
    source.imgs[0].src="/view?filename=out.png&type=input";await c.checkForImageDimensions();assert.equal(requests.length,3);
});

test("asset hash identity is exact and independent of preview root",async()=>{
    const hash="blake3:"+"a".repeat(64);
    const source={type:"LoadImage",widgets:[{name:"image",value:hash}],
        imgs:[{complete:true,naturalWidth:1280,naturalHeight:720,src:"/view?filename="+encodeURIComponent(hash)+"&type=output"}]};
    const {c,requests}=fixture(source);
    await c.checkForImageDimensions();assert.equal(requests.length,1);
    source.widgets[0].value="blake3:"+"b".repeat(64);await c.checkForImageDimensions();assert.equal(c.detectedDimensions,null);
});

test("unrelated nodes are not certified by coincidental gallery or canvas fields",async()=>{
    const source={type:"Other",_gallery:gallery()._gallery,canvasWidget:{canvas:{outputAreaBounds:{width:640,height:480}}}};
    const {c,requests}=fixture(source);
    await c.checkForImageDimensions();assert.equal(requests.length,0);assert.equal(c.detectedDimensions,null);
});

test("temporary loss of a live preview does not turn a later same-size selection into a restore",async()=>{
    const source={type:"LoadImage",widgets:[{name:"image",value:"a.png"}],
        imgs:[{complete:true,naturalWidth:640,naturalHeight:480,src:"/view?filename=a.png&type=input"}]};
    const {c,requests}=fixture(source);
    await c.checkForImageDimensions();assert.equal(requests.length,1);
    const image=source.imgs[0];source.imgs=[];await c.checkForImageDimensions();
    source.imgs=[image];await c.checkForImageDimensions();
    assert.equal(requests.length,1);assert.equal(c.autoDetectRestore,null);
    source.widgets[0].value="b.png";image.src="/view?filename=b.png&type=input";
    await c.checkForImageDimensions();assert.equal(requests.length,2);
});

test("late native Vue promotion preserves the fallback result and only genuine version changes read again",async t=>{
    const source={type:"LoadImage",widgets:[{name:"image",value:"big.png"}]};
    const {c,images,requests}=nativeReader(t,source);
    await c.checkForImageDimensions();await c.checkForImageDimensions();
    assert.equal(images.length,1);
    images[0].finish(2048,1152);await c.checkForImageDimensions();
    source.imgs=[{complete:true,naturalWidth:1024,naturalHeight:576,src:"blob:preview",
        dataset:{fullSrc:"/api/view?filename=big.png&type=input&rand=native"}}];
    await c.checkForImageDimensions();
    assert.equal(images.length,1);assert.equal(c.getAutoDetectLiveStatus().code,"live");
    assert.deepEqual(requests,[{width:2048,height:1152}]);
    source.imgs[0].dataset.fullSrc+="2";
    await c.checkForImageDimensions();assert.equal(images.length,2);
    assert.equal(c.getAutoDetectLiveStatus().code,"waiting");
    images[1].finish(3072,1728);await c.checkForImageDimensions();
    assert.deepEqual(requests.at(-1),{width:3072,height:1728});
});

test("late native publication during a fallback keeps one read; failure can use the native URL once",async t=>{
    const source={type:"LoadImage",widgets:[{name:"image",value:"big.png"}],flags:{collapsed:true}};
    const {c,images,requests}=nativeReader(t,source);
    await c.checkForImageDimensions();assert.equal(images.length,1);
    source.imgs=[{complete:true,naturalWidth:1024,naturalHeight:576,src:"blob:preview",
        dataset:{fullSrc:"/api/view?filename=big.png&type=input&rand=native"}}];
    await c.checkForImageDimensions();assert.equal(images.length,1);
    images[0].finish(0,0);await c.checkForImageDimensions();assert.equal(images.length,2);
    images[1].finish(0,0);
    for(let i=0;i<20;i++)await c.checkForImageDimensions();
    assert.equal(images.length,2);assert.equal(requests.length,0);
    assert.equal(c.getAutoDetectLiveStatus().code,"waiting");
    c.stopAutoDetect();c.startAutoDetect();
    try{
        assert.equal(images.length,3);
        images[2].finish(2048,1152);await c.checkForImageDimensions();
        assert.deepEqual(requests,[{width:2048,height:1152}]);
    }finally{c.stopAutoDetect();}
});

test("unchanged source resumes without reloading successful or pending reads; restore revokes ownership",async t=>{
    const source={type:"LoadImage",widgets:[{name:"image",value:"large.png"}],
        imgs:[{complete:true,naturalWidth:1024,naturalHeight:576,src:"blob:preview",
            dataset:{fullSrc:"/api/view?filename=large.png&type=input&rand=v1"}}]};
    const {c,images,requests}=nativeReader(t,source);
    await c.checkForImageDimensions();assert.equal(images.length,1);
    c.stopAutoDetect();images[0].finish(2048,1152);
    assert.equal(c.originalImageRead.cancel,null);assert.equal(requests.length,0);
    await c.checkForImageDimensions();assert.equal(images.length,1);
    c.stopAutoDetect();await c.checkForImageDimensions();
    assert.equal(images.length,1);assert.deepEqual(requests,[{width:2048,height:1152}]);
    source.imgs[0].dataset.fullSrc+="2";await c.checkForImageDimensions();
    const stale=images[1].onload;
    c.prepareAutoDetectWorkflowRestore();assert.equal(images[1].cancelled,true);
    stale?.();assert.equal(c.originalImageRead,null);
    await c.checkForImageDimensions();assert.equal(images.length,3);
    c._disposed=true;c.stopAutoDetect();assert.equal(images[2].cancelled,true);
    assert.equal(c.originalImageRead,null);
});

test("native original is reused after suspension and temporary preview loss",async t=>{
    const source={type:"LoadImageOutput",widgets:[{name:"image",value:"out.png [output]"}],
        imgs:[{complete:true,naturalWidth:640,naturalHeight:480,src:"/api/view?filename=out.png&type=output&rand=v1"}]};
    const {c,images,requests}=nativeReader(t,source);
    await c.checkForImageDimensions();c.stopAutoDetect();
    const img=source.imgs[0];source.imgs=[];
    await c.checkForImageDimensions();assert.equal(images.length,0);
    assert.equal(c.getAutoDetectLiveStatus().code,"live");
    source.imgs=[img];await c.checkForImageDimensions();assert.equal(images.length,0);
    assert.deepEqual(requests,[{width:640,height:480}]);
});

test("Gallery generated thumbnail determines exact original axes for all eight EXIF orientations",async()=>{
    const source=gallery("portrait.jpg"),{c,requests}=fixture(source);
    for(let orientation=1;orientation<=8;orientation++){
        const swapped=orientation>=5;
        source._gallery.availableImages=[{...galleryRecord("portrait.jpg","folder",4032,3024,orientation),
            thumbWidth:swapped?300:400,thumbHeight:swapped?400:300}];
        await check(c);
        assert.equal(c.detectedDimensions.width,swapped?3024:4032);
        assert.equal(c.detectedDimensions.height,swapped?4032:3024);
        assert.equal(c.getAutoDetectLiveStatus().code,"live");
        await check(c);
        assert.equal(galleryLoads.length,orientation);
    }
    assert.deepEqual(requests,[{width:4032,height:3024},{width:3024,height:4032}]);
    assert.ok(galleryLoads.every(x=>x.url.includes("/imagegallery/thumb?")));
});

test("Gallery square original is orientation invariant and small generated thumbnail has exact dimensions",async()=>{
    const source=gallery("square.webp"),{c,requests}=fixture(source);
    source._gallery.availableImages=[galleryRecord("square.webp","folder",4032,4032)];
    await check(c);assert.equal(galleryLoads.length,0);
    assert.deepEqual(requests.at(-1),{width:4032,height:4032});
    source._gallery.selectedImage="small.tiff";
    source._gallery.availableImages=[{...galleryRecord("small.tiff","folder",120,90),thumbWidth:90,thumbHeight:120}];
    await check(c);assert.equal(galleryLoads.length,1);
    assert.deepEqual(requests.at(-1),{width:90,height:120});
});

test("Gallery fallback original response, ambiguous rounded square and inconsistent shape never certify raw dimensions",async()=>{
    const source=gallery("portrait.webp"),{c,requests}=fixture(source);
    source._gallery.availableImages=[{...galleryRecord("portrait.webp","folder",4032,3024),
        thumbWidth:4032,thumbHeight:3024,generated:false}];
    let decodes=0,cancels=0;
    const fetch=globalThis.fetch;
    globalThis.fetch=async(...args)=>{const response=await fetch(...args);response.body.cancel=async()=>cancels++;return response;};
    globalThis.createImageBitmap=async blob=>{decodes++;return {...blob,close(){}};};
    await check(c);
    for(let i=0;i<20;i++)await c.checkForImageDimensions();
    assert.equal(galleryLoads.length,1);assert.equal(decodes,0);assert.equal(cancels,1);
    assert.equal(c.getAutoDetectLiveStatus().code,"waiting");assert.equal(requests.length,0);
    source._gallery.availableImages=[{...galleryRecord("portrait.webp","folder",4032,3024,2),
        thumbWidth:300,thumbHeight:400}];
    await check(c);assert.deepEqual(requests.at(-1),{width:3024,height:4032});
    source._gallery.availableImages=[{...galleryRecord("portrait.webp","folder",4032,4031,3),
        thumbWidth:400,thumbHeight:400}];
    await check(c);assert.equal(c.getAutoDetectLiveStatus().code,"waiting");
    source._gallery.availableImages=[{...galleryRecord("portrait.webp","folder",4032,3024,4),
        thumbWidth:200,thumbHeight:400}];
    await check(c);assert.equal(c.getAutoDetectLiveStatus().code,"waiting");
    assert.equal(requests.length,1);
});

test("Gallery pending orientation survives pagination and suspension, but stale source cannot commit",async()=>{
    const source=gallery("a.png"),{c,requests}=fixture(source);
    const pending=[];
    globalThis.fetch=(url,options)=>new Promise(resolve=>pending.push({url,options,resolve}));
    await c.checkForImageDimensions();assert.equal(pending.length,1);
    source._gallery.availableImages=[];c.stopAutoDetect();
    pending[0].resolve(thumbnailResponse(300,400));
    await check(c);assert.deepEqual(requests,[{width:480,height:640}]);
    assert.equal(pending.length,1);
    source._gallery.selectedImage="b.png";
    source._gallery.availableImages=[galleryRecord("b.png","folder",640,480)];
    await c.checkForImageDimensions();assert.equal(pending.length,2);
    source._gallery.selectedImage="c.png";
    source._gallery.availableImages=[galleryRecord("c.png","folder",800,600)];
    await c.checkForImageDimensions();assert.equal(pending.length,3);
    assert.equal(pending[1].options.signal.aborted,true);
    pending[1].resolve(thumbnailResponse(400,300));
    pending[2].resolve(thumbnailResponse(400,300));
    await check(c);assert.deepEqual(requests.at(-1),{width:800,height:600});
    assert.equal(requests.length,2);assert.equal(pending.length,3);
});

test("Gallery same URL geometry version change reloads once, wrong source URL cannot be used",async()=>{
    const source=gallery("a.png"),{c,requests}=fixture(source);
    await check(c);assert.equal(galleryLoads.length,1);
    source._gallery.availableImages=[galleryRecord("a.png","folder",1280,960)];
    await check(c);assert.equal(galleryLoads.length,2);
    assert.equal(galleryLoads[1].options.cache,"reload");
    assert.deepEqual(requests.at(-1),{width:1280,height:960});
    await check(c);assert.equal(galleryLoads.length,2);
    source._gallery.availableImages=[{...galleryRecord("a.png","folder",1280,960),
        preview_url:galleryRecord("a.png","other",1280,960).preview_url}];
    await check(c);assert.equal(galleryLoads.length,2);
    assert.equal(c.getAutoDetectLiveStatus().code,"waiting");
});

test("Gallery same URL recovery requires explicit stop/resume or changed native evidence",async()=>{
    const source=gallery("a.png"),{c,requests}=fixture(source);
    source._gallery.availableImages=[{...galleryRecord("a.png","folder",640,480),generated:false}];
    await check(c);assert.equal(galleryLoads.length,1);
    source._gallery.availableImages[0].generated=true;
    for(let i=0;i<20;i++)await c.checkForImageDimensions();
    assert.equal(galleryLoads.length,1);
    c.stopAutoDetect();c.startAutoDetect();
    try{
        await check(c);assert.equal(galleryLoads.length,2);
        assert.deepEqual(requests,[{width:640,height:480}]);
    }finally{c.stopAutoDetect();}
});

test("a failed independent fallback never duplicates an in-flight full native image",async t=>{
    const source={type:"LoadImage",widgets:[{name:"image",value:"a.png"}],flags:{collapsed:true}};
    const {c,images,requests}=nativeReader(t,source);
    await c.checkForImageDimensions();images[0].finish(0,0);
    source.imgs=[{complete:false,naturalWidth:0,naturalHeight:0,src:"/api/view?filename=a.png&type=input&rand=native"}];
    await c.checkForImageDimensions();assert.equal(images.length,1);
    source.imgs[0].complete=true;source.imgs[0].naturalWidth=640;source.imgs[0].naturalHeight=480;
    await c.checkForImageDimensions();assert.equal(images.length,1);
    assert.deepEqual(requests,[{width:640,height:480}]);
});

test("restored Gallery output is protected only until the actual oriented geometry differs",async()=>{
    const source=gallery("a.png"),{c,requests}=fixture(source);
    Object.assign(c.node.properties,{autoDetectSource:"frontend",autoDetectWidth:640,autoDetectHeight:480});
    c.prepareAutoDetectWorkflowRestore();await check(c);
    assert.equal(requests.length,0);
    source._gallery.selectedImage="b.png";
    c.observeImage();assert.equal(c.detectedDimensions,null);
    assert.equal(c.node.properties.autoDetectSource,"frontend");
    await check(c);assert.equal(requests.length,0);
    source._gallery.availableImages=[{...galleryRecord("b.png","folder",640,480,2),thumbWidth:300,thumbHeight:400}];
    await check(c);
    assert.deepEqual(requests,[{width:480,height:640}]);
    assert.equal(c.autoDetectRestore,null);
    assert.equal(c.node.properties.autoDetectWidth,480);
});
