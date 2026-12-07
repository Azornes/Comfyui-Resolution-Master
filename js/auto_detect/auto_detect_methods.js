import { STALE_CALCULATION } from "../calculations/calculation_request.js";
import { normalizeCalculationSettings } from "../calculations/calculation_settings.js";
import { loadedSize, readGallerySize, readImageSnapshot, sameImageSource, sameSnapshot } from "./source_snapshot.js";

const POLL_INTERVAL_MS=250;

export const autoDetectMethods = {
    canAutoDetect() {
        return !this._disposed&&!!this.node?.graph&&!!this.node.properties?.autoDetect&&
            (this.isWorkspaceActive?.()??!this.hasLinkedParameter?.());
    },
    startAutoDetect() {
        if(!this.canAutoDetect())return;
        if(this.dimensionCheckInterval==null){
            // A real resume is an explicit recovery boundary, not a periodic retry.
            const read=this.originalImageRead;
            if(read&&!read.cancel&&!read.size)this.releaseOriginalImage();
            this.dimensionCheckInterval=setInterval(()=>this.checkForImageDimensions(),POLL_INTERVAL_MS);
        }
        this.checkForImageDimensions();
    },
    // Suspend an unfinished observation without aborting unrelated manual work.
    deferAutoDetectCalculation() {
        const operation=this._autoDetectCalculation;
        if(!operation)return;
        this._autoDetectCalculation=null;
        if(this._calculationRequest&&this._calculationRequest!==operation.request)return;
        operation.dimensions.needsCalculation=true;
        if(this._calculationRequest===operation.request)return operation.request;
    },
    releaseOriginalImage() {
        const read=this.originalImageRead;
        this.originalImageRead=null;
        read?.cancel?.();
    },
    beginOriginalImage(next) {
        const read={source:next.source,key:next.key,url:next.originalUrl,
            version:next.originalVersion,cancel:null,size:null};
        this.originalImageRead=read;
        // A single owned operation: pending (cancel), failed (neither) or
        // completed (size). No additional decoded image is kept after settlement.
        const finish=size=>{
            if(this.originalImageRead!==read)return;
            read.size=size;
            read.cancel=null;
        };
        if(next.galleryRaw){
            const abort=new AbortController();
            read.cancel=()=>abort.abort();
            readGallerySize(next.originalUrl,next.galleryRaw,abort.signal,next.reloadOriginal)
                .then(finish,()=>finish(null));
            return;
        }
        const image=new Image();
        const detach=()=>{image.onload=image.onerror=null;};
        read.cancel=()=>{
            detach();
            if(!image.complete)image.removeAttribute?.("src");
        };
        image.onload=()=>{const size=loadedSize(image);detach();finish(size);};
        image.onerror=()=>{detach();finish(null);};
        image.src=next.originalUrl;
    },
    stopAutoDetect({cancelAll=false}={}) {
        if(this.dimensionCheckInterval!=null)clearInterval(this.dimensionCheckInterval);
        this.dimensionCheckInterval=null;
        // Suspension is not source removal; the current read can settle without
        // committing a calculation. Restore and disposal revoke its ownership.
        if(this._disposed||!this.node?.graph)this.releaseOriginalImage();
        if(cancelAll)this.cancelBackendCalculation?.({preserveDetection:true});
        else this.deferAutoDetectCalculation()?.abort();
    },
    prepareAutoDetectWorkflowRestore() {
        this.deferAutoDetectCalculation()?.abort();
        this.imageSnapshot=null;
        this.detectedDimensions=null;
        // true: awaiting the restored source; object: its protected dimensions.
        this.autoDetectRestore=this.node.properties.autoDetect?true:null;
        this.releaseOriginalImage();
        this.lastRunDimensions=null;
    },
    readImageSnapshot() {
        return readImageSnapshot(this.node,this.app?.graph,this.imageSnapshot,this.originalImageRead,this.app?.api);
    },
    observeImage() {
        const next=this.readImageSnapshot(),previous=this.imageSnapshot;
        // One current-source read. Native publication can update its version
        // evidence without replacing its URL or reloading a successful original.
        const read=this.originalImageRead;
        if(!next.originalUrl)this.releaseOriginalImage();
        else if(next.kind==="known"){
            if(!sameImageSource(read,next)||read.url!==next.originalUrl||read.cancel){
                this.releaseOriginalImage();
                this.originalImageRead={source:next.source,key:next.key,url:next.originalUrl,
                    version:next.originalVersion,cancel:null,size:{width:next.width,height:next.height}};
            }else{
                read.version=next.originalVersion;
                read.size={width:next.width,height:next.height};
            }
        }else if(!sameImageSource(read,next)||read.url!==next.originalUrl||next.replaceRead){
            this.releaseOriginalImage();
            this.beginOriginalImage(next);
        }else{
            read.version=next.originalVersion;
        }
        this.imageSnapshot=next;
        if(sameSnapshot(previous,next))return;
        this.deferAutoDetectCalculation()?.abort();
        const p=this.node.properties;
        const sameIdentity=sameImageSource(previous,next);
        const changedIdentity=!!previous?.source&&!sameIdentity;
        if(changedIdentity&&this.autoDetectRestore===true)this.autoDetectRestore=null;
        if(next.kind!=="known"){
            this.detectedDimensions=null;
            const restored=this.autoDetectRestore,raw=next.galleryRaw;
            // Gallery orientation is asynchronous. A source-bound raw pair
            // that could still equal the restored geometry must not revoke
            // the restore contract merely because its orientation is pending.
            // This does not certify dimensions; the actual tensor still checks
            // the acknowledgment, and a different resolved size recalculates.
            const pendingRestore=next.kind==="unknown"&&raw&&restored&&restored!==true&&
                ((raw.width===restored.width&&raw.height===restored.height)||
                 (raw.width===restored.height&&raw.height===restored.width));
            if(next.kind==="empty"||next.kind==="disconnected"||(changedIdentity&&!pendingRestore)){
                this.autoDetectRestore=null;
            }
            // A temporarily missing preview is not a new selected image.
            const keepAcknowledgment=next.kind==="unknown"&&p.autoDetectSource==="frontend"&&
                (this.autoDetectRestore===true||sameIdentity||pendingRestore);
            if(!keepAcknowledgment){
                this.setAutoDetectSource(next.kind==="empty"?"frontend-empty":"backend");
                this.setRawAutoDetectDimensions(null);
            }
            this.requestCanvasUpdate(true);
            return;
        }
        const {width,height}=next;
        const matchesSaved=p.autoDetectSource==="frontend"&&p.autoDetectWidth===width&&p.autoDetectHeight===height;
        const restored=this.autoDetectRestore;
        const preserveRestore=restored===true||(!previous&&matchesSaved)||(restored?.width===width&&restored?.height===height);
        const preserve=preserveRestore||(sameIdentity&&matchesSaved);
        this.autoDetectRestore=preserveRestore?{width,height}:null;
        this.detectedDimensions={width,height,needsCalculation:!preserve};
        this.setAutoDetectSource(preserve&&matchesSaved?"frontend":"backend");
        this.setRawAutoDetectDimensions(next);
        this.requestCanvasUpdate(true);
    },
    async checkForImageDimensions() {
        if(!this.canAutoDetect())return;
        this.observeImage();
        const dimensions=this.detectedDimensions;
        if(!dimensions?.needsCalculation||this._calculationRequest||this._autoDetectCalculation)return;
        const snapshot=this.imageSnapshot;
        dimensions.needsCalculation=false;
        const pending=this.requestBackendCalculation("auto_detect",{width:dimensions.width,height:dimensions.height});
        const operation={dimensions,request:this._calculationRequest};
        this._autoDetectCalculation=operation;
        try{
            const result=await pending;
            if(this._autoDetectCalculation!==operation||!this.canAutoDetect())return;
            if(!sameSnapshot(snapshot,this.readImageSnapshot())){this.observeImage();return;}
            if(result===STALE_CALCULATION)return;
            // Release the consumer before the shared dimension commit cancels work.
            this._autoDetectCalculation=null;
            if(result){
                if(this.applyBackendCalculationResult(result)===true)this.setAutoDetectSource("frontend");
            }else if(this.widthWidget&&this.heightWidget){
                this.setDimensions(dimensions.width,dimensions.height);
            }
            this.requestCanvasUpdate(true);
        }finally{
            if(this._autoDetectCalculation===operation)this._autoDetectCalculation=null;
        }
    },
    recordAutoDetectExecution(output) {
        if(this._disposed)return;
        const record=output?.resolution_master_dimensions?.at?.(-1);
        if(!record||![record.input_width,record.input_height,record.output_width,record.output_height].every(v=>Number.isSafeInteger(v)&&v>0))return;
        // An execution report is not evidence about the current editor.
        this.lastRunDimensions={...record};
        this.requestCanvasUpdate(true);
    },
    getAutoDetectLiveStatus() {
        const current=this.readImageSnapshot();
        if(current.kind==="empty"||current.kind==="disconnected")return {code:current.kind};
        return {code:current.kind==="known"&&sameSnapshot(current,this.imageSnapshot)?"live":"waiting"};
    },

    setAutoDetectSource(source) {
        const normalizedSource = ['frontend', 'frontend-empty'].includes(source) ? source : 'backend';
        this.node.properties.autoDetectSource = normalizedSource;
        if (this.autoDetectSourceWidget) {
            this.autoDetectSourceWidget.value = normalizedSource;
        }
    },

    setRawAutoDetectDimensions(dimensions) {
        const width = dimensions ? Math.round(Number(dimensions.width) || 0) : 0;
        const height = dimensions ? Math.round(Number(dimensions.height) || 0) : 0;
        this.node.properties.autoDetectWidth = width;
        this.node.properties.autoDetectHeight = height;
        if (this.autoDetectWidthWidget) {
            this.autoDetectWidthWidget.value = width;
        }
        if (this.autoDetectHeightWidget) {
            this.autoDetectHeightWidget.value = height;
        }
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
