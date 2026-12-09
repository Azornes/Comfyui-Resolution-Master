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

export function formatScaleFactor(factor) {
    if (!Number.isFinite(factor) || factor < 0) return "—";
    return (factor > 0 && factor < 0.01 ? factor.toPrecision(2) : factor.toFixed(2)) + "×";
}
