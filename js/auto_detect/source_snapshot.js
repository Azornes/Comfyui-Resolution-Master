import { findInputIndex, isInputConnected, inputLink, inputSource } from "../node/graph_inputs.js";

function widget(node,name) {
    return node?.widgets?.find(w=>w.name===name);
}
function dimensions(width,height) {
    return [width,height].every(v=>Number.isSafeInteger(Number(v))&&Number(v)>0)
        ? {width:Number(width),height:Number(height)} : null;
}
function isType(node,name) {
    return node?.type===name||node?.comfyClass===name||node?.constructor?.nodeData?.name===name;
}

// LocalImageGallery serializes these two properties, not the displayed widget values.
function galleryInput(node,name,fallback) {
    const input=widget(node,name);
    return typeof input?.serializeValue==="function"
        ? node.properties?.[name]||""
        : input?.value??node.properties?.[name]??fallback;
}

function fileIdentity(selection,root="input") {
    const annotation=/\s*\[(input|output|temp)\]\s*$/i.exec(selection);
    const path=(annotation?selection.slice(0,annotation.index):selection).replaceAll("\\","/");
    const slash=path.lastIndexOf("/");
    return {filename:path.slice(slash+1),subfolder:path.slice(0,Math.max(0,slash)),
        type:annotation?annotation[1].toLowerCase():root};
}

function matchingView(raw,file) {
    if(!raw)return null;
    try {
        const url=new URL(raw,globalThis.location?.href??"http://localhost");
        const q=url.searchParams;
        if(!["http:","https:"].includes(url.protocol)||!url.pathname.endsWith("/view")||!q.has("filename"))return null;
        const actual=fileIdentity(q.get("filename"),q.get("type")||"output");
        if(actual.filename!==file.filename)return null;
        // The native view endpoint resolves asset hashes independently of the folder.
        if(!file.subfolder&&file.filename.startsWith("blake3:"))return q.get("filename")===file.filename?url:null;
        return actual.type===file.type&&(q.get("subfolder")||"")===file.subfolder?url:null;
    }catch{return null;}
}

function loadedSize(image) {
    return image?.complete?dimensions(image.naturalWidth,image.naturalHeight):null;
}

// A read-only native preview is preferred. Vue can expose a downscaled blob;
// its full-source URL is useful, but its rendered naturalWidth is not.
function fileSnapshot(source,file,snapshot,previous,original,api) {
    const image=source.imgs?.[0];
    const native=matchingView(image?.currentSrc||image?.src,file);
    const sameRead=sameImageSource(original,snapshot);
    if(!image?.dataset?.fullSrc&&!image?.dataset?.fileUrl&&native&&!native.searchParams.has("res")){
        const size=loadedSize(image);
        if(size)return {...snapshot,kind:"known",...size};
        if(!image.complete)return snapshot;
    }
    // HDR previews are not a browser-decodable original image contract.
    if(image?.dataset?.fileUrl&&matchingView(image.dataset.fileUrl,file))return snapshot;
    if(source.isLoading&&!native&&!image?.dataset?.fullSrc)return snapshot;
    if(!api?.apiURL)return snapshot;
    const full=matchingView(image?.dataset?.fullSrc,file)??native;
    // Give the host the first opportunity to load the selection. A subsequent
    // normal sample may read an unavailable original (including offscreen nodes).
    if(!full&&!sameRead&&!sameImageSource(previous,snapshot)&&!source.flags?.collapsed)return snapshot;
    const fallback=api.apiURL("/view?"+new URLSearchParams(file));
    const host=new URL(fallback,globalThis.location?.href??"http://localhost");
    let url=sameRead?original.url:fallback;
    if(full?.origin===host.origin){
        if(full.searchParams.has("res"))full.searchParams.delete("res");
        // Preserve the host URL byte-for-byte where possible for browser reuse.
        url=full.href;
    }
    const size=sameRead&&original.url===url?(original.size??loadedSize(original.image)):null;
    return {...snapshot,originalUrl:url,...(size?{kind:"known",...size}:{})};
}

export function sameImageSource(a,b) {
    return !!a&&!!b&&a.source===b.source&&a.key===b.key;
}
export function sameSnapshot(a,b) {
    return sameImageSource(a,b)&&a.kind===b.kind&&a.width===b.width&&a.height===b.height;
}

export function readImageSnapshot(node,graph,previous,original,api) {
    const index=findInputIndex(node,"input_image");
    if(!isInputConnected(node,index))return {source:null,key:"disconnected",kind:"disconnected"};
    const link=inputLink(node,index,graph),source=inputSource(node,index,graph);
    const connection=[index,link?.id??node.inputs?.[index]?.link??null,link?.origin_id??null,link?.origin_slot??null];
    const make=(identity,size,kind=size?"known":"unknown")=>({source,key:JSON.stringify([...connection,identity]),kind,...(size??{})});
    if(!source)return make(null,null);
    if(isType(source,"LocalImageGallery")){
        const gallery=source._gallery;
        if(["selected_image","source_folder"].some(name=>isInputConnected(source,findInputIndex(source,name))))
            return make(["gallery","linked"],null);
        const selection=galleryInput(source,"selected_image",gallery?.selectedImage??"");
        const folder=galleryInput(source,"source_folder",gallery?.selectedImageSource||source.properties?.actual_source||"");
        const identity=["gallery",folder,selection];
        if(["","none","null","undefined"].includes(String(selection).trim().toLowerCase()))return make(identity,null,"empty");
        const records=gallery?.availableImages;
        if(!folder||folder==="__ALL__"||!Array.isArray(records))return make(identity,null);
        const matches=records.filter(record=>(record.original_name??record.name)===selection&&record.source===folder);
        if(matches.length===1)return make(identity,dimensions(matches[0].width,matches[0].height));
        const unknown=make(identity,null);
        // Pagination does not change a verified selection.
        if(!matches.length&&sameImageSource(previous,unknown)&&previous.kind==="known")return previous;
        return unknown;
    }
    if(isType(source,"LayerForgeNode")){
        const canvas=source.canvasWidget?.canvas,area=canvas?.outputAreaBounds;
        return make(["layerforge",area?.x??0,area?.y??0],dimensions(area?.width??canvas?.width,area?.height??canvas?.height));
    }
    if(isType(source,"LoadImage")||isType(source,"LoadImageOutput")){
        const selection=widget(source,"image")?.value;
        if(typeof selection!=="string"||!selection||isInputConnected(source,findInputIndex(source,"image")))return make(["file",null],null);
        // Both native loaders resolve unannotated execution paths under input.
        const file=fileIdentity(selection);
        return fileSnapshot(source,file,make(["file",file],null),previous,original,api);
    }
    // Arbitrary preview images do not certify the connected output tensor.
    return make(["runtime"],null);
}
