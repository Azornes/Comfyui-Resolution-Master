// Native widget limits (aztoolkit.py define_schema). The calculated preview
// itself may exceed the host dimensions before the final commit.
export const SCALING_LIMITS = Object.freeze({snapValue:32768, upscaleValue:100, targetResolution:32768, targetMegapixels:1000});

export function finiteNumber(value, fallback) {
    if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return fallback;
    // Decimal numeric strings are retained for saved workflows, not JS-specific coercions.
    if (typeof value === "string" && !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())) return fallback;
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
}

export function normalizeCalculationDimension(value) {
    const dimension = Math.round(finiteNumber(value, 1));
    if (!Number.isSafeInteger(dimension)) throw new RangeError("Calculation dimensions exceed the supported integer range");
    return Math.max(1, dimension);
}

export function normalizeScalingSetting(key, value) {
    const fallback = {snapValue:64, upscaleValue:1, targetResolution:1080, targetMegapixels:2}[key];
    const number = finiteNumber(value, fallback);
    const integer = key === "snapValue" || key === "targetResolution";
    return Math.min(SCALING_LIMITS[key], integer ? Math.max(1, Math.round(number || fallback)) : Math.max(0, number));
}

/**
 * Normalizes backend fallback and calculation settings from node properties or overrides.
 *
 * @param {Object} props - Node properties (camelCase)
 * @param {Object} [overrides={}] - Optional overrides supporting snake_case or camelCase keys
 * @param {Function} [presetsJsonProvider=null] - Optional function receiving selectedCategory and returning presets JSON string
 * @returns {Object} Normalized settings in camelCase
 */
export function normalizeCalculationSettings(props = {}, overrides = {}, presetsJsonProvider = null) {
    const get = (snakeName, camelName, fallback) =>
        overrides[snakeName] ?? overrides[camelName] ?? props[camelName] ?? fallback;

    const selectedCategory = get('selected_category', 'selectedCategory', "");
    const presetsJson = overrides.presets_json ?? overrides.presetsJSON ??
        (typeof presetsJsonProvider === "function" ? presetsJsonProvider(selectedCategory) : (props.autoDetectPresetsJSON || "{}"));

    return {
        autoFitOnChange: !!get('auto_fit_on_change', 'autoFitOnChange', false),
        autoResizeOnChange: !!get('auto_resize_on_change', 'autoResizeOnChange', false),
        autoSnapOnChange: !!get('auto_snap_on_change', 'autoSnapOnChange', false),
        smartFit: !!get('smart_fit', 'smartFit', false),
        useCustomCalc: !!get('use_custom_calc', 'useCustomCalc', false),
        preserveScalingRatio: !!get('preserve_scaling_ratio', 'preserveScalingRatio', false),
        preserveScalingSnap: !!get('preserve_scaling_snap', 'preserveScalingSnap', false),
        selectedCategory,
        snapValue: normalizeScalingSetting('snapValue', get('snap_value', 'snapValue', 64)),
        upscaleValue: normalizeScalingSetting('upscaleValue', get('upscale_value', 'upscaleValue', 1.0)),
        targetResolution: normalizeScalingSetting('targetResolution', get('target_resolution', 'targetResolution', 1080)),
        targetMegapixels: normalizeScalingSetting('targetMegapixels', get('target_megapixels', 'targetMegapixels', 2.0)),
        rescaleMode: get('rescale_mode', 'rescaleMode', props.rescaleMode || "resolution"),
        presetsJson
    };
}
