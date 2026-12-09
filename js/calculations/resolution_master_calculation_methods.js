import { STALE_CALCULATION } from "./calculation_request.js";
import { createModuleLogger } from "../log_system/log_funcs.js";
import {
    calculateScaleFactor as calculateScaleFactorForDimensions,
    calculateScaledDimensions
} from "../scaling/scaling_math.js";
import { createCalculationConfig } from "./model_profiles.js";
import { finiteNumber, normalizeCalculationDimension, normalizeCalculationSettings, normalizeScalingSetting } from "./calculation_settings.js";

const log = createModuleLogger('resolution_master_calculation_methods');
const RESCALE_VALUE_MIN = 0;
const RESCALE_VALUE_MAX = 100;

function normalizeRescaleValue(value) {
    if (!Number.isFinite(value) || value < 0) return null;
    return Math.max(RESCALE_VALUE_MIN, Math.min(RESCALE_VALUE_MAX, value));
}

const positiveInteger = value => Number.isSafeInteger(value) && value > 0;
const validCalculationResult = result => positiveInteger(result?.width) && positiveInteger(result?.height) &&
    Number.isFinite(result.rescale_factor) && result.rescale_factor >= 0 &&
    (result.selected_preset == null || typeof result.selected_preset === "string");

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
            return JSON.stringify(createCalculationConfig(category, {}));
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
            ...(overrides.file_source?{file_source:overrides.file_source}:{}),
            width: normalizeCalculationDimension(get('width', 'width', this.widthWidget?.value ?? props.valueX ?? 512)),
            height: normalizeCalculationDimension(get('height', 'height', this.heightWidget?.value ?? props.valueY ?? 512)),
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
            scale_value: finiteNumber(get("scale_value","scaleValue",1), 1)
        };
    },

    cancelBackendCalculation({preserveDetection = false} = {}) {
        // Explicit user intent supersedes unfinished automation. Lifecycle
        // suspension instead preserves the existing observation disposition.
        this.invalidateSourceCalculation?.(preserveDetection);
        this._calculationRequest?.abort();
        this._calculationRequest = null;
    },

    async requestBackendCalculation(action, overrides = {}, options = {}) {
        if(this._disposed||this.hasLinkedParameter?.())return STALE_CALCULATION;
        if(!options.autoDetection)this.cancelBackendCalculation();
        const request = new AbortController();
        this._calculationRequest = request;
        let baseline;
        const snapshot = () => {
            const p = this.node.properties;
            return JSON.stringify([this.buildCalculationPayload(action), this.latentTypeWidget?.value,
                p.formatRatio, p.formatSizing, p.baseTargetMegapixels, p.baseAlignment, p.formatLongEdge,
                p.megapixelLock, p.aspectLock, p.aspectLockRatio, p.autoDetect]);
        };
        // Explicit actions can override the live dimensions or mode; compare live
        // settings on success AND failure so a stale failure cannot apply fallback.
        const isCurrent = () => {
            if (this._disposed || this.hasLinkedParameter?.() || this._calculationRequest !== request || request.signal.aborted) return false;
            if (baseline === undefined) return true;
            try {
                return baseline === snapshot();
            } catch {
                return false;
            }
        };
        try {
            baseline = snapshot();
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
            if (!response.ok || data?.ok !== true) {
                throw new Error(data?.error || `Calculation request failed with HTTP ${response.status}`);
            }
            if (!validCalculationResult(data)) {
                throw new Error("Calculation response violates the result contract");
            }
            if (overrides.file_source && (!positiveInteger(data.source_width) || !positiveInteger(data.source_height))) {
                throw new Error("Calculation response has invalid source dimensions");
            }
            if (action === "target_resolution_from_scale" && (!positiveInteger(data.target_resolution) || data.target_resolution > 32768)) {
                throw new Error("Calculation response has invalid target resolution");
            }
            return data;
        } catch (error) {
            if (!isCurrent()) return STALE_CALCULATION;
            if (!options.silent) log.error(`Backend calculation failed for ${action}:`, error);
            return null;
        } finally {
            if (this._calculationRequest === request) this._calculationRequest = null;
        }
    },

    applyRescaleResult(result) {
        const value = normalizeRescaleValue(result?.rescale_factor);
        if (value === null) return false;

        const props = this.node.properties;
        props.rescaleValue = value;
        if (this.rescaleValueWidget) {
            this.rescaleValueWidget.value = value;
        }
        if (this.rescaleModeWidget) {
            this.rescaleModeWidget.value = props.rescaleMode;
        }
        return true;
    },

    getScaleFactor(mode) {
        return this.calculateScaleFactor(mode);
    },

    calculateScaleFactor(mode = this.node.properties.rescaleMode) {
        const props = this.node.properties;
        return calculateScaleFactorForDimensions(this.widthWidget?.value ?? props.valueX, this.heightWidget?.value ?? props.valueY, props, mode);
    },

    calculateScalingPreview(mode) {
        const scale = this.calculateScaleFactor(mode);
        return scale === null ? null : this.calculateLocalScaledDimensions(scale);
    },

    calculateLocalScaledDimensions(scale) {
        const props = this.node.properties;
        return calculateScaledDimensions(this.widthWidget?.value ?? props.valueX, this.heightWidget?.value ?? props.valueY, scale, props.preserveScalingRatio, props.preserveScalingSnap, props.snapValue);
    },

    reconcileExactPreset(name=this.node.properties.selectedPreset) {
        const p=this.node.properties;
        const preset=name&&this.getAllPresets?.()?.[p.selectedCategory]?.[name];
        p.selectedPreset=preset&&!preset.isHidden&&preset.width===this.widthWidget?.value&&preset.height===this.heightWidget?.value?name:null;
    },

    commitScalingSetting(key, value) {
        if (this._disposed || this.hasLinkedParameter?.()) return false;
        const normalized = normalizeScalingSetting(key, value);
        if (this.node.properties[key] !== normalized) this.cancelBackendCalculation();
        this.setBackendFallbackWidgetValue(key, normalized);
        this.updateRescaleValue();
        this.requestCanvasUpdate(true);
        return true;
    },

    commitCalculatedDimensions(result, applyRescale = true, preserveDetected = false) {
        if (!validCalculationResult(result) || this.setDimensions(result.width,result.height,{updateBackend:false,preserveDetected})===false) return false;
        if (applyRescale) this.projectCalculatedRescale(result);
        return true;
    },

    projectCalculatedRescale(result) {
        // Host/latent bounds can change the dimensions returned by the calculator.
        if (result.width !== this.widthWidget?.value || result.height !== this.heightWidget?.value || !this.applyRescaleResult(result)) {
            this.updateRescaleValue();
        }
    },

    applyBackendCalculationResult(result, options = {}) {
        if (!validCalculationResult(result) || this._disposed || this.hasLinkedParameter?.()) return false;

        if (options.applyDimensions !== false && !this.commitCalculatedDimensions(result, options.applyRescale !== false, options.preserveDetected === true)) return false;
        if (options.updatePreset !== false && result.selected_preset) {
            this.reconcileExactPreset(result.selected_preset);
        }
        if (options.applyDimensions === false && options.applyRescale !== false && !this.applyRescaleResult(result)) this.updateRescaleValue();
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

    async applyDimensionChange(width = this.widthWidget?.value, height = this.heightWidget?.value, category = this.node.properties.selectedCategory) {
        if(this._disposed||this.hasLinkedParameter?.())return false;
        const props=this.node.properties;
        let result=null;
        if(props.useCustomCalc&&category) {
            result=await this.requestBackendCalculation("custom_calc",{width,height,selected_category:category});
            if(result===STALE_CALCULATION)return false;
            if(result)return this.commitCalculatedDimensions(result);
        }
        return this.setDimensions(width,height)!==false;
    },

    async applyPreset(category,presetName) {
        if(this._disposed||this.hasLinkedParameter?.())return false;
        const preset=this.getAllPresets()[category]?.[presetName];
        if(!preset||preset.isHidden||!this.widthWidget||!this.heightWidget)return false;
        // Never publish preset dimensions before an optional async model-rule
        // calculation has finished. The last user action wins atomically.
        if(await this.applyDimensionChange(preset.width,preset.height,category)===false)return false;
        this.node.properties.selectedCategory=category;
        this.reconcileExactPreset(presetName);
        this.syncBackendFallbackWidgets();
        this.requestCanvasUpdate(true);
        return true;
    },

    updateRescaleValue() {
        const props = this.node.properties;
        if (!this.applyRescaleResult({rescale_factor: this.getScaleFactor(props.rescaleMode)}) && this.rescaleModeWidget) {
            this.rescaleModeWidget.value = props.rescaleMode;
        }
    }
};
