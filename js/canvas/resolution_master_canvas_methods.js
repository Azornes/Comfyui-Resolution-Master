import { resolveSize, readResolutionIntent, pairAction, requestedPair, nextLock, captureLock, nearestGrid } from "./resolution_math.js";
import { currentLatentReceipt } from "../node/latent_feedback.js";
import { findInputIndex, isInputConnected } from "../node/graph_inputs.js";
import { createModuleLogger } from "../log_system/log_funcs.js";
import { performanceDiagnostics } from "../utils/performance_diagnostics.js";

const log = createModuleLogger('resolution_master_canvas_methods');

export const canvasMethods = {
    /**
     * Safely request a canvas update - prevents multiple rapid updates during initialization
     * and graph configuration that can cause ComfyUI freezing issues.
     */
    requestCanvasUpdate(force = false) {
        const diagnosticsToken = performanceDiagnostics.start("requestCanvasUpdate");
        try {
            if (this._disposed) return;
            if (this._isInitializing && !force) {
                this._pendingCanvasUpdate = true;
                return;
            }

            const graph = this.node?.graph ?? this.app?.graph;
            if (!graph) {
                this._pendingCanvasUpdate = true;
                return;
            }

            if (this._canvasUpdateFrame == null) {
                const scheduledAt = performanceDiagnostics.isEnabled() ? performanceDiagnostics.now() : null;
                this._canvasUpdateFrame = requestAnimationFrame(() => {
                    this._canvasUpdateFrame = null;
                    performanceDiagnostics.recordSince("requestCanvasUpdate.frameDelay", scheduledAt);
                    const dirtyToken = performanceDiagnostics.start("requestCanvasUpdate.setDirtyCanvas");
                    try {
                        this._pendingCanvasUpdate = false;
                        if (this._disposed) return;
                        this.workspaceSurface?.requestDraw();
                        (this.node?.graph ?? this.app?.graph)?.setDirtyCanvas(true);
                    } finally {
                        performanceDiagnostics.end(dirtyToken);
                    }
                });
            }
        } finally {
            performanceDiagnostics.end(diagnosticsToken);
        }
    },

    validateWidgets() {
        return this.widthWidget && this.heightWidget;
    },

    reportMissingDimensionWidgets(context) {
        if (this._loggedMissingDimensionWidgets) return;
        this._loggedMissingDimensionWidgets = true;
        log.warn(`${context}: width/height widgets are unavailable`, {
            nodeId: this.node?.id ?? null,
            hasWidthWidget: !!this.widthWidget,
            hasHeightWidget: !!this.heightWidget
        });
    },

    currentResolution(){
        const p=this.node.properties;
        return [this.widthWidget?.value??p.valueX,this.heightWidget?.value??p.valueY];
    },

    getResolutionIntent(current=this.currentResolution()){
        return readResolutionIntent(this.resolutionIntentWidget?.value,current);
    },

    getResolutionGrid(latent=this.latentTypeWidget?.value){
        if(latent==="latent_128x16")return 16;
        if(latent==="latent_auto"&&latent===this.latentTypeWidget?.value){
            const receipt=currentLatentReceipt(this);
            if(receipt?.phase==="evaluated"&&receipt.data?.connected&&Number.isSafeInteger(receipt.data.spatial))return receipt.data.spatial;
        }
        return 8;
    },

    syncNativeResolutionStep(){
        const divisor=this.getResolutionGrid();
        for(const widget of [this.widthWidget,this.heightWidget]){
            if(!widget?.options)continue;
            if(widget.options.step2!==divisor)widget.options.step2=divisor;
            if(widget.options.step!==divisor*10)widget.options.step=divisor*10;
        }
    },

    resolveRequest(action,options={}){
        const current=options.current??this.currentResolution();
        const intent=options.intent??this.getResolutionIntent(current);
        const divisor=options.divisor??this.getResolutionGrid(options.latent??this.latentTypeWidget?.value);
        if(!intent)return {error:"Invalid saved resolution intent"};
        const {lock,target}=intent;
        if(lock==="width"&&target!==current[0]||lock==="height"&&target!==current[1]||
            lock==="all"&&(target[0]!==current[0]||target[1]!==current[1]))
            return {error:"Current dimensions conflict with a fixed resolution lock"};
        if(options.native&&["width","height"].includes(action.kind)&&isInputConnected(this.node,findInputIndex(this.node,action.kind)))
            return {error:"Disconnect the linked input to edit this dimension"};
        if(["width","height"].includes(action.kind)&&!["ratio","mp"].includes(lock)){
            const raw=requestedPair(intent,current);
            action={...action,other:action.other??raw[action.kind==="width"?1:0]};
        }
        if(action.kind==="area"&&!action.ratio)action={...action,ratio:current[0]/current[1]};
        if(action.kind==="ratio"&&action.edge==null)action={...action,edge:Math.max(...current)};
        const skipped=[];
        const pair=resolveSize({current,lock,target,divisor,action,skipped});
        const error=lock==="none"?"Size does not fit the "+divisor+" px grid":
            lock==="all"?"Unfreeze size first":"Unlock "+(lock==="mp"?"MP":lock)+" or choose another size";
        return {intent,request:action,pair,skipped,error:pair?null:error};
    },

    // Every base-size commit uses this resolver. Widget values are the
    // current preview, and the declared intent preserves the original
    // request for native execution on a potentially different MODEL grid.
    commitResolution(action,options={}){
        const token=performanceDiagnostics.start("setDimensions");
        try{
            if(this._disposed||(!options.native&&this.hasLinkedParameter?.()))return false;
            if(!this.validateWidgets()){
                this.reportMissingDimensionWidgets("commitResolution");
                return false;
            }
            const {pair,error,intent,request,skipped}=this.resolveRequest(action,options);
            if(!pair)return this.formatFailure?.(error)??false;
            const {lock,target}=intent,current=options.current??this.currentResolution();
            action=request;
            if(options.expected&&(pair[0]!==options.expected[0]||pair[1]!==options.expected[1]))
                return this.formatFailure?.("Automation result does not match the native sizing contract")??false;
            const [width,height]=pair,p=this.node.properties;
            // Swap is an operation, not a replay command: serialize its
            // resolved nominal pair, otherwise execution would swap again.
            const committedAction=action.kind==="swap"?pairAction(current[1],current[0]):action;
            // Reprojection preserves the free request. A new edit supersedes it.
            const free=options.intent?.free;
            const serialized=JSON.stringify({v:1,lock,target,action:committedAction,free});
            const apply=()=>{
                this.cancelBackendCalculation?.();
                if(options.latent!==undefined&&this.latentTypeWidget)this.latentTypeWidget.value=options.latent;
                const selected=p.selectedPreset;
                if(width!==p.valueX||height!==p.valueY)p.selectedPreset=null;
                p.valueX=width;p.valueY=height;
                this.widthWidget.value=width;this.heightWidget.value=height;
                if(this.resolutionIntentWidget)this.resolutionIntentWidget.value=serialized;
                // Reprojection on another latent grid must keep a preset whose
                // nominal intent still matches. Other edits invalidate its identity.
                this.reconcileExactPreset?.(selected);
                this.formatNotice=skipped.length?{image:true,skipped}:null;
                this.endAutomatedOrigin?.();
                this.syncNativeResolutionStep();
                if(options.updateBackend!==false)this.updateRescaleValue?.();
                if(options.updateCanvas!==false)this.requestCanvasUpdate?.();
                return true;
            };
            return options.native||this.formatDrag||!this.withWorkspaceChange?apply():this.withWorkspaceChange(apply);
        }finally{performanceDiagnostics.end(token);}
    },

    setDimensions(width,height,options={}){
        // Detection candidates may be larger than the native allocation bound;
        // the common resolver owns their projection. Non-positive explicit
        // edits are invalid, not silently turned into a different request.
        return this.commitResolution({kind:options.actionKind??(options.preserveDetected?"detect":"pair"),
            width:Number(width),height:Number(height)},options);
    },

    toggleResolutionLock(axis){
        if(this._disposed||this.hasLinkedParameter?.()||!this.resolutionIntentWidget)return false;
        const current=this.currentResolution(),intent=this.getResolutionIntent(current);
        if(!intent)return false;
        const lock=nextLock(intent.lock,axis);
        if(!lock||lock===intent.lock)return false;
        const state=this.getFormatState(),target=captureLock(lock,current,this.getResolutionGrid(),
            intent.lock,state.ratio,state.targetMP*1e6);
        this.cancelBackendCalculation?.();
        // A constraint must preserve the displayed pair. Keep the original
        // request across incompatible locks until a real size edit replaces it.
        const divisor=this.getResolutionGrid();
        const original=intent.free??intent.action;
        const fits=(action,mode,value)=>resolveSize({current,divisor,lock:mode,target:value,action})
            ?.every((n,i)=>n===current[i]);
        const raw=requestedPair(intent,current);
        const nominal=raw.map((v,i)=>nearestGrid(v,divisor)===current[i]?v:current[i]);
        if(lock==="width"||lock==="all")nominal[0]=current[0];
        if(lock==="height"||lock==="all")nominal[1]=current[1];
        const action=fits(original,lock,target)?original:pairAction(...nominal);
        const free=lock!=="none"&&action!==original&&fits(original,"none",null)?original:undefined;
        this.resolutionIntentWidget.value=JSON.stringify({v:1,lock,target,action,free});
        this.formatNotice=null;
        this.endAutomatedOrigin?.();
        this.syncNativeResolutionStep();
        this.requestCanvasUpdate?.(true);
        return true;
    },

    updateCanvasFromWidgets(options = {}) {
        const diagnosticsToken = performanceDiagnostics.start("updateCanvasFromWidgets");
        try {
            if (!this.validateWidgets()) {
                this.reportMissingDimensionWidgets('updateCanvasFromWidgets');
                return;
            }

            const node = this.node;
            const props = node.properties;
            props.valueX = this.widthWidget.value;
            props.valueY = this.heightWidget.value;
            if (options.updateBackend !== false) {
                this.updateRescaleValue();
            }
            this.requestCanvasUpdate();
        } finally {
            performanceDiagnostics.end(diagnosticsToken);
        }
    }
};
