import { readSourceDescriptor } from "../auto_detect/source_descriptor.js";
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
    const action={kind:"automation",automatic:false,base,steps:[step]};
    const {pair,error}=controller.resolveRequest(action);
    if(!pair)return {reason:error};
    const unchanged=pair.every((n,i)=>n===base[i]);
    let note="";
    if(unchanged){
        // A same-size edit is useful only if it changes a supported projection.
        const divisor=controller.getResolutionGrid()===8?16:8;
        const before=controller.resolveRequest(intent.action,{divisor}).pair;
        const after=controller.resolveRequest(action,{divisor}).pair;
        if(!after||!before||after.every((n,i)=>n===before[i]))
            return {reason:lock==="mp"?"Unlock MP to change the pixel count":"Base size would stay the same"};
        note=divisor+" px grid: "+before.join(" × ")+" → "+after.join(" × ");
    }
    const next=calculateScaleFactor(...pair,p);
    const downstream=calculateOutputDimensions(...pair,next);
    const change=lock==="width"?"Only height changes":lock==="height"?"Only width changes":"";
    return {pair,step,next,downstream,note:note||change,
        key:JSON.stringify([base,intent,controller.getResolutionGrid(),p.rescaleMode,step,p.autoDetect,
            readSourceDescriptor(controller.node).key,controller.detectedDimensions])};
}

export function factorSummary(value){
    const label=formatScaleFactor(value);
    return (Number(label.slice(0,-1))===value?"":"≈")+label;
}
