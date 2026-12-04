// Never infer execution readiness from a connected socket or stale dimensions.
export function referenceStatus(controller,width,height){
    const p=controller.node.properties,inputs=controller.node.inputs||[];
    const hasImage=inputs.some(i=>i.name==="input_image"&&i.link!=null);
    const modelConnected=inputs.some(i=>i.name==="model"&&i.link!=null);
    const detected=controller.detectedDimensions;
    const source=controller.getAutoDetectLiveStatus?.()?.text||"";
    const available=!!(p.autoDetect&&hasImage&&detected&&Number(detected.width)>0&&Number(detected.height)>0&&!/no selection|no input/.test(source));
    const label=!p.autoDetect?"Manual":!hasImage?"No image input":!available?/no selection/.test(source)?"No selection":"Waiting for image":/supported/.test(source)?"Live":/backend cache/.test(source)?"Cached":/size only/.test(source)?"Size":"Detected";
    const valid=Number.isFinite(width)&&Number.isFinite(height)&&width>0&&height>0&&Number.isFinite(Number(p.rescaleValue));
    const footer=!valid?"Invalid size":modelConnected?"Model unchecked":p.autoDetect&&!available?"Waiting":"Configured";
    return {available,label,modelConnected,footer,valid,green:valid&&!modelConnected&&(!p.autoDetect||available),live:available&&label==="Live"};
}
