import { findInputIndex, isInputConnected, inputLink, inputSource } from "../node/graph_inputs.js";

function widget(node,name) {
    return node?.widgets?.find(w=>w.name===name)?.value;
}
function dimensions(width,height) {
    return [width,height].every(v=>Number.isSafeInteger(Number(v))&&Number(v)>0)
        ? {width:Number(width),height:Number(height)} : null;
}
function isType(node,name) {
    return node?.type===name||node?.comfyClass===name||node?.constructor?.nodeData?.name===name;
}

// A thumbnail or previous file is not proof of the current tensor's size.
function fileDimensions(node,selection,root) {
    const annotation=/\s*\[(input|output|temp)\]\s*$/i.exec(selection);
    const path=annotation?selection.slice(0,annotation.index):selection;
    const type=annotation?annotation[1].toLowerCase():root;
    const slash=path.lastIndexOf("/");
    const image=node.imgs?.[0];
    if(!image?.complete||image.dataset?.fullSrc||image.dataset?.fileUrl)return null;
    try {
        const url=new URL(image.currentSrc||image.src,"http://localhost"),q=url.searchParams;
        if(!url.pathname.endsWith("/view")||q.has("res")||
            q.get("filename")!==path.slice(slash+1)||
            (q.get("subfolder")||"")!==path.slice(0,Math.max(0,slash))||
            (q.get("type")||"input")!==type)return null;
        return dimensions(image.naturalWidth,image.naturalHeight);
    }catch{return null;}
}

export function sameSnapshot(a,b) {
    return !!a&&!!b&&a.source===b.source&&a.key===b.key&&a.kind===b.kind&&a.width===b.width&&a.height===b.height;
}

export function readImageSnapshot(node,graph,previous) {
    const index=findInputIndex(node,"input_image");
    if(!isInputConnected(node,index))return {source:null,key:"disconnected",kind:"disconnected"};
    const link=inputLink(node,index,graph),source=inputSource(node,index,graph);
    const connection=[index,link?.id??node.inputs?.[index]?.link??null,link?.origin_id??null,link?.origin_slot??null];
    const make=(identity,size,kind=size?"known":"unknown")=>({source,key:JSON.stringify([...connection,identity]),kind,...(size??{})});
    if(!source)return make(null,null);
    if(isType(source,"LocalImageGallery")||source._gallery?.elements?.selectedName){
        const gallery=source._gallery;
        if(["selected_image","source_folder"].some(name=>isInputConnected(source,findInputIndex(source,name))))
            return make(["gallery","linked"],null);
        const selection=widget(source,"selected_image")??gallery?.selectedImage??source.properties?.selected_image??"";
        // source_folder is the actual serialized backend file root.
        const folder=widget(source,"source_folder")??(gallery?.selectedImageSource||source.properties?.actual_source||source.properties?.source_folder||"");
        const identity=["gallery",folder,selection];
        if(["","none","null","undefined"].includes(String(selection).trim().toLowerCase()))return make(identity,null,"empty");
        const records=gallery?.availableImages;
        if(!folder||!Array.isArray(records))return make(identity,null);
        const matches=records.filter(record=>(record.original_name??record.name)===selection&&record.source===folder);
        if(matches.length===1)return make(identity,dimensions(matches[0].width,matches[0].height));
        const unknown=make(identity,null);
        // Pagination does not change a verified selection.
        if(!matches.length&&previous?.source===source&&previous.key===unknown.key&&previous.kind==="known")return previous;
        return unknown;
    }
    if(isType(source,"LayerForgeNode")||source.canvasWidget?.canvas?.outputAreaBounds){
        const canvas=source.canvasWidget?.canvas,area=canvas?.outputAreaBounds;
        return make(["layerforge",area?.x??0,area?.y??0],dimensions(area?.width??canvas?.width,area?.height??canvas?.height));
    }
    if(isType(source,"LoadImage")||isType(source,"LoadImageOutput")){
        const selection=widget(source,"image");
        if(typeof selection!=="string"||!selection||isInputConnected(source,findInputIndex(source,"image")))return make(["file",null],null);
        return make(["file",selection],fileDimensions(source,selection,isType(source,"LoadImageOutput")?"output":"input"));
    }
    // Arbitrary preview images do not certify the connected output tensor.
    return make(["runtime"],null);
}
