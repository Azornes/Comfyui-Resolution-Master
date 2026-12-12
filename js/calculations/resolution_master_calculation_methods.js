import { STALE_CALCULATION } from "./calculation_request.js";
import { createModuleLogger } from "../log_system/log_funcs.js";
import {
    calculateScaleFactor as calculateScaleFactorForDimensions,
    calculateOutputDimensions
} from "../scaling/scaling_math.js";
import { requestedPair } from "../canvas/resolution_math.js";
import { finiteNumber, normalizeCalculationDimension, normalizeCalculationSettings, normalizeScalingSetting } from "./calculation_settings.js";

const log = createModuleLogger('resolution_master_calculation_methods');
const positiveInteger = value => Number.isSafeInteger(value) && value > 0;
const validCalculationResult = result => positiveInteger(result?.width) && positiveInteger(result?.height) &&
    Number.isFinite(result.rescale_factor) && result.rescale_factor >= 0 &&
    (result.skipped===undefined || Array.isArray(result.skipped)&&result.skipped.every(step=>["Detect","Fit","Resize"].includes(step))) &&
    (result.selected_preset_identity==null||Array.isArray(result.selected_preset_identity)&&result.selected_preset_identity.length===2&&result.selected_preset_identity.every(v=>typeof v==="string"));

