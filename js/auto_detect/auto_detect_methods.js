import { STALE_CALCULATION } from "../calculations/calculation_request.js";
import { normalizeCalculationSettings } from "../calculations/calculation_settings.js";
import { readSourceDescriptor, sameSource } from "./source_descriptor.js";

const POLL_INTERVAL_MS=250;
const MAX_ACK_DIMENSION=32768; // Existing serialized input schema.
const sameSize=(a,b)=>!!a&&!!b&&a.width===b.width&&a.height===b.height;

export const autoDetectMethods = {
    canAutoDetect() {
        return !this._disposed&&!!this.node?.graph&&!!this.node.properties?.autoDetect&&
            (this.isWorkspaceActive?.()??!this.hasLinkedParameter?.());
    },
    startAutoDetect({refresh=false}={}) {
        if(!this.canAutoDetect())return;
        if(this.dimensionCheckInterval==null){
            const current=this._sourceObservation;
            if(current&&(current.state==="failed"||(refresh&&current.descriptor.kind==="file"))){
                this._sourceObservation={...current,state:"queued",refresh:refresh&&current.state==="settled"};
                if(refresh&&current.descriptor.kind==="file")this.detectedDimensions=null;
            }
            this.dimensionCheckInterval=setInterval(()=>this.checkForImageDimensions(),POLL_INTERVAL_MS);
        }
        this.checkForImageDimensions();
    },
    // The observation object is also the consumer lease. Replacing it revokes
    // even a response whose shared transport has already settled.
    invalidateSourceCalculation(preserve=false) {
        const current=this._sourceObservation;
        if(!current||!["queued","pending"].includes(current.state))return false;
        this._sourceObservation={...current,state:preserve?"queued":"manual"};
        return current.state==="pending";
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
        return ["frontend","frontend-automated"].includes(p.autoDetectSource)&&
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
    // Restored editor dimensions remain intentional until the observed raw
    // geometry changes. An ordinary new source with equal size still runs automation.
    preserveRestoredGeometry(size,initial=false) {
        const restored=this.autoDetectRestore;
        const matches=this.matchesAcknowledgment(size);
        const preserve=restored===true||(restored&&sameSize(restored,size))||(initial&&matches);
        if(!preserve){
            this.autoDetectRestore=null;
            return false;
        }
        const serializable=this.setRawAutoDetectDimensions(size);
        const acknowledged=serializable&&(matches||Boolean(restored?.acknowledged));
        this.autoDetectRestore={...size,acknowledged};
        this.setAutoDetectSource(acknowledged?
            (matches&&this.node.properties.autoDetectSource==="frontend-automated"?"frontend-automated":"frontend"):"backend");
        return true;
    },
    observeSource() {
        const descriptor=readSourceDescriptor(this.node),previous=this._sourceObservation;
        if(sameSource(previous?.descriptor,descriptor))return previous;
        this.abortSourceCalculation();
        if(previous&&this.autoDetectRestore===true)this.autoDetectRestore=null;
        const initial=!previous;
        const current={descriptor,state:"settled",initial};
        this._sourceObservation=current;
        this.detectedDimensions=null;
        if(descriptor.kind==="known"){
            // A new observation can retain the historical restore geometry,
            // but cannot transfer an automated commit to another source.
            if(!initial)this.endAutomatedOrigin();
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
        current.state="pending";
        const overrides=descriptor.kind==="known"?descriptor.value:{file_source:descriptor.value};
        const result=await this.requestBackendCalculation("auto_detect",overrides,{autoDetection:true});
        if(this._sourceObservation!==current||!this.canAutoDetect())return;
        if(!sameSource(descriptor,readSourceDescriptor(this.node))){
            this.observeSource();
            return;
        }
        if(result===STALE_CALCULATION){current.state="manual";return;}
        if(!result){
            current.state="failed";
            this.autoDetectRestore=null;
            this.setAutoDetectSource("backend");
            if(descriptor.kind==="known"){
                this.setDimensions?.(descriptor.value.width,descriptor.value.height,{preserveDetected:true});
            }else{
                this.detectedDimensions=null;
                this.setRawAutoDetectDimensions(null);
            }
            this.requestCanvasUpdate(true);
            return;
        }
        const size=descriptor.kind==="known"?descriptor.value:{width:result.source_width,height:result.source_height};
        if(![size.width,size.height].every(v=>Number.isSafeInteger(v)&&v>0)){
            current.state="failed";
            this.detectedDimensions=null;
            this.clearSourceAcknowledgment();
            this.requestCanvasUpdate(true);
            return;
        }
        const unchangedRefresh=current.refresh&&this.matchesAcknowledgment(size);
        current.state="settled";
        this.detectedDimensions=size;
        if(!unchangedRefresh&&!this.preserveRestoredGeometry(size,current.initial)){
            const serializable=this.setRawAutoDetectDimensions(size);
            this.setAutoDetectSource("backend");
            // Auto retains the actual positive candidate, even below the
            // provisional editor divisor. Execution owns the effective bound.
            const auto=this.latentTypeWidget?.value==="latent_auto";
            const committed=this.applyBackendCalculationResult(result,{preserveDetected:auto})===true;
            const actual={width:this.widthWidget?.value,height:this.heightWidget?.value};
            if(committed&&serializable&&(!auto||sameSize(actual,result)))
                this.setAutoDetectSource(auto&&!sameSize(result,size)?"frontend-automated":"frontend");
        }
        this.requestCanvasUpdate(true);
    },
    getAutoDetectLiveStatus() {
        const descriptor=readSourceDescriptor(this.node);
        if(descriptor.kind==="empty"||descriptor.kind==="disconnected")return {code:descriptor.kind};
        const current=this._sourceObservation;
        return {code:sameSource(current?.descriptor,descriptor)&&this.detectedDimensions?"live":"waiting"};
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
            (cat) => this.getCategoryPresetsJSON(cat)
        );

        this.setBackendFallbackWidgetValue('autoFitOnChange', settings.autoFitOnChange);
        this.setBackendFallbackWidgetValue('autoResizeOnChange', settings.autoResizeOnChange);
        this.setBackendFallbackWidgetValue('autoSnapOnChange', settings.autoSnapOnChange);
        this.setBackendFallbackWidgetValue('smartFit', settings.smartFit);
        this.setBackendFallbackWidgetValue('useCustomCalc', settings.useCustomCalc);
        this.setBackendFallbackWidgetValue('preserveScalingRatio', settings.preserveScalingRatio);
        this.setBackendFallbackWidgetValue('preserveScalingSnap', settings.preserveScalingSnap);
        this.setBackendFallbackWidgetValue('selectedCategory', settings.selectedCategory);
        this.setBackendFallbackWidgetValue('snapValue', settings.snapValue);
        this.setBackendFallbackWidgetValue('upscaleValue', settings.upscaleValue);
        this.setBackendFallbackWidgetValue('targetResolution', settings.targetResolution);
        this.setBackendFallbackWidgetValue('targetMegapixels', settings.targetMegapixels);
        this.setBackendFallbackWidgetValue('autoDetectPresetsJSON', settings.presetsJson);
    },
};
