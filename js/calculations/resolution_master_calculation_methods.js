import { STALE_CALCULATION } from "./calculation_request.js";
import { createModuleLogger } from "../log_system/log_funcs.js";
import {
    calculateScaleFactor as calculateScaleFactorForDimensions,
    calculateScaledDimensions
} from "../scaling/scaling_math.js";
import { createCalculationConfig } from "./model_profiles.js";
import { normalizeCalculationSettings } from "./calculation_settings.js";

const log = createModuleLogger('resolution_master_calculation_methods');
const RESCALE_VALUE_MIN = 0;
const RESCALE_VALUE_MAX = 100;

function normalizeRescaleValue(value) {
    const numericValue = Number(value);
    if (!Number.isFinite(numericValue)) return null;
    return Math.max(RESCALE_VALUE_MIN, Math.min(RESCALE_VALUE_MAX, numericValue));
}

export const calculationMethods = {
    getAllPresets() {
        return this.customPresetsManager.getMergedPresets(this.presetCategories);
    },

    getCategoryPresetsJSON(category = this.node.properties.selectedCategory) {
        const categoryPresets = category ? (this.getAllPresets()[category] || {}) : {};
        const activePresets = Object.fromEntries(
            Object.entries(categoryPresets).filter(([, preset]) => !preset?.isHidden)
        );
        try {
            return JSON.stringify(createCalculationConfig(category, activePresets));
        } catch (error) {
            log.warn('Failed to serialize calculation presets:', error);
            return "{}";
        }
    },

    buildCalculationPayload(action, overrides = {}) {
        const props = this.node.properties;
        const get = (snakeName, camelName, fallback) =>
            overrides[snakeName] ?? overrides[camelName] ?? fallback;
        const settings = normalizeCalculationSettings(
            props,
            overrides,
            (cat) => this.getCategoryPresetsJSON(cat)
        );

        return {
            action,
            width: Math.max(1, Math.round(Number(get('width', 'width', this.widthWidget?.value ?? props.valueX ?? 512)) || 1)),
            height: Math.max(1, Math.round(Number(get('height', 'height', this.heightWidget?.value ?? props.valueY ?? 512)) || 1)),
            auto_fit_on_change: settings.autoFitOnChange,
            auto_resize_on_change: settings.autoResizeOnChange,
            auto_snap_on_change: settings.autoSnapOnChange,
            smart_fit: settings.smartFit,
            use_custom_calc: settings.useCustomCalc,
            preserve_scaling_ratio: settings.preserveScalingRatio,
            preserve_scaling_snap: settings.preserveScalingSnap,
            selected_category: settings.selectedCategory,
            snap_value: settings.snapValue,
            upscale_value: settings.upscaleValue,
            target_resolution: settings.targetResolution,
            target_megapixels: settings.targetMegapixels,
            rescale_mode: settings.rescaleMode,
            presets_json: settings.presetsJson,
            scale_value: Number(get("scale_value","scaleValue",1))
        };
    },

    cancelBackendCalculation() {
        this._calculationRequest?.abort();
        this._calculationRequest = null;
    },

    async requestBackendCalculation(action, overrides = {}, options = {}) {
        this.cancelBackendCalculation();
        const request = new AbortController();
        this._calculationRequest = request;
        try {
            // Compare against the live, non-overridden settings; explicit actions
            // may request a different mode or use detected rather than UI dimensions.
            const baseline = JSON.stringify(this.buildCalculationPayload(action));
            const isCurrent = () => this._calculationRequest === request &&
                !request.signal.aborted &&
                baseline === JSON.stringify(this.buildCalculationPayload(action));
            const payload = this.buildCalculationPayload(action, overrides);
            const response = await fetch('/resolutionmaster/calculate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
                cache: 'no-store',
                signal: request.signal
            });
            const data = await response.json().catch(() => null);
            if (!isCurrent()) return STALE_CALCULATION;
            if (!response.ok || !data?.ok) {
                throw new Error(data?.error || `Calculation request failed with HTTP ${response.status}`);
            }
            return data;
        } catch (error) {
            if (request.signal.aborted || this._calculationRequest !== request) return STALE_CALCULATION;
            if (!options.silent) log.error(`Backend calculation failed for ${action}:`, error);
            return null;
        } finally {
            if (this._calculationRequest === request) this._calculationRequest = null;
        }
    },

    applyRescaleResult(result) {
        const value = normalizeRescaleValue(result?.rescale_factor);
        if (value === null) return;

        const props = this.node.properties;
        props.rescaleValue = value;
        if (this.rescaleValueWidget) {
            this.rescaleValueWidget.value = value;
        }
        if (this.rescaleModeWidget) {
            this.rescaleModeWidget.value = props.rescaleMode;
        }
    },

    getScaleFactor(mode) {
        return this.calculateScaleFactor(mode);
    },

    calculateScaleFactor(mode = this.node.properties.rescaleMode) {
        const props = this.node.properties;
        const width = Math.max(1, Number(this.widthWidget?.value ?? props.valueX) || 1);
        const height = Math.max(1, Number(this.heightWidget?.value ?? props.valueY) || 1);
        return calculateScaleFactorForDimensions(width, height, props, mode);
    },

    calculateScalingPreview(mode) {
        return this.calculateLocalScaledDimensions(this.calculateScaleFactor(mode));
    },

    calculateLocalScaledDimensions(scale) {
        const props = this.node.properties;
        const width = Math.max(1, Math.round(Number(this.widthWidget?.value ?? props.valueX) || 1));
        const height = Math.max(1, Math.round(Number(this.heightWidget?.value ?? props.valueY) || 1));
        return calculateScaledDimensions(width, height, scale, props.preserveScalingRatio, props.preserveScalingSnap, props.snapValue);
    },

    applyBackendCalculationResult(result, options = {}) {
        if (!result || result === STALE_CALCULATION) return false;

        const width = Number(result.width);
        const height = Number(result.height);
        if (options.updatePreset !== false && result.selected_preset) {
            this.node.properties.selectedPreset = result.selected_preset;
        }
        if (options.applyDimensions !== false && Number.isFinite(width) && Number.isFinite(height)) {
            this.setDimensions(Math.round(width), Math.round(height), { updateBackend: false });
        }
        if (options.applyRescale !== false) {
            this.applyRescaleResult(result);
        }
        this.syncBackendFallbackWidgets();
        this.requestCanvasUpdate();
        return true;
    },

    async handleSnap() {
        if (!this.validateWidgets()) return;
        log.info('Auto-snap requested', {
            nodeId: this.node?.id ?? null,
            width: this.widthWidget.value,
            height: this.heightWidget.value
        });
        const result = await this.requestBackendCalculation('auto_snap');
        this.applyBackendCalculationResult(result, { updatePreset: false });
    },

    async handleScaleMode(mode) {
        if (mode === 'manual') {
            log.info('Manual scale requested', {
                nodeId: this.node?.id ?? null,
                rescaleMode: 'manual'
            });
        }
        const result = await this.requestBackendCalculation('auto_resize', { rescale_mode: mode });
        if (this.applyBackendCalculationResult(result, { updatePreset: false, applyRescale: false })) {
            this.updateRescaleValue();
        }
    },

    async handleScale() {
        return this.handleScaleMode('manual');
    },

    async handleResolutionScale() {
        return this.handleScaleMode('resolution');
    },

    async handleMegapixelsScale() {
        return this.handleScaleMode('megapixels');
    },

    async handleAutoFit() {
        const props = this.node.properties;
        const category = props.selectedCategory;
        if (!category) return;

        if (!this.widthWidget || !this.heightWidget) {
            log.debug("Auto-fit: Width or height widget not found");
            return;
        }
        log.info('Auto-fit requested', {
            nodeId: this.node?.id ?? null,
            category,
            width: this.widthWidget.value,
            height: this.heightWidget.value
        });
        const result = await this.requestBackendCalculation('auto_fit', {
            width: this.widthWidget.value,
            height: this.heightWidget.value,
            selected_category: category,
            smart_fit: props.smartFit
        });
        this.applyBackendCalculationResult(result);
    },

    async handleAutoCalc() {
        const props = this.node.properties;

        if (!props.selectedCategory) {
            log.debug("Auto-calc: Category not selected");
            return;
        }

        if (!this.widthWidget || !this.heightWidget) {
            log.debug("Auto-calc: Width or height widget not found");
            return;
        }
        log.info('Custom calculation requested', {
            nodeId: this.node?.id ?? null,
            category: props.selectedCategory,
            width: this.widthWidget.value,
            height: this.heightWidget.value
        });
        const result = await this.requestBackendCalculation('custom_calc', {
            width: this.widthWidget.value,
            height: this.heightWidget.value,
            selected_category: props.selectedCategory
        });
        this.applyBackendCalculationResult(result, { updatePreset: false });
    },

    async handleAutoResize() {
        const props = this.node.properties;

        if (!this.widthWidget || !this.heightWidget) {
            log.debug("Auto-Resize: Width or height widget not found");
            return;
        }
        log.info('Auto-resize requested', {
            nodeId: this.node?.id ?? null,
            rescaleMode: props.rescaleMode,
            width: this.widthWidget.value,
            height: this.heightWidget.value
        });
        const result = await this.requestBackendCalculation('auto_resize', {
            rescale_mode: props.rescaleMode
        });
        this.applyBackendCalculationResult(result, { updatePreset: false });
    },

    async applyDimensionChange() {
        const props = this.node.properties;
        let { value: width } = this.widthWidget;
        let { value: height } = this.heightWidget;

        if (props.useCustomCalc && props.selectedCategory) {
            const result = await this.requestBackendCalculation('custom_calc', {
                width,
                height,
                selected_category: props.selectedCategory
            });
            if (result === STALE_CALCULATION) return false;
            if (result) {
                ({ width, height } = result);
                this.applyRescaleResult(result);
            }
        }

        this.setDimensions(width, height);
        return true;
    },

    async applyPreset(category, presetName) {
        const props = this.node.properties;
        const allPresets = this.getAllPresets();
        const preset = allPresets[category]?.[presetName];
        if (!preset || preset.isHidden) {
            log.warn('Preset is unavailable while applying preset', {
                nodeId: this.node?.id ?? null,
                category,
                presetName,
                hidden: !!preset?.isHidden
            });
            return;
        }

        if (this.widthWidget && this.heightWidget) {
            this.widthWidget.value = preset.width;
            this.heightWidget.value = preset.height;
            props.selectedPreset = presetName;
            if (await this.applyDimensionChange() === false) return;
            this.updateCanvasFromWidgets();
            log.info('Preset applied', {
                nodeId: this.node?.id ?? null,
                category,
                presetName,
                width: preset.width,
                height: preset.height
            });
        }
    },

    updateRescaleValue() {
        const props = this.node.properties;
        const cachedValue = normalizeRescaleValue(this.getScaleFactor(props.rescaleMode));
        if (cachedValue !== null) {
            props.rescaleValue = cachedValue;
            if (this.rescaleValueWidget) {
                this.rescaleValueWidget.value = cachedValue;
            }
        }
        if (this.rescaleModeWidget) {
            this.rescaleModeWidget.value = props.rescaleMode;
        }
    }
};
