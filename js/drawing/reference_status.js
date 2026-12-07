import { formatErrors, alignmentFor, ratioLabel } from "../canvas/format_model.js";
import { workspaceStatus } from "./section_layout.js";
import { findInputIndex, isInputConnected } from "../node/graph_inputs.js";

// Never infer execution readiness from a connected socket or stale dimensions.
export function referenceStatus(controller,width,height){
    const node=controller.node,p=node.properties;
    const hasImage=isInputConnected(node,findInputIndex(node,"input_image"));
    const modelConnected=isInputConnected(node,findInputIndex(node,"model"));
    const detected=controller.detectedDimensions;
    const source=p.autoDetect?controller.getAutoDetectLiveStatus?.()?.code:undefined;
    const available=!!(p.autoDetect&&hasImage&&detected&&Number(detected.width)>0&&Number(detected.height)>0&&["live","size"].includes(source));
    const label=!p.autoDetect?"Manual":!hasImage?"No image input":source==="empty"?"No selection":!available?"Waiting for image":({live:"Live",size:"Size"})[source]||"Detected";
    const downscale=controller.latentTypeWidget?.value==="latent_128x16"?16:8;
    const valid=Number.isInteger(width)&&Number.isInteger(height)&&width>=downscale&&height>=downscale&&width<=32768&&height<=32768&&Number.isFinite(Number(p.rescaleValue));
    const latentFloored=valid&&(width%downscale!==0||height%downscale!==0);
    const footer=!valid?"Invalid size":modelConnected?"Model unchecked":p.autoDetect&&!available?"Waiting":latentFloored?"Latent floor":"Configured";
    return {available,label,modelConnected,footer,valid,latentFloored,green:valid&&!latentFloored&&!modelConnected&&(!p.autoDetect||available),live:available&&label==="Live"};
}

export function workspaceFeedback(controller,width,height,state){
    const p=controller.node.properties,host=referenceStatus(controller,width,height);
    const step=alignmentFor(p,controller.latentTypeWidget?.value);
    const err=formatErrors(width||1,height||1,state.ratio,state.targetMP);
    const actual="Actual "+ratioLabel(width/Math.max(1,height))+" · "+state.actualMP.toFixed(3)+" MP";
    const warnings=[];
    if(controller.formatNotice)warnings.push({short:"Target rejected",detail:controller.formatNotice});
    if(!step||width%step!==0||height%step!==0)warnings.push({short:"Alignment mismatch",detail:actual+" · not aligned"});
    else if(err.shape>.005||err.area>.005)warnings.push({short:"Rounded output",detail:actual+" · rounded"});
    if(!host.valid)warnings.push({short:"Invalid size",detail:"Output dimensions or scaling factor are invalid."});
    if(host.latentFloored)warnings.push({short:"Latent floor",detail:"Latent dimensions are rounded down by the selected latent divisor."});
    if(host.modelConnected)warnings.push({short:"Model unchecked",detail:"Connected model compatibility is checked by the backend, not this preview."});
    if(p.autoDetect&&!host.available)warnings.push({short:"Waiting for image",detail:host.label});
    const auto=workspaceStatus(p).auto;
    const run=controller.lastRunDimensions;
    const lastRun=run ? ["Last detected execution: "+run.input_width+" × "+run.input_height+" → "+run.output_width+" × "+run.output_height] : [];
    const short=warnings[0]?.short??host.footer;
    return {host,auto,short,warning:warnings.length>0,details:[auto,"Status: "+host.footer,...warnings.map(w=>w.detail),...lastRun].join("\n")};
}
