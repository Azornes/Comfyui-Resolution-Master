import { gcd } from "../canvas/aspect_ratio_math.js";
import { finiteNumber, normalizeCalculationDimension, normalizeCalculationSettings, normalizeScalingSetting } from "../calculations/calculation_settings.js";

// Python execution uses ties-to-even when scaling without snap; snap retains half-up.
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
    if (mode === 'megapixels') {
        return Math.sqrt(settings.targetMegapixels * 1000000 / currentPixels);
    }

    const targetResolution = settings.targetResolution;
    const targetPixels = (targetResolution * (16 / 9)) * targetResolution;
    return Math.sqrt(targetPixels / currentPixels);
}

export function calculateScaledDimensions(width, height, scale, preserveRatio, preserveSnap = false, snapValue = 64) {
    let safeWidth, safeHeight;
    try {
        safeWidth = normalizeCalculationDimension(width);
        safeHeight = normalizeCalculationDimension(height);
    } catch (error) {
        if (error instanceof RangeError) return null;
        throw error;
    }
    const snap = normalizeScalingSetting("snapValue", snapValue);
    scale = Math.max(0, finiteNumber(scale, 1));
    if (!Number.isSafeInteger(safeWidth) || !Number.isSafeInteger(safeHeight) ||
        !Number.isSafeInteger(Math.ceil(safeWidth * scale)) || !Number.isSafeInteger(Math.ceil(safeHeight * scale))) return null;

    if (!preserveRatio) {
        const roundDimension = value => preserveSnap ? Math.max(snap, Math.round(value / snap) * snap) : Math.max(1, roundUnsnapped(value));
        const w = roundDimension(safeWidth * scale), h = roundDimension(safeHeight * scale);
        return Number.isSafeInteger(w) && Number.isSafeInteger(h) ? {width:w,height:h} : null;
    }

    const divisor = gcd(safeWidth, safeHeight);
    const ratioX = safeWidth / divisor;
    const ratioY = safeHeight / divisor;
    const targetPixels = safeWidth * safeHeight * scale * scale;
    const ratioPixels = ratioX * ratioY;
    const multiplierStep = preserveSnap ? snap : 1;
    const multiplier = Math.sqrt(targetPixels / ratioPixels) / multiplierStep;
    const ratioScale = Math.max(multiplierStep, (preserveSnap ? Math.round(multiplier) : roundUnsnapped(multiplier)) * multiplierStep);

    const widthResult = ratioX * ratioScale, heightResult = ratioY * ratioScale;
    return Number.isSafeInteger(widthResult) && Number.isSafeInteger(heightResult) ? {width:widthResult,height:heightResult} : null;
}
