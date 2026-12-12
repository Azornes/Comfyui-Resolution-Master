import { readSourceDescriptor } from "../auto_detect/source_descriptor.js";
import { requestedPair } from "../canvas/resolution_math.js";
import { normalizeCalculationDimension, normalizeCalculationSettings } from "../calculations/calculation_settings.js";

// Use the same ties-to-even rounding as an unconstrained backend resize.
function roundUnsnapped(value) {
    const lower = Math.floor(value);
    return value - lower === 0.5 ? lower + lower % 2 : Math.round(value);
}

export function calculateScaleFactor(width, height, props, mode = props.rescaleMode) {
    let safeWidth, safeHeight;
    try {
        safeWidth = normalizeCalculationDimension(width);
        safeHeight = normalizeCalculationDimension(height);
    } catch (error) {
        if (error instanceof RangeError) return null;
        throw error;
    }
    const currentPixels = Math.max(1, safeWidth * safeHeight);
    const settings = normalizeCalculationSettings(props);

    if (mode === 'manual') {
        return settings.upscaleValue;
    }
    const targetPixels = mode === 'megapixels'
        ? settings.targetMegapixels * 1000000
        : (settings.targetResolution * (16 / 9)) * settings.targetResolution;
    return Math.sqrt(targetPixels / currentPixels);
}

// Output intent estimates integer pixel dimensions, not an actual resize.
// Exact ratio, snap and model constraints belong to the backend actions.
export function calculateOutputDimensions(width, height, scale) {
    let safeWidth, safeHeight;
    try {
        safeWidth = normalizeCalculationDimension(width);
        safeHeight = normalizeCalculationDimension(height);
    } catch (error) {
        if (error instanceof RangeError) return null;
        throw error;
    }
    if (!Number.isFinite(scale) || scale <= 0 ||
        !Number.isSafeInteger(Math.ceil(safeWidth * scale)) ||
        !Number.isSafeInteger(Math.ceil(safeHeight * scale))) return null;
    return {
        width: Math.max(1, roundUnsnapped(safeWidth * scale)),
        height: Math.max(1, roundUnsnapped(safeHeight * scale))
    };
}

// Editable values retain the stored decimal intent; only derived factors are rounded.
export function formatScalingValue(value, unit) {
    if (!Number.isFinite(value) || value < 0) return "—";
    return (Number(value.toFixed(2))===value ? value.toFixed(2) : String(value))+unit;
}

export function formatScaleFactor(factor, exact = false) {
    if (!Number.isFinite(factor) || factor < 0) return "—";
    if (exact) return formatScalingValue(factor,"×");
    return (factor > 0 && factor < 0.1 ? factor.toPrecision(3) : factor.toFixed(2)) + "×";
}

// Manual application starts at the displayed base. Image automation starts
// at the source and is calculated separately by the detection endpoint.
export function baseScalePreview(controller){
    const p=controller.node.properties,base=controller.currentResolution();
    const intent=controller.getResolutionIntent(),lock=intent?.lock;
    if(lock==="all")return {reason:"Unfreeze size to change the base"};
    const factor=calculateScaleFactor(...base,p);
    if(!factor)return {reason:"Choose a positive factor to change the base"};
    const step={kind:"resize",width:base[0]*factor,height:base[1]*factor};
    const {pair,error}=controller.resolveRequest({kind:"automation",automatic:false,base,steps:[step]});
    if(!pair)return {reason:error};
    const unchanged=pair.every((n,i)=>n===base[i]);
    const nominal=requestedPair(intent,base);
    if(unchanged&&(factor===1||lock==="mp"||[step.width,step.height].every((n,i)=>
        lock===["width","height"][i]||n===nominal[i]||n>32768&&base[i]===32768)))
        return {reason:lock==="mp"?"Unlock MP to change the pixel count":"Base size would stay the same"};
    const next=calculateScaleFactor(...pair,p);
    const downstream=calculateOutputDimensions(...pair,next);
    const change=lock==="width"?"Only height changes":lock==="height"?"Only width changes":"";
    const note=unchanged?"Same pixels now · request changes on future grids":change;
    const consequence=p.rescaleMode==="manual"?"factor stays ":"factor becomes ";
    const summary="Base becomes "+pair.join(" × ")+" · "+consequence+factorSummary(next);
    const detail=downstream&&(downstream.width!==pair[0]||downstream.height!==pair[1])
        ?"If scaled again downstream: "+downstream.width+" × "+downstream.height:"";
    return {pair,step,next,summary:[note,summary,detail].filter(Boolean).join(" · "),
        key:JSON.stringify([base,intent,controller.getResolutionGrid(),p.rescaleMode,step,p.autoDetect,
            readSourceDescriptor(controller.node).key,controller.detectedDimensions])};
}

export function factorSummary(value){
    const label=formatScaleFactor(value);
    return (Number(label.slice(0,-1))===value?"":"≈")+label;
}
