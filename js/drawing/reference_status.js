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
    const available=!!(p.autoDetect&&hasImage&&detected&&Number(detected.width)>0&&Number(detected.height)>0&&source==="live");
    const label=!p.autoDetect?"Manual":!hasImage?"No image input":source==="empty"?"No selection":!available?"Waiting for image":"Live";
    const autoLatent=controller.latentTypeWidget?.value==="latent_auto";
    const downscale=controller.latentTypeWidget?.value==="latent_128x16"?16:8;
    const awaitingBound=autoLatent&&p.autoDetect&&p.autoDetectSource==="frontend-automated";
    // With a connected MODEL, even the minimum is unresolved until execution.
    const minimum=awaitingBound||(autoLatent&&modelConnected)?1:downscale;
    const valid=Number.isInteger(width)&&Number.isInteger(height)&&width>=minimum&&height>=minimum&&width<=32768&&height<=32768&&Number.isFinite(Number(p.rescaleValue));
    const latentFloored=valid&&!awaitingBound&&!(autoLatent&&modelConnected)&&(width%downscale!==0||height%downscale!==0);
    const footer=!valid?"Invalid size":awaitingBound?"Auto at execution":modelConnected?(autoLatent?"Auto at execution":"Model unchecked"):p.autoDetect&&!available?"Waiting":latentFloored?"Latent floor":"Configured";
    return {available,label,modelConnected,autoLatent,awaitingBound,footer,valid,latentFloored,green:valid&&!awaitingBound&&!latentFloored&&!modelConnected&&(!p.autoDetect||available),live:available&&label==="Live"};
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
    if(host.awaitingBound)warnings.push({short:"Auto at execution",detail:"A committed automatic candidate is bounded by the effective latent divisor at execution if its source acknowledgment still matches."});
    if(host.latentFloored)warnings.push({short:"Latent floor",detail:"Latent dimensions are rounded down by the selected latent divisor."});
    if(host.modelConnected)warnings.push(host.autoLatent
        ?{short:"Auto at execution",detail:"The connected MODEL determines the actual latent format at execution. Editor alignment describes requested pixels only."}
        :{short:"Model unchecked",detail:"Connected model compatibility is checked by the backend, not this preview."});
    else if(host.autoLatent)warnings.push({short:"Auto without MODEL",detail:"Auto uses standard 4x8 without a connected MODEL; downstream compatibility is unverified."});
    if(p.autoDetect&&!host.available)warnings.push({short:"Waiting for image",detail:host.label});
    const auto=workspaceStatus(p).auto;
    const short=warnings[0]?.short??host.footer;
    return {host,auto,short,warning:warnings.length>0,details:[auto,"Status: "+host.footer,...warnings.map(w=>w.detail)].join("\n")};
}
