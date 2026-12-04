import { findInputIndex, isInputConnected } from "../node/graph_inputs.js";

// Never infer execution readiness from a connected socket or stale dimensions.
export function referenceStatus(controller,width,height){
    const node=controller.node,p=node.properties;
    const hasImage=isInputConnected(node,findInputIndex(node,"input_image"));
    const modelConnected=isInputConnected(node,findInputIndex(node,"model"));
    const detected=controller.detectedDimensions;
    const source=controller.getAutoDetectLiveStatus?.()?.text||"";
    const available=!!(p.autoDetect&&hasImage&&detected&&Number(detected.width)>0&&Number(detected.height)>0&&!/no selection|no input/.test(source));
    const label=!p.autoDetect?"Manual":!hasImage?"No image input":!available?/no selection/.test(source)?"No selection":"Waiting for image":/supported/.test(source)?"Live":/backend cache/.test(source)?"Cached":/size only/.test(source)?"Size":"Detected";
    const valid=Number.isFinite(width)&&Number.isFinite(height)&&width>0&&height>0&&Number.isFinite(Number(p.rescaleValue));
    const footer=!valid?"Invalid size":modelConnected?"Model unchecked":p.autoDetect&&!available?"Waiting":"Configured";
    return {available,label,modelConnected,footer,valid,green:valid&&!modelConnected&&(!p.autoDetect||available),live:available&&label==="Live"};
}
