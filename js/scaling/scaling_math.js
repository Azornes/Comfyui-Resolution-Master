import { gcd } from "../canvas/aspect_ratio_math.js";
import { finiteNumber } from "../calculations/calculation_settings.js";

// Python execution uses ties-to-even when scaling without snap; snap retains half-up.
function roundUnsnapped(value) {
    const lower = Math.floor(value);
    return value - lower === 0.5 ? lower + lower % 2 : Math.round(value);
}

export function calculateScaleFactor(width, height, props, mode = props.rescaleMode) {
    const safeWidth = Math.max(1, finiteNumber(width, 1) || 1);
    const safeHeight = Math.max(1, finiteNumber(height, 1) || 1);
    const currentPixels = Math.max(1, safeWidth * safeHeight);

    if (mode === 'manual') {
        return Math.max(0, finiteNumber(props.upscaleValue, 0) || 0);
    }
    if (mode === 'megapixels') {
        return Math.sqrt(Math.max(0, finiteNumber(props.targetMegapixels, 0) || 0) * 1000000 / currentPixels);
    }

    const targetResolution = Math.max(1, finiteNumber(props.targetResolution, 1080) || 1080);
    const targetPixels = (targetResolution * (16 / 9)) * targetResolution;
    return Math.sqrt(targetPixels / currentPixels);
}

export function calculateScaledDimensions(width, height, scale, preserveRatio, preserveSnap = false, snapValue = 64) {
    const safeWidth = Math.max(1, Math.round(finiteNumber(width, 1) || 1));
    const safeHeight = Math.max(1, Math.round(finiteNumber(height, 1) || 1));
    const snap = Math.max(1, Math.round(finiteNumber(snapValue, 64) || 64));
    scale = Math.max(0, finiteNumber(scale, 0));

    if (!preserveRatio) {
        if (preserveSnap) {
            return {
                width: Math.max(snap, Math.round(safeWidth * scale / snap) * snap),
                height: Math.max(snap, Math.round(safeHeight * scale / snap) * snap)
            };
        }
        return {
            width: Math.max(1, roundUnsnapped(safeWidth * scale)),
            height: Math.max(1, roundUnsnapped(safeHeight * scale))
        };
    }

    const divisor = gcd(safeWidth, safeHeight);
    const ratioX = safeWidth / divisor;
    const ratioY = safeHeight / divisor;
    const targetPixels = safeWidth * safeHeight * scale * scale;
    const ratioPixels = ratioX * ratioY;
    const multiplierStep = preserveSnap ? snap : 1;
    const multiplier = Math.sqrt(targetPixels / ratioPixels) / multiplierStep;
    const ratioScale = Math.max(multiplierStep, (preserveSnap ? Math.round(multiplier) : roundUnsnapped(multiplier)) * multiplierStep);

    return {
        width: ratioX * ratioScale,
        height: ratioY * ratioScale
    };
}
