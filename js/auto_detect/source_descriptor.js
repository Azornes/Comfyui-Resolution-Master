import { findInputIndex, isInputConnected, inputLink, inputSource } from "../node/graph_inputs.js";

const widget = (node,name) => node?.widgets?.find(w=>w.name===name);
const linked = (node,name) => isInputConnected(node,findInputIndex(node,name));
const isType = (node,name) => node?.type===name||node?.comfyClass===name||node?.constructor?.nodeData?.name===name;
const positive = value => Number.isSafeInteger(value)&&value>0;

function geometry(width,height) {
    return positive(width)&&positive(height)?{width,height}:null;
}

// The Gallery's hidden serializers read these properties, not the browsing
// folder, selected thumbnail or displayed widget values.
function galleryValue(node,name) {
    const field=widget(node,name);
    return typeof field?.serializeValue==="function"?node.properties?.[name]||"":field?.value;
}

export function sameSource(a,b) {
    return !!a&&!!b&&a.graph===b.graph&&a.source===b.source&&a.key===b.key;
}

export function readSourceDescriptor(node) {
    const graph=node?.graph,index=findInputIndex(node,"input_image");
    if(!isInputConnected(node,index))return {graph,source:null,key:"disconnected",kind:"disconnected"};
    const link=inputLink(node,index,graph),source=inputSource(node,index,graph);
    const connection=[index,link?.id??node.inputs?.[index]?.link??null,link?.origin_id??null,link?.origin_slot??null];
    const make=(kind,value=null)=>({graph,source,kind,value,key:JSON.stringify([...connection,kind,value])});
    if(!source||(link?.origin_slot!=null&&link.origin_slot!==0))return make("unknown");
    if(isType(source,"LayerForgeNode")){
        const area=source.canvasWidget?.canvas?.outputAreaBounds;
        // Canvas export truncates fractional bounds; position is irrelevant.
        const size=area&&[area.width,area.height].every(v=>Number.isFinite(v)&&v>0&&v<2**32)
            ?geometry(Math.trunc(area.width),Math.trunc(area.height)):null;
        return size?make("known",size):make("unknown");
    }
    if(isType(source,"EmptyImage")){
        if(linked(source,"width")||linked(source,"height"))return make("unknown");
        const size=geometry(widget(source,"width")?.value,widget(source,"height")?.value);
        return size?make("known",size):make("unknown");
    }
    if(isType(source,"LocalImageGallery")){
        if(linked(source,"selected_image")||linked(source,"source_folder"))return make("unknown");
        const selection=galleryValue(source,"selected_image"),root=galleryValue(source,"source_folder");
        if(typeof selection!=="string")return make("unknown");
        if(["","none","null","undefined"].includes(selection.trim().toLowerCase()))return make("empty");
        if(typeof root!=="string"||!root||root==="__ALL__")return make("unknown",[root??null,selection]);
        return make("file",{loader:"gallery",selection,root});
    }
    if(isType(source,"LoadImage")||isType(source,"LoadImageOutput")){
        if(linked(source,"image"))return make("unknown");
        const image=widget(source,"image"),selection=image?.value;
        if(image&&selection==null)return make("empty");
        if(typeof selection!=="string")return make("unknown");
        return selection.trim()?make("file",{loader:"native",selection}):make("empty");
    }
    return make("unknown");
}
