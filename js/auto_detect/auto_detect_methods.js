import { STALE_CALCULATION } from "../calculations/calculation_request.js";
import { normalizeCalculationSettings } from "../calculations/calculation_settings.js";
import { readSourceDescriptor, sameSource } from "./source_descriptor.js";

const POLL_INTERVAL_MS=250;
const MAX_ACK_DIMENSION=32768; // Existing serialized input schema.

export const autoDetectMethods = {
    canAutoDetect() {
        return !this._disposed&&!!this.node?.graph&&!!this.node.properties?.autoDetect&&
            (this.isWorkspaceActive?.()??!this.hasLinkedParameter?.());
    },
    startAutoDetect({refresh=false}={}) {
        if(!this.canAutoDetect())return;
        if(this.dimensionCheckInterval==null){
            const current=this._sourceObservation;
            if(current&&refresh&&(current.state==="failed"||current.state==="manual"||current.descriptor.kind==="file")){
                this._sourceObservation={...current,state:"queued",refresh:true};
                if(current.descriptor.kind==="file")this.detectedDimensions=null;
            }
            this.dimensionCheckInterval=setInterval(()=>this.checkForImageDimensions(),POLL_INTERVAL_MS);
        }
        this.checkForImageDimensions();
    },
    // The observation object is also the consumer lease. Replacing it revokes
    // even a response whose shared transport has already settled.
    invalidateSourceCalculation(preserve=false) {
        const current=this._sourceObservation;
        if(!current||!["queued","pending","applying"].includes(current.state))return false;
        // An interrupted explicit command must never resume as automatic
        // detection (in particular, a raw override would run both rules).
        const state=current.state==="applying"?"settled":preserve?"queued":"manual";
        this._sourceObservation={...current,state};
        return current.state!=="queued";
    },
    abortSourceCalculation(preserve=false) {
        if(this.invalidateSourceCalculation(preserve)){
            this._calculationRequest?.abort();
            this._calculationRequest=null;
        }
    },
    stopAutoDetect({cancelAll=false}={}) {
        if(this.dimensionCheckInterval!=null)clearInterval(this.dimensionCheckInterval);
        this.dimensionCheckInterval=null;
        if(!this.node.properties.autoDetect&&this.formatNotice?.image)this.formatNotice=null;
        if(cancelAll)this.cancelBackendCalculation?.({preserveDetection:true});
        else this.abortSourceCalculation(true);
    },
    prepareAutoDetectWorkflowRestore() {
        this.abortSourceCalculation();
        this._sourceObservation=null;
        this.detectedDimensions=null;
        this.autoDetectRestore=this.node.properties.autoDetect?true:null;
    },
    clearSourceAcknowledgment(source="backend") {
        this.setAutoDetectSource(source);
        this.setRawAutoDetectDimensions(null);
    },
    matchesAcknowledgment(size) {
        const p=this.node.properties;
        return !!size&&["frontend","frontend-automated"].includes(p.autoDetectSource)&&
            p.autoDetectWidth===size.width&&p.autoDetectHeight===size.height&&
            [size.width,size.height].every(v=>Number.isSafeInteger(v)&&v>0&&v<=MAX_ACK_DIMENSION);
    },
    endAutomatedOrigin() {
        const p=this.node.properties;
        if(p.autoDetectSource!=="frontend-automated")return;
        if(this.matchesAcknowledgment({width:p.autoDetectWidth,height:p.autoDetectHeight})){
            this.setAutoDetectSource("frontend");
        }else{
            this.autoDetectRestore=null;
            this.clearSourceAcknowledgment();
        }
    },
    // Restore applies only to the initial selection. Two different files
    // of equal dimensions are still two distinct detection events.
    preserveRestoredGeometry(size,initial) {
        if(!initial)return false;
        const restored=this.autoDetectRestore;
        this.autoDetectRestore=null;
        if(this.matchesAcknowledgment(size))return true;
        if(!restored)return false;
        this.setAutoDetectSource("backend");
        this.setRawAutoDetectDimensions(size);
        return true;
    },
    observeSource() {
        const descriptor=readSourceDescriptor(this.node),previous=this._sourceObservation;
        if(sameSource(previous?.descriptor,descriptor))return previous;
        this.abortSourceCalculation();
        if(previous)this.autoDetectRestore=null;
        if(this.formatNotice?.image)this.formatNotice=null;
        const initial=!previous;
        const current={descriptor,state:"settled",initial};
        this._sourceObservation=current;
        this.detectedDimensions=null;
        if(descriptor.kind==="known"){
            this.detectedDimensions=descriptor.value;
            if(!this.preserveRestoredGeometry(descriptor.value,initial)){
                this.setAutoDetectSource("backend");
                this.setRawAutoDetectDimensions(descriptor.value);
                current.state="queued";
            }
        }else if(descriptor.kind==="file"){
            if(!initial)this.clearSourceAcknowledgment();
            current.state="queued";
        }else{
            if(descriptor.kind!=="unknown"||!initial||this.autoDetectRestore!==true){
                this.autoDetectRestore=null;
                this.clearSourceAcknowledgment(descriptor.kind==="empty"?"frontend-empty":"backend");
            }
        }
        this.requestCanvasUpdate(true);
        return current;
    },
    async checkForImageDimensions() {
        if(!this.canAutoDetect()){
            if(this.dimensionCheckInterval!=null)this.stopAutoDetect();
            return;
        }
        const current=this.observeSource();
        if(current.state!=="queued"||this._calculationRequest)return;
        const {descriptor}=current;
        const overrides=descriptor.kind==="known"?descriptor.value:{file_source:descriptor.value};
        return this.processImage(current,overrides);
    },
    handleDetectedClick() {
        return this.runImageSteps(true);
    },
    runImageSteps(rawOnly=false) {
        const p=this.node.properties;
        if(!this.canAutoDetect()||this.getAutoDetectLiveStatus().code!=="live"||
            this.getResolutionIntent?.()?.lock==="all"||(!rawOnly&&!p.autoFitOnChange&&!p.autoResizeOnChange))return false;
        // A deliberate command always starts from the observed raw pair,
        // never the last transformed editor size.
        this.cancelBackendCalculation?.();
        const raw=this.detectedDimensions;
        return this.processImage(this._sourceObservation,rawOnly?
            {...raw,auto_fit_on_change:false,auto_resize_on_change:false}:raw,raw);
    },
    async processImage(current,overrides,explicitSize=null) {
        const {descriptor}=current;
        current.state=explicitSize?"applying":"pending";
        this.requestCanvasUpdate(true);
        const result=await this.requestBackendCalculation("auto_detect",overrides,{autoDetection:true});
        if(this._sourceObservation!==current||!this.canAutoDetect())return;
        if(!sameSource(descriptor,readSourceDescriptor(this.node))){
            this.observeSource();
            return;
        }
        if(result===STALE_CALCULATION){
            current.state="manual";
            this.requestCanvasUpdate(true);
            return false;
        }
        const size=explicitSize??(descriptor.kind==="known"?descriptor.value:{width:result?.source_width,height:result?.source_height});
        if(!result||![size.width,size.height].every(v=>Number.isSafeInteger(v)&&v>0)){
            // A failed command does not invalidate a previously observed
            // source or replace its committed geometry with a local fallback.
            if(explicitSize){
                current.state="settled";
                this.formatNotice={image:true,short:"Image action failed",detail:"Size unchanged. Check the grid and constraints, then try again."};
            }else{
                current.state="failed";
                this.autoDetectRestore=null;
                this.detectedDimensions=null;
                this.clearSourceAcknowledgment();
            }
            this.requestCanvasUpdate(true);
            return false;
        }
        current.state="settled";
        this.detectedDimensions=size;
        if(!explicitSize&&(current.refresh&&this.matchesAcknowledgment(size)||this.preserveRestoredGeometry(size,current.initial))){
            this.requestCanvasUpdate(true);
            return true;
        }
        const skipped=result.skipped??[];
        const notice=skipped.length?{image:true,skipped}:null;
        if(skipped.includes("Detect")){
            if(!this.matchesAcknowledgment(size))this.clearSourceAcknowledgment();
            this.formatNotice=notice;
            this.requestCanvasUpdate(true);
            return false;
        }
        const action=result.resolution_action,previous=this.getResolutionIntent?.()?.action;
        const p=this.node.properties,identity=result.selected_preset_identity;
        // The calculator echoes today's base. Replacing the original base
        // on a repeat would change the fallback on a different native grid.
        const repeat=previous?.automatic&&action?.automatic&&result.width===this.widthWidget.value&&
            result.height===this.heightWidget.value&&JSON.stringify(previous.steps)===JSON.stringify(action.steps)&&
            (!identity||identity[0]===p.selectedPresetGroup&&identity[1]===p.selectedPreset);
        const marker=action?.steps?.some(step=>step.kind==="preset"||step.kind==="resize")?"frontend-automated":"frontend";
        const commit=()=>{
            if(!repeat&&!this.applyBackendCalculationResult(result))return false;
            this.setAutoDetectSource(this.setRawAutoDetectDimensions(size)?marker:"backend");
            return true;
        };
        const unchanged=repeat&&p.autoDetectSource===marker&&this.matchesAcknowledgment(size);
        const committed=unchanged||(this.withWorkspaceChange?this.withWorkspaceChange(commit):commit());
        if(committed)this.formatNotice=notice;
        this.requestCanvasUpdate(true);
        return committed;
    },
    getAutoDetectLiveStatus() {
        const descriptor=readSourceDescriptor(this.node),current=this._sourceObservation;
        const matches=sameSource(current?.descriptor,descriptor);
        if(!this.node.properties.autoDetect)return {code:"off",onEnable:
            ["known","file"].includes(descriptor.kind)&&(!matches||current.state==="failed"||current.state==="queued"||
                current.state==="manual"||descriptor.kind==="file"&&!this.matchesAcknowledgment(this.detectedDimensions))};
        if(descriptor.kind==="empty"||descriptor.kind==="disconnected")return {code:descriptor.kind};
        if(descriptor.kind==="unknown")return {code:"waiting",executionOnly:Boolean(descriptor.source)};
        if(!matches)return {code:"waiting"};
        if(current.state==="failed"||current.state==="applying")return {code:current.state};
        if(current.state==="queued"||current.state==="pending")return {code:"pending"};
        return {code:this.detectedDimensions?"live":"manual"};
    },

    setAutoDetectSource(source) {
        const normalizedSource = ['frontend', 'frontend-empty', 'frontend-automated'].includes(source) ? source : 'backend';
        this.node.properties.autoDetectSource = normalizedSource;
        if (this.autoDetectSourceWidget) {
            this.autoDetectSourceWidget.value = normalizedSource;
        }
    },

    setRawAutoDetectDimensions(dimensions) {
        const valid=!!dimensions&&[dimensions.width,dimensions.height].every(v=>Number.isSafeInteger(v)&&v>0&&v<=MAX_ACK_DIMENSION);
        const width=valid?dimensions.width:0;
        const height=valid?dimensions.height:0;
        this.node.properties.autoDetectWidth = width;
        this.node.properties.autoDetectHeight = height;
        if (this.autoDetectWidthWidget) {
            this.autoDetectWidthWidget.value = width;
        }
        if (this.autoDetectHeightWidget) {
            this.autoDetectHeightWidget.value = height;
        }
        return valid;
    },

    setBackendFallbackWidgetValue(propertyName, value) {
        this.node.properties[propertyName] = value;
        const widget = this.backendFallbackWidgets?.[propertyName];
        if (widget) {
            widget.value = value;
        }
    },

    syncBackendFallbackWidgets() {
        if (!this.backendFallbackWidgets) return;

        const settings = normalizeCalculationSettings(
            this.node.properties,
            {},
            () => this.getVisiblePresetsJSON()
        );

        this.setBackendFallbackWidgetValue('autoFitOnChange', settings.autoFitOnChange);
        this.setBackendFallbackWidgetValue('autoResizeOnChange', settings.autoResizeOnChange);
        this.setBackendFallbackWidgetValue('upscaleValue', settings.upscaleValue);
        this.setBackendFallbackWidgetValue('targetResolution', settings.targetResolution);
        this.setBackendFallbackWidgetValue('targetMegapixels', settings.targetMegapixels);
        this.setBackendFallbackWidgetValue('autoDetectPresetsJSON', settings.presetsJson);
    },
};
