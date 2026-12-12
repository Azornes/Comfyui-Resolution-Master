import { formatErrors, ratioLabel } from "../canvas/format_model.js";
import { currentLatentReceipt } from "../node/latent_feedback.js";
import { latentLabel } from "./reference_layout.js";
import { findInputIndex, isInputConnected } from "../node/graph_inputs.js";

// Never infer execution readiness from a connected socket or stale dimensions.
export function referenceStatus(controller,width,height){
    const node=controller.node,p=node.properties;
    const hasImage=isInputConnected(node,findInputIndex(node,"input_image"));
    const modelConnected=isInputConnected(node,findInputIndex(node,"model"));
    const detected=controller.detectedDimensions;
    const source=controller.getAutoDetectLiveStatus?.()??{};
    const available=!!(p.autoDetect&&hasImage&&detected?.width>0&&detected?.height>0&&source.code==="live");
    const label=!p.autoDetect?(source.onEnable?"Use current image on enable":"Follow image is off")
        :!hasImage?"Connect an image"
        :available?"Image "+detected.width+" × "+detected.height
        :source.executionOnly?"Run to read image size"
        :({empty:"Select an image",pending:"Reading image size…",applying:"Applying image size…",failed:"Image read failed",manual:"Toggle Follow image to refresh"})[source.code]??"Waiting for image";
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
            latent.run=data;
            latent.incomplete=current.incompleteRun;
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
    }else if(modelConnected)latent.details.push("Manual latent format. Model compatibility is checked by the backend at execution.");
    if(awaitingBound)latent.details.push("Provisional grid: 8 px. Native execution resolves the effective divisor.");
    if(needsNormalization)latent.details.push("Preview is not on the native grid; execution resolves the original sizing request.");
    return {available,label,source,awaitingBound,valid,needsNormalization,latent,downscale};
}

function skippedSteps(skipped,lock){
    if(skipped.includes("Detect")){
        const axis=({mp:"MP",ratio:"ratio",width:"width",height:"height"})[lock];
        return lock==="all"?"Size frozen · Unfreeze to use image":
            axis?axis[0].toUpperCase()+axis.slice(1)+" locked · Unlock "+axis:"Image size blocked by grid";
    }
    return [skipped.includes("Fit")&&"Fit skipped · No compatible preset",
        skipped.includes("Resize")&&"Scale skipped · Check factor, lock and grid"].filter(Boolean).join(" · ");
}

export function workspaceFeedback(controller,width,height,state){
    const p=controller.node.properties,host=referenceStatus(controller,width,height);
    const {source,latent,downscale,available}=host,lock=state.lockMode;
    const constraint=({width:"Keep width",height:"Keep height",ratio:"Keep ratio",mp:"Keep MP",all:"Size frozen"})[lock];
    const rules=[p.autoFitOnChange&&"Fit",p.autoResizeOnChange&&"Scale"].filter(Boolean);
    const steps=rules.length?(p.autoDetect?"":"Paused · ")+rules.join(" → "):"";
    const canUse=available&&lock!=="all";
    const runReason=!p.autoDetect?"Turn on Follow image":!available?host.label:
        !canUse?"Unfreeze size":!rules.length?"Select a step":"";
    const run=latent.run;
    const runSize=run&&"Run size "+run.represented.join(" × ")+" · "+run.spatial+" px grid";
    const differs=run&&(run.represented[0]!==width||run.represented[1]!==height);
    const preview="Preview · "+downscale+" px grid";
    const sourceLabel=run&&source.executionOnly?"Image size available only at execution":host.label;
    const notice=controller.formatNotice;
    const failures=[
        notice?.short,
        notice?.skipped&&skippedSteps(notice.skipped,lock),
        !host.valid&&"Invalid size or factor",
        latent.phase==="failed"&&"Workflow failed · Check execution",
        latent.incomplete&&"Latent created · workflow failed",
        run?.skipped?.length&&skippedSteps(run.skipped,lock),
        p.autoDetect&&source.code==="failed"&&host.label
    ].filter(Boolean);
    const selection=controller.getSelectedPreset?.();
    const err=formatErrors(width||1,height||1,state.ratio,state.targetMP);
    const adjustment=selection?.adjusted?"Preset adjusted to "+downscale+" px grid"
        :host.needsNormalization?"Preview needs grid adjustment"
        :err.shape>.005||err.area>.005?"Preview rounded to "+downscale+" px grid":null;
    const pending=p.autoDetect&&!available&&!(run&&source.executionOnly);
    const context=latent.phase==="stale"?"Preview · run outdated"
        :pending?host.label:host.awaitingBound?"Preview · model grid pending"
        :adjustment||constraint||runSize||(available||source.onEnable?host.label:preview);
    const short=failures[0]||(differs?runSize:context);
    const details=[...new Set([
        ...failures,notice?.detail,runSize,preview+" · "+width+" × "+height+" · "+state.actualMP+" MP",
        sourceLabel,steps,constraint,adjustment,
        selection?.adjusted&&selection.name+" · nominal "+selection.width+"×"+selection.height+" · projected "+width+"×"+height,
        err.shape>.005&&"Projected ratio "+ratioLabel(width/height),
        source.code==="failed"&&"Toggle Follow image to try again. A queued workflow can still use the incoming tensor.",
        source.executionOnly&&"Only the workflow can read the raw image. Its output can differ from this preview.",
        ...latent.details
    ].filter(Boolean))].join("\n");
    return {host,steps,short,source:sourceLabel,canUse,runReason,details,warning:!!(failures.length||host.needsNormalization)};
}
