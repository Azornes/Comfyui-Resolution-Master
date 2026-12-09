import { formatErrors, ratioLabel } from "../canvas/format_model.js";
import { currentLatentReceipt } from "../node/latent_feedback.js";
import { workspaceStatus } from "./section_layout.js";
import { latentLabel } from "./reference_layout.js";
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
    const downscale=controller.getResolutionGrid?.()??(controller.latentTypeWidget?.value==="latent_128x16"?16:8);
    const valid=Number.isInteger(width)&&Number.isInteger(height)&&width>0&&height>0&&width<=32768&&height<=32768&&Number.isFinite(Number(p.rescaleValue));
    const result=controller.latentExecutionFeedback,current=currentLatentReceipt(controller);
    const awaitingBound=autoLatent&&modelConnected&&current?.phase!=="evaluated";
    const needsNormalization=valid&&!awaitingBound&&(width%downscale!==0||height%downscale!==0);
    const latent={
        label:latentLabel(controller.latentTypeWidget?.value)+(autoLatent
            ?modelConnected?" · pending":" · no MODEL":modelConnected?" · unchecked":""),
        details:[],phase:autoLatent?(modelConnected?"pending":"disconnected"):"manual"
    };
    if(autoLatent){
        if(current?.phase==="evaluated"&&(!current.data.connected||modelConnected)){
            const data=current.data;
            latent.phase=data.connected?"success":"disconnected";
            latent.label=data.connected?"LAT Auto · "+data.channels+"×"+data.spatial:"LAT Auto · no MODEL";
            latent.details.push(data.connected
                ?"Evaluated native model: "+data.model_family+" · effective latent: "+data.format_family
                :(modelConnected?"The connected input yielded no MODEL. ":"No MODEL connected. ")+"Native execution created the standard fallback; downstream compatibility is unverified.",
                "Actual latent: "+data.channels+" channels · spatial divisor "+data.spatial+" · "+data.dimensions+"D · temporal divisor "+data.temporal,
                "Requested "+data.requested.join("×")+" · represented "+data.represented.join("×")+" · batch "+data.batch);
            if(current.incompleteRun)latent.details.push("Latent allocation succeeded; the workflow did not complete successfully.");
        }else if(current?.phase==="failed"){
            latent.label=modelConnected?"LAT Auto · run failed":"LAT Auto · no MODEL";
            latent.phase="failed";
            latent.details.push("The matching workflow execution failed. No current successful latent result is confirmed.");
        }else if(modelConnected&&(result?.phase==="stale"||result&&!current)){
            latent.label="LAT Auto · stale";latent.phase="stale";
            latent.details.push("The previous execution is not verified for the current editor state. Run again to evaluate the model.");
        }else latent.details.push(modelConnected
            ?"Waiting for actual native MODEL evaluation. Preview uses provisional 8px grid; actual execution resolves the original sizing request."
            :"No MODEL connected. Auto uses standard 4×8; downstream compatibility is unverified.");
    }else if(modelConnected)latent.details.push("Connected model compatibility is checked by the backend, not this preview.");
    if(awaitingBound)latent.details.push("Provisional grid: 8 px. Native execution resolves the effective divisor.");
    if(needsNormalization)latent.details.push("Preview is not on the native grid; execution resolves the original sizing request.");
    const footer=!valid?"Invalid size":p.autoDetect&&!available?"Waiting for image":"Size configured";
    return {available,label,modelConnected,autoLatent,awaitingBound,footer,valid,needsNormalization,latent,green:valid&&!awaitingBound&&!needsNormalization&&!modelConnected&&(!p.autoDetect||available),live:available&&label==="Live"};
}

export function workspaceFeedback(controller,width,height,state){
    const p=controller.node.properties,host=referenceStatus(controller,width,height);
    const step=controller.getResolutionGrid?.()??(controller.latentTypeWidget?.value==="latent_128x16"?16:8);
    const err=formatErrors(width||1,height||1,state.ratio,state.targetMP);
    const actual="Actual "+ratioLabel(width/Math.max(1,height))+" · "+state.actualMP.toFixed(3)+" MP";
    const selection=controller.getSelectedPreset?.();
    const warnings=[];
    if(selection?.adjusted)warnings.push({short:"Rounded preset",detail:selection.name+" · nominal "+selection.width+"×"+selection.height+" · actual "+width+"×"+height});
    if(controller.formatNotice)warnings.push({short:"Target rejected",detail:controller.formatNotice});
    if(width%step!==0||height%step!==0)warnings.push({short:"Preview needs native normalization",detail:actual+" · execution uses the original request on "+step+"px grid"});
    else if(err.shape>.005||err.area>.005)warnings.push({short:"Rounded output",detail:actual+" · rounded"});
    if(!host.valid)warnings.push({short:"Invalid size",detail:"Output dimensions or scaling factor are invalid."});
    if(p.autoDetect&&!host.available)warnings.push({short:"Waiting for image",detail:host.label});
    const auto=workspaceStatus(p).auto;
    const short=warnings[0]?.short??(state.lockMode==="all"?"Resolution locked":host.footer);
    return {host,auto,short,warning:warnings.length>0,details:[auto,"Status: "+host.footer,"Grid: "+step+" px"+(host.awaitingBound?" (provisional)":""),"Lock: "+state.lockMode,...host.latent.details,...warnings.map(w=>w.detail)].join("\n")};
}