export const calculationMethods = {
    getAllPresets() {
        return this.customPresetsManager.getMergedPresets(this.presetCategories);
    },

    getVisiblePresetsJSON() {
        return JSON.stringify(Object.entries(this.getAllPresets()).flatMap(([group, entries])=>
            Object.entries(entries).filter(([, preset])=>!preset.isHidden).map(([name,preset])=>
                ({group,name,width:preset.width,height:preset.height}))));
    },

    buildCalculationPayload(action, overrides = {}) {
        const props = this.node.properties;
        const get = (snakeName, camelName, fallback) =>
            overrides[snakeName] ?? overrides[camelName] ?? fallback;
        const settings = normalizeCalculationSettings(
            props,
            overrides,
            () => this.getVisiblePresetsJSON()
        );

        return {
            action,
            current:[normalizeCalculationDimension(this.widthWidget?.value??props.valueX??512),normalizeCalculationDimension(this.heightWidget?.value??props.valueY??512)],
            divisor:this.getResolutionGrid(),
            resolution_intent:this.resolutionIntentWidget?.value??"",
            ...(overrides.file_source?{file_source:overrides.file_source}:{}),
            width: normalizeCalculationDimension(get('width', 'width', this.widthWidget?.value ?? props.valueX ?? 512)),
            height: normalizeCalculationDimension(get('height', 'height', this.heightWidget?.value ?? props.valueY ?? 512)),
            auto_fit_on_change: settings.autoFitOnChange,
            auto_resize_on_change: settings.autoResizeOnChange,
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
        this._conversionRequest?.abort();
        this._conversionRequest = null;
    },

    async requestBackendCalculation(action, overrides = {}, options = {}) {
        if(this._disposed||this.hasLinkedParameter?.())return STALE_CALCULATION;
        // Factor conversion reads the base without claiming a detection event.
        // It can run alongside adoption, which invalidates it if the base changes.
        const converting = action === "target_resolution_from_scale";
        const slot = converting ? "_conversionRequest" : "_calculationRequest";
        if (converting) this._conversionRequest?.abort();
        else if (!options.autoDetection) this.cancelBackendCalculation();
        const request = options.request ?? new AbortController();
        this[slot] = request;
        let baseline;
        const snapshot = () => {
            const p = this.node.properties;
            // An image event owns its captured rules. Later scale and rule
            // edits affect the next image, while geometry still invalidates it.
            const payload=this.buildCalculationPayload(action);
            const state=options.autoDetection?[payload.current,payload.divisor]:payload;
            return JSON.stringify([state, this.latentTypeWidget?.value,
                this.resolutionIntentWidget?.value, p.autoDetect]);
        };
        // Explicit actions can override the live dimensions or mode; compare live
        // settings on success AND failure so a stale failure cannot apply fallback.
        const isCurrent = () => {
            if (this._disposed || this.hasLinkedParameter?.() || this[slot] !== request || request.signal.aborted) return false;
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
            if (!validCalculationResult(data) || (["auto_detect","auto_fit","auto_resize"].includes(action) && data.resolution_action?.kind!=="automation")) {
                throw new Error("Calculation response violates the result contract");
            }
            if (action==="auto_detect" && !data.skipped?.includes("Detect") && data.resolution_action.steps?.[0]?.kind!=="detect") {
                throw new Error("Missing image adoption in calculation result");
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
            if(!options.autoDetection&&!options.silent){this.formatNotice={short:"Target rejected",detail:error.message};this.requestCanvasUpdate?.(true);}
            return null;
        } finally {
            if (this[slot] === request) this[slot] = null;
        }
    },

    applyRescaleResult(result) {
        const value = result?.rescale_factor;
        if (!Number.isFinite(value) || value < 0) return false;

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

    calculateScalingPreview() {
        const props = this.node.properties;
        return calculateOutputDimensions(this.widthWidget?.value ?? props.valueX, this.heightWidget?.value ?? props.valueY, props.rescaleValue);
    },

    getSelectedPreset(name=this.node.properties.selectedPreset){
        const p=this.node.properties,group=p.selectedPresetGroup;
        const preset=name&&group&&this.getAllPresets?.()?.[group]?.[name];
        if(!preset||preset.isHidden)return null;
        const w=this.widthWidget?.value,h=this.heightWidget?.value;
        const nominal=requestedPair(this.getResolutionIntent?.(),[w,h]);
        const exact=preset.width===w&&preset.height===h;
        if(!exact&&(preset.width!==nominal[0]||preset.height!==nominal[1]))return null;
        return {group,name,width:preset.width,height:preset.height,adjusted:!exact};
    },

    reconcileExactPreset(name=this.node.properties.selectedPreset){
        this.node.properties.selectedPreset=this.getSelectedPreset(name)?.name??null;
    },

    imageInFlight(){
        return ["queued","pending","applying"].includes(this._sourceObservation?.state);
    },

    commitScalingSetting(key, value) {
        if (this._disposed || this.hasLinkedParameter?.()) return false;
        const normalized = normalizeScalingSetting(key, value);
        const widget=this.backendFallbackWidgets?.[key];
        if (this.node.properties[key] === normalized && (!widget||widget.value===normalized)) return true;
        const change=()=>{
            if(!this.imageInFlight())this.cancelBackendCalculation();
            this.setBackendFallbackWidgetValue(key, normalized);
            this.updateRescaleValue();
            this.requestCanvasUpdate(true);
            return true;
        };
        return this.withWorkspaceChange?this.withWorkspaceChange(change):change();
    },

    applyBackendCalculationResult(result) {
        if (!validCalculationResult(result) || this._disposed || this.hasLinkedParameter?.() ||
            result.resolution_action?.kind !== "automation") return false;
        if(!result.resolution_action.steps?.length || result.skipped?.includes("Detect"))return false;
        const change=()=>{
            if(!this.commitResolution(result.resolution_action,{expected:[result.width,result.height]}))return false;
            const identity=result.selected_preset_identity;
            if(identity){
                this.node.properties.selectedPresetGroup=identity[0];
                this.reconcileExactPreset(identity[1]);
            }
            this.syncBackendFallbackWidgets();
            this.requestCanvasUpdate(true);
            return true;
        };
        return this.withWorkspaceChange?this.withWorkspaceChange(change):change();
    },

    async handleAutoFit() {
        if (!this.validateWidgets()) return;
        this.applyBackendCalculationResult(await this.requestBackendCalculation("auto_fit"));
    },

    async applyPreset(category,presetName) {
        if(this._disposed||this.hasLinkedParameter?.())return false;
        const preset=this.getAllPresets()[category]?.[presetName];
        if(!preset||preset.isHidden||!this.widthWidget||!this.heightWidget)return false;
        // A preset is a nominal pair, not a model-profile sizing policy.
        const change=()=>{
            if(this.setDimensions(preset.width,preset.height,{actionKind:"preset"})===false)return false;
            this.node.properties.selectedPresetGroup=category;
            this.reconcileExactPreset(presetName);
            this.syncBackendFallbackWidgets();
            this.requestCanvasUpdate(true);
            return true;
        };
        return this.withWorkspaceChange?this.withWorkspaceChange(change):change();
    },

    updateRescaleValue() {
        const props = this.node.properties;
        if (!this.applyRescaleResult({rescale_factor: this.getScaleFactor(props.rescaleMode)}) && this.rescaleModeWidget) {
            this.rescaleModeWidget.value = props.rescaleMode;
        }
    }
};
