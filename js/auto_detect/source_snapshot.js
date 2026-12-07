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

export function loadedSize(image) {
    return image?.complete?dimensions(image.naturalWidth,image.naturalHeight):null;
}

// A matching full native element needs no additional read. Vue exposes the
// rendered element and its full-source URL, not the worker's original size.
function fileSnapshot(source,file,snapshot,previous,original,api) {
    const image=source.imgs?.[0];
    const native=matchingView(image?.currentSrc||image?.src,file);
    const full=matchingView(image?.dataset?.fullSrc,file)??native;
    const sameRead=sameImageSource(original,snapshot);
    if(image?.dataset?.fileUrl&&matchingView(image.dataset.fileUrl,file))return snapshot;
    const nativeOriginal=!image?.dataset?.fullSrc&&!image?.dataset?.fileUrl&&native&&!native.searchParams.has("res");
    const direct=nativeOriginal?loadedSize(image):null;
    if(!api?.apiURL)return direct?{...snapshot,kind:"known",...direct}:snapshot;
    const fallback=api.apiURL("/view?"+new URLSearchParams(file));
    const host=new URL(fallback,globalThis.location?.href??"http://localhost");
    if(full?.searchParams.has("res"))full.searchParams.delete("res");
    const nativeUrl=full?.origin===host.origin?full.href:null;
    const versionChanged=sameRead&&nativeUrl&&original.version&&original.version!==nativeUrl;
    const reusable=sameRead&&!versionChanged;
    if(direct)return {...snapshot,kind:"known",...direct,originalUrl:nativeUrl??fallback,originalVersion:nativeUrl};
    // A native original that is still loading remains its own read owner.
    if(nativeOriginal&&!image.complete){
        if(!reusable)return snapshot;
        const size=original.size;
        return {...snapshot,originalUrl:original.url,originalVersion:nativeUrl??original.version,
            ...(size?{kind:"known",...size}:{})};
    }
    if(source.isLoading&&!full&&!reusable)return snapshot;
    // Keep the existing single native opportunity, not a second readiness timer.
    if(!full&&!sameRead&&!sameImageSource(previous,snapshot)&&!source.flags?.collapsed)return snapshot;
    // First publication of a native preview is not a new selected file. Retain
    // the in-flight/completed fallback; a later native version is different.
    // A failed fallback may recover on native publication, even at the same URL.
    const recover=reusable&&!original.cancel&&!original.size&&nativeUrl&&
        (!original.version||original.url!==nativeUrl);
    const keep=reusable&&!recover;
    const url=keep?original.url:nativeUrl??fallback;
    const size=keep?original.size:null;
    return {...snapshot,originalUrl:url,originalVersion:nativeUrl??(keep?original.version:null),
        replaceRead:Boolean(versionChanged||recover),...(size?{kind:"known",...size}:{})};
}

const GALLERY_THUMB_EDGE=400;

// The pinned Gallery list exposes exact *unoriented* original dimensions and
// a source/version-bound thumbnail URL. Never take the widget's raw geometry
// as an orientation-correct output. Reuse that URL (and its native HTTP cache).
function galleryPreviewUrl(record,selection,folder) {
    try {
        const base=new URL(globalThis.location?.href??"http://localhost");
        const url=new URL(record.preview_url,base.href);
        const q=url.searchParams;
        if(url.origin!==base.origin||!url.pathname.endsWith("/imagegallery/thumb")||
            q.get("filename")!==selection||q.get("source")!==folder||!q.has("t"))return null;
        // The Gallery route unquotes the already decoded query a second time.
        // Preserve literal percent escapes rather than reading a different file.
        if(/%[0-9a-f]{2}/i.test(selection)||/%[0-9a-f]{2}/i.test(folder)){
            q.set("filename",encodeURIComponent(selection));
            q.set("source",encodeURIComponent(folder));
        }
        return url.href;
    }catch{return null;}
}

function galleryGeometry(snapshot,raw,url,original) {
    if(!raw)return snapshot;
    // EXIF transforms cannot change a square's exact dimensions.
    if(raw.width===raw.height)return {...snapshot,kind:"known",...raw};
    if(!url)return snapshot;
    const version=JSON.stringify([url,raw.width,raw.height]);
    const sameRead=sameImageSource(original,snapshot);
    const changed=sameRead&&original.version!==version;
    const size=sameRead&&!changed?original.size:null;
    return {...snapshot,originalUrl:url,originalVersion:version,galleryRaw:raw,
        replaceRead:Boolean(changed),reloadOriginal:Boolean(changed&&original.url===url),
        ...(size?{kind:"known",...size}:{})};
}

// The exact original dimensions come from the list, never from scaling up a
// thumbnail. A verified EXIF-transposed, aspect-preserving thumbnail witnesses
// only the order of the two axes. A square rounded thumbnail is ambiguous.
function orientedGallerySize(raw,thumb) {
    if(!thumb)return null;
    const long=Math.max(raw.width,raw.height),short=Math.min(raw.width,raw.height);
    if(long<=GALLERY_THUMB_EDGE){
        return (thumb.width===raw.width&&thumb.height===raw.height)||
            (thumb.width===raw.height&&thumb.height===raw.width)?thumb:null;
    }
    const thumbLong=Math.max(thumb.width,thumb.height),thumbShort=Math.min(thumb.width,thumb.height);
    if(thumbLong!==GALLERY_THUMB_EDGE||thumb.width===thumb.height)return null;
    // A consistency check for the source-bound resize, not an estimate of size.
    if(Math.abs(thumbShort-thumbLong*short/long)>1)return null;
    return thumb.width>thumb.height?{width:long,height:short}:{width:short,height:long};
}

export async function readGallerySize(url,raw,signal,reload) {
    if(typeof globalThis.createImageBitmap!=="function")return null;
    const response=await fetch(url,{signal,redirect:"error",...(reload?{cache:"reload"}:{})});
    const cache=response.headers.get("cache-control")?.toLowerCase().split(",").map(v=>v.trim())??[];
    // Upstream generate_thumbnail transposes EXIF before thumbnail/save. Its
    // successful response explicitly sends WebP and this cache-control value.
    // On generation failure the same route can serve the *original* instead,
    // which is not an orientation witness (notably WebP/TIFF).
    if(!response.ok||response.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="image/webp"||
        !cache.includes("public")||!cache.includes("max-age=86400")){
        await response.body?.cancel?.();
        return null;
    }
    const bitmap=await createImageBitmap(await response.blob());
    try{return orientedGallerySize(raw,dimensions(bitmap.width,bitmap.height));}
    finally{bitmap.close();}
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
        const unknown=make(identity,null);
        if(matches.length===1){
            const record=matches[0];
            return galleryGeometry(unknown,dimensions(record.width,record.height),
                galleryPreviewUrl(record,selection,folder),original);
        }
        // Pagination is not a new selected file. Retain the single attributed
        // observation, including its pending orientation read, not a file cache.
        if(!matches.length&&sameImageSource(previous,unknown)){
            if(previous.galleryRaw)return galleryGeometry(unknown,previous.galleryRaw,previous.originalUrl,original);
            if(previous.kind==="known")return previous;
        }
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
