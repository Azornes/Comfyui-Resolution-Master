import { SCALING_LIMITS, normalizeScalingSetting } from "../calculations/calculation_settings.js";
import { readResolutionIntent, legacyLockMode, captureLock, pairAction } from "../canvas/resolution_math.js";
import { findInputIndex, isInputConnected } from "./graph_inputs.js";
import { REFERENCE_WIDTH, REFERENCE_MIN_WIDTH } from "../drawing/reference_layout.js";
import { installWorkspaceWidget } from "./workspace_widget.js";
import { DEFAULT_NODE_PROPERTIES } from "./default_node_properties.js";
import { createModuleLogger } from "../log_system/log_funcs.js";

const log = createModuleLogger("resolution_master_node_lifecycle");
const RESOLUTION_MASTER_AUX_ID = "Azornes/Comfyui-Resolution-Master";
const OUTPUT_NAMES = ["width","height","rescale_factor","batch_size","latent"];
const SETTINGS = Object.freeze({
    autoFitOnChange:"auto_fit_on_change",autoResizeOnChange:"auto_resize_on_change",
    upscaleValue:"upscale_value",targetResolution:"target_resolution",
    targetMegapixels:"target_megapixels",autoDetectPresetsJSON:"auto_detect_presets_json"
});
// Positional workflows through workspace version 1 used this exact native
// widget order. Map once by name before reading the restored widget state.
const LEGACY_WIDGETS = ["mode","latent_type","width","height","auto_detect","auto_detect_source","auto_detect_width","auto_detect_height","auto_fit_on_change","auto_resize_on_change","auto_snap_on_change","smart_fit","use_custom_calc","preserve_scaling_ratio","selected_category","snap_value","upscale_value","target_resolution","target_megapixels","auto_detect_presets_json","rescale_mode","rescale_value","batch_size","preserve_scaling_snap","resolution_intent"];
const RETIRED_WIDGETS = new Set(["auto_snap_on_change","smart_fit","use_custom_calc","preserve_scaling_ratio","selected_category","snap_value","preserve_scaling_snap"]);


function chain(node,name,callback) {
    const previous = node[name];
    node[name] = function(...args) {
        const result = previous?.apply(this,args);
        callback(...args);
        return result;
    };
}

export const nodeLifecycleMethods = {
    initializeProperties() {
        this.node.properties ??= {};
        const p=this.node.properties;
        for (const [key,value] of Object.entries(DEFAULT_NODE_PROPERTIES)) {
            this.node.properties[key] ??= value;
        }
        this.node.properties.section_extraControls_collapsed = this.node.properties.section_extraControls_collapsed === true;
        this.ensureCanonicalPackageMetadata();
    },
    ensureCanonicalPackageMetadata(serializedNode = null) {
        const apply = p => { if (p && !p.cnr_id) p.aux_id=RESOLUTION_MASTER_AUX_ID; };
        apply(this.node.properties);
        if (serializedNode) apply(serializedNode.properties ??= {});
    },
    getWorkspaceSize() {
        return this._workspaceSize ?? this.node.size;
    },
    isCompactWorkspace() { return this.node.properties.section_extraControls_collapsed === true; },
    calculateNeededHeight(width = this.getWorkspaceSize()[0]) {
        const p=this.node.properties;
        if (p.mode === "Manual Sliders") return 145;
        // Initial host estimate only; the DOM widget measures its intrinsic content.
        return this.isCompactWorkspace()?474:734;
    },
    bindBackendWidgets() {
        const widget = name => this.node.widgets?.find(w=>w.name===name);
        this.widthWidget=widget("width");
        this.heightWidget=widget("height");
        this.modeWidget=widget("mode");
        this.latentTypeWidget=widget("latent_type");
        this.resolutionIntentWidget=widget("resolution_intent");
        if(this.resolutionIntentWidget)this.resolutionIntentWidget.hidden=true;
        this.autoDetectWidget=widget("auto_detect");
        this.autoDetectSourceWidget=widget("auto_detect_source");
        this.autoDetectWidthWidget=widget("auto_detect_width");
        this.autoDetectHeightWidget=widget("auto_detect_height");
        this.rescaleModeWidget=widget("rescale_mode");
        this.rescaleValueWidget=widget("rescale_value");
        this.batchSizeWidget=widget("batch_size");
        this.backendFallbackWidgets=Object.fromEntries(Object.entries(SETTINGS).map(([key,name])=>[key,widget(name)]));
        // Classic and Vue both notify the native widget callback on changed
        // values; Vue does not reliably emit onWidgetChanged. Configure and
        // our projection assign widget.value directly, not this callback.
        this._nativeCommitCallbacks ??= new WeakMap();
        for(const [w,key] of [[this.widthWidget,"valueX"],[this.heightWidget,"valueY"],[this.latentTypeWidget,null]]){
            if(!w||this._nativeCommitCallbacks.get(w)===w.callback&&this._nativeCommitCallbacks.has(w))continue;
            const previous=w.callback,controller=this;
            const callback=function(value,...args){
                const result=previous?.call(this,value,...args);
                const p=controller.node.properties;
                if(!controller._disposed&&controller.resolutionIntentWidget&&key&&Number.isSafeInteger(value)&&value!==p[key]){
                    const current=[p.valueX,p.valueY];
                    const axis=key==="valueX"?"width":"height";
                    // The native callback receives the original input even if
                    // the host already rounded its widget's displayed value.
                    const divisor=w.options?.step2??controller.getResolutionGrid();
                    if(!controller.commitResolution({kind:axis,value},{current,divisor,native:true})){
                        controller.widthWidget.value=current[0];controller.heightWidget.value=current[1];
                    }
                }else if(!controller._disposed&&!key){
                    if(controller.resolutionIntentWidget){
                        // Native combo has already changed. Resolve on that
                        // selected grid, or leave explicit conflict for native
                        // execution; never silently change a fixed axis.
                        const intent=controller.getResolutionIntent();
                        if(intent)controller.commitResolution(intent.action,{intent,native:true,divisor:controller.getResolutionGrid(value)});
                    }
                    controller.endAutomatedOrigin?.();
                    controller.syncNativeResolutionStep?.();
                    controller.requestCanvasUpdate?.(true);
                }else if(!controller._disposed&&p.autoDetectSource==="frontend-automated"&&
                    key&&Number.isSafeInteger(value)&&value!==p[key]){
                    controller.endAutomatedOrigin?.();
                    controller.restoreWidgetState();
                    controller.requestCanvasUpdate?.(true);
                }
                return result;
            };
            this._nativeCommitCallbacks.set(w,callback);
            w.callback=callback;
        }
    },
    endOriginForDimensionLinks() {
        if(["width","height"].some(name=>isInputConnected(this.node,findInputIndex(this.node,name))))
            this.endAutomatedOrigin?.();
    },
    // Never reposition or suppress actual host sockets. Repair names erased
    // by older releases, leaving correctly named slots and all links intact.
    restoreNativeSlotNames() {
        for (const [index,slot] of (this.node.outputs??[]).entries()) {
            if (!slot.name && OUTPUT_NAMES[index]) slot.name=OUTPUT_NAMES[index];
            if (slot.label===" ") delete slot.label;
            if (slot.localized_name==="") delete slot.localized_name;
            // Old Resolution Master stored custom absolute output positions.
            if (slot.pos != null) delete slot.pos;
        }
        for (const slot of this.node.inputs??[]) {
            if (slot.name==="input_image"||slot.name==="model") {
                if (slot.pos != null) delete slot.pos;
                if (slot.label===" ") delete slot.label;
                if (slot.localized_name===" ") delete slot.localized_name;
                if (slot.displayName===" ") delete slot.displayName;
                slot.hidden=false;
            }
        }
    },
    hasLinkedParameter() {
        return (this.node.inputs??[]).some((slot,index)=>
            slot.name!=="input_image" && slot.name!=="model" &&
            slot.type!=="IMAGE" && isInputConnected(this.node,index));
    },
    isWorkspaceActive() {
        return !this._disposed && Boolean(this.workspaceSurface) &&
            this.workspaceSurface.available !== false && !this.hasLinkedParameter();
    },
    syncNativeWidgetVisibility() {
        if (!this.workspaceSurface) return;
        // A linked schema parameter is resolved by the backend, not by this
        // preview. Fall back to native schema widgets rather than showing or
        // editing values that might not match the execution graph.
        const linked=!this.isWorkspaceActive();
        const custom=this.workspaceSurface.widget;
        const changed=Boolean(custom.hidden)!==linked;
        if (changed) custom.hidden=linked;
        const owned=[this.widthWidget,this.heightWidget,this.modeWidget,this.latentTypeWidget,
            this.autoDetectWidget,this.autoDetectSourceWidget,this.autoDetectWidthWidget,this.autoDetectHeightWidget,
            this.rescaleModeWidget,this.rescaleValueWidget,this.batchSizeWidget,...Object.values(this.backendFallbackWidgets??{})];
        for(const widget of owned) {
            if(widget && widget.hidden!==!linked)widget.hidden=!linked;
        }
        if(linked) {
            this.workspaceSurface.cancelGesture?.();
            this.finishFormatDrag?.();
            this.stopAutoDetect?.({cancelAll:true});
            this.closeHelpDialog?.();
            this.closeWorkspaceStatus?.();
            this.searchableDropdown?.hide?.();
            this.customValueDialogManager?.closeCustomInputDialog?.();
            this.presetManagerDialog?.hide?.();
        } else if(this.node.properties.autoDetect && this.node.graph) {
            this.startAutoDetect?.();
        } else {
            this.stopAutoDetect?.();
        }
        if(changed&&!linked)this.resizeWorkspace(true,true);
    },
    restoreWidgetState() {
        const p=this.node.properties;
        const detectionToggled=this.autoDetectWidget && Boolean(this.autoDetectWidget.value)!==Boolean(p.autoDetect);
        this.cancelBackendCalculation?.({preserveDetection:Boolean(detectionToggled)});
        const linked = this.hasLinkedParameter?.();
        for(const [key,widget] of Object.entries(this.backendFallbackWidgets??{})){
            if (!widget) continue;
            if (!linked && Object.hasOwn(SCALING_LIMITS,key)) {
                const value = normalizeScalingSetting(key, widget.value ?? p[key]);
                p[key] = value;
                if (widget.value !== value) widget.value = value;
            } else if (widget.value != null) p[key]=widget.value;
        }
        if(this.modeWidget?.value!=null)p.mode=this.modeWidget.value;
        if(this.autoDetectWidget)p.autoDetect=Boolean(this.autoDetectWidget.value);
        if(this.rescaleModeWidget?.value!=null)p.rescaleMode=this.rescaleModeWidget.value;
        if(this.rescaleValueWidget?.value!=null)p.rescaleValue=this.rescaleValueWidget.value;
        if(this.batchSizeWidget?.value!=null)p.batch_size=this.batchSizeWidget.value;
        const w=this.widthWidget?.value??p.valueX,h=this.heightWidget?.value??p.valueY;
        const selected=p.selectedPreset;
        if(w!==p.valueX||h!==p.valueY)p.selectedPreset=null;
        p.valueX=w;p.valueY=h;
        this.reconcileExactPreset?.(selected);
        this.syncNativeResolutionStep?.();
        // Old saved slider limits are migrated to the new supported range.
        if(p.megapixels_slider_min===.5&&p.megapixels_slider_max===6){p.megapixels_slider_min=.1;p.megapixels_slider_max=30;}
        if(this.autoDetectSourceWidget?.value!=null)p.autoDetectSource=this.autoDetectSourceWidget.value;
        if(this.autoDetectWidthWidget?.value!=null)p.autoDetectWidth=this.autoDetectWidthWidget.value;
        if(this.autoDetectHeightWidget?.value!=null)p.autoDetectHeight=this.autoDetectHeightWidget.value;
    },
    restoreLegacyResolutionWidgets(data){
        const p=this.node.properties;
        if(!data||Number(data.properties?.resolutionMasterWorkspaceVersion)>=2)return;
        const values=data.widgets_values_named;
        const positional=data.widgets_values;
        const old=values&&typeof values==="object"?values:
            Array.isArray(positional)&&positional.length>=23?
                Object.fromEntries(LEGACY_WIDGETS.slice(0,positional.length).map((name,i)=>[name,positional[i]])):null;
        if(old){
            for(const w of this.node.widgets??[]){
                if(!RETIRED_WIDGETS.has(w.name)&&Object.hasOwn(old,w.name))w.value=old[w.name];
            }
            if(this.resolutionIntentWidget&&!Object.hasOwn(old,"resolution_intent"))this.resolutionIntentWidget.value="";
        }
        // Native slot removal maintains link indices for the surviving slots.
        for(let i=(this.node.inputs?.length??0)-1;i>=0;i--)
            if(RETIRED_WIDGETS.has(this.node.inputs[i].name))this.node.removeInput?.(i);
        if(!p.selectedPresetGroup)p.selectedPresetGroup=p.selectedCategory??old?.selected_category??"";
        if(p.smartFit||p.useCustomCalc||p.autoSnapOnChange||p.preserveScalingRatio||p.preserveScalingSnap||p.baseAlignment)
            this.formatNotice={short:"Workflow migrated",detail:"Legacy model, alignment and scaling preferences were retired; resolution locks now govern sizing."};
        for(const key of ["action_slider_snap_min","action_slider_snap_max","action_slider_snap_step","snapValue","preserveScalingRatio","preserveScalingSnap","autoSnapOnChange","smartFit","useCustomCalc","showCalcInfo","selectedCategory","dropdown_category_expanded","manual_slider_min_w","manual_slider_min_h","manual_slider_step_w","manual_slider_step_h","base_mp_min","base_mp_max","base_mp_step"])delete p[key];
    },
    restoreResolutionIntent(data=null){
        const widget=this.resolutionIntentWidget;
        if(!widget)return;
        const p=this.node.properties,current=[this.widthWidget.value,this.heightWidget.value];
        // Old workflows had explicit action-specific locks. Only their
        // persisted flags are migration input, never a second live state.
        // Old positional arrays were mapped by name before this hook.
        // On configure, an absent native field must not inherit the value
        // initialized in setupNode or a previously configured workflow.
        const named=data?.widgets_values_named;
        const index=this.node.widgets.filter(w=>w.serialize!==false).indexOf(widget);
        const missing=data&&(named? !Object.hasOwn(named,"resolution_intent"):
            Array.isArray(data.widgets_values)&&index>=data.widgets_values.length);
        if(missing||!widget.value){
            const lock=legacyLockMode(p),d=this.getResolutionGrid?.()??8;
            const target=captureLock(lock,current,d,"none",
                p.aspectLockRatio??p.formatRatio,p.baseTargetMegapixels*1e6);
            widget.value=JSON.stringify({v:1,lock,target,action:pairAction(...current)});
            if(lock!=="none"){
                const legacy=this.formatNotice?.short==="Workflow migrated"?this.formatNotice.detail+" ":"";
                this.formatNotice={short:"Workflow migrated",detail:legacy+"Migrated "+lock+" lock now applies to all sizing operations."+
                    (p.megapixelLock===true&&p.aspectLock===true?" MP takes precedence over the former numeric ratio lock.":"")};
            }
        }else if(!readResolutionIntent(widget.value,current)){
            this.formatNotice={short:"Invalid saved resolution",detail:"Invalid saved resolution intent"};
        }
        for(const key of ["formatRatio","formatLongEdge","formatSizing","baseAlignment","baseTargetMegapixels","megapixelLock","aspectLock","aspectLockRatio"])delete p[key];
        this.syncNativeResolutionStep?.();
    },
    resizeWorkspace(fit = false, restoreExpanded = false) {
        if(!this.workspaceSurface||this._disposed)return;
        if (fit && this.isWorkspaceActive()) {
            const node=this.node;
            const width=Math.max(REFERENCE_MIN_WIDTH,Number(node.size?.[0])||REFERENCE_WIDTH);
            const measured=node.computeSize?.();
            const remembered=restoreExpanded&&!this.isCompactWorkspace()&&node.properties.mode!=="Manual Sliders"?Number(node.properties.workspaceExpandedHeight):0;
            const height=Math.max(this.calculateNeededHeight(width),Number(measured?.[1])||0,Number.isFinite(remembered)?remembered:0);
            node.setSize?.([width,height]);
            node.updateArea?.();
        }
        this.workspaceSurface.requestDraw?.();
        this.requestCanvasUpdate?.(true);
    },
    setWorkspaceMode(mode) {
        const modes=["Manual","Manual Sliders","Common Resolutions","Aspect Ratios"];
        if(!modes.includes(mode))return;
        if(mode!==this.node.properties.mode || (this.modeWidget && mode!==this.modeWidget.value)){
            this.workspaceSurface?.cancelGesture?.();
            this.finishFormatDrag?.();
        }
        this.node.properties.mode=mode;
        if(this.modeWidget)this.modeWidget.value=mode;
        this.resizeWorkspace(true);
    },
    withWorkspaceChange(action) {
        if(this._changingWorkspace)return action();
        const graph=this.node.graph;
        // Frontend 1.61 tracks the canvas before/after events, while legacy
        // integrations listen to graph callbacks. Follow the host's own
        // convertToSubgraph transaction pattern, with a balanced finally.
        const transaction=typeof graph?.beforeChange==="function"&&typeof graph?.afterChange==="function";
        const canvas=this.app?.canvas;
        const visible=canvas&&(canvas.graph===graph||canvas.subgraph===graph);
        const events=visible&&typeof canvas.emitBeforeChange==="function"&&typeof canvas.emitAfterChange==="function";
        if(transaction)graph.beforeChange(this.node);
        this._changingWorkspace=true;
        try{
            if(events)canvas.emitBeforeChange();
            try{return action();}finally{if(events)canvas.emitAfterChange();}
        }finally{this._changingWorkspace=false;if(transaction)graph.afterChange(this.node);}
    },
    refreshWorkspaceView({restoreExpanded=false}={}) {
        this.workspaceSurface?.cancelGesture?.();
        this.finishFormatDrag?.();
        this.closeWorkspaceStatus?.();
        this.searchableDropdown?.hide?.();
        this.customValueDialogManager?.closeCustomInputDialog?.();
        this.resizeWorkspace(true,restoreExpanded);
    },
    setFocusMode(compact,{record=true}={}) {
        const p=this.node.properties,value=Boolean(compact);
        if(value===this.isCompactWorkspace())return false;
        const change=()=>{
            if(value&&p.mode!=="Manual Sliders"&&!this.hasLinkedParameter()){
                const h=Number(this.node.size?.[1]);
                if(Number.isFinite(h)&&h>0)p.workspaceExpandedHeight=h;
            }
            p.section_extraControls_collapsed=value;
            this.refreshWorkspaceView({restoreExpanded:!value});
            return true;
        };
        return record?this.withWorkspaceChange(change):change();
    },
    handleNativePropertyChange(property) {
        if(Object.hasOwn(SCALING_LIMITS,property)) {
            if(!this.imageInFlight?.())this.cancelBackendCalculation?.();
            this.commitScalingSetting(property,this.node.properties[property]);
        } else if(property==="mode") this.setWorkspaceMode(this.node.properties.mode);
        else if(property==="section_extraControls_collapsed"){
            // Native property editor already assigned the persisted value.
            // Reflow without creating a second history transaction.
            this.node.properties.section_extraControls_collapsed=this.isCompactWorkspace();
            this.refreshWorkspaceView({restoreExpanded:!this.isCompactWorkspace()});
        }else this.requestCanvasUpdate?.(true);
    },
    setupNode() {
        const node=this.node;
        node.resolutionMaster=this;
        this.bindBackendWidgets();
        this.restoreNativeSlotNames();
        // Initialize visible preset data for a new node; restored values are read in onConfigure.
        this.syncBackendFallbackWidgets?.();
        this.restoreWidgetState();
        this.restoreResolutionIntent();
        this.workspaceSurface=installWorkspaceWidget(this);
        if(this.workspaceSurface) {
            this.syncNativeWidgetVisibility();
            this.resizeWorkspace(true);
        } else {
            log.warn("Native DOM widget unavailable; retaining ComfyUI schema widgets.");
        }

        chain(node,"onAdded",()=>{
            this._disposed=false;
            this.workspaceSurface?.resume();
            this.syncNativeWidgetVisibility();
            this.requestCanvasUpdate?.(true);
        });
        chain(node,"onConfigure",data=>{
            this.formatNotice=null;
            this.latentExecutionFeedback=null;
            this.presetManagerDialog?.hide();
            this.workspaceSurface?.cancelGesture?.();
            this.finishFormatDrag?.();
            const legacyMode=!data?.properties?.resolutionMasterWorkspaceVersion && data?.properties?.mode;
            this.initializeProperties();
            this.bindBackendWidgets();
            this.restoreNativeSlotNames();
            this.restoreLegacyResolutionWidgets(data);
            // The host has restored native widget values before this hook.
            this.customPresetsManager?.loadCustomPresets();
            this.restoreWidgetState();
            this.restoreResolutionIntent(data);
            this.endOriginForDimensionLinks();
            if(["Manual","Manual Sliders","Common Resolutions","Aspect Ratios"].includes(legacyMode)) {
                node.properties.mode=legacyMode;
                if(this.modeWidget)this.modeWidget.value=legacyMode;
            }
            node.properties.resolutionMasterWorkspaceVersion=2;
            if(!this.hasLinkedParameter())this.syncBackendFallbackWidgets?.();
            if(!this.hasLinkedParameter())this.updateRescaleValue?.();
            this.prepareAutoDetectWorkflowRestore?.();
            this.syncNativeWidgetVisibility();
            this.requestCanvasUpdate?.(true);
        });
        chain(node,"onConnectionsChange",()=>{
            if(this.latentExecutionFeedback)this.latentExecutionFeedback={root:this.latentExecutionFeedback.root,phase:"stale"};
            this.syncNativeResolutionStep?.();
            this.endOriginForDimensionLinks();
            this.syncNativeWidgetVisibility();
            this.requestCanvasUpdate?.(true);
        });
        chain(node,"onWidgetChanged",()=>{
            const previousMode=node.properties.mode;
            this.restoreWidgetState();
            if(previousMode!==node.properties.mode){
                this.workspaceSurface?.cancelGesture?.();
                this.finishFormatDrag?.();
            }
            if(this.isWorkspaceActive())this.updateRescaleValue?.();
            this.syncNativeWidgetVisibility();
            this.requestCanvasUpdate?.(true);
        });
        chain(node,"onPropertyChanged",property=>this.handleNativePropertyChange(property));
        chain(node,"onResize",()=>this.workspaceSurface?.requestDraw());
        chain(node,"onSerialize",data=>{
            this.ensureCanonicalPackageMetadata(data);
            if(data?.properties)data.properties.resolutionMasterWorkspaceVersion=2;
        });
        // The DOM widget also chains onRemoved. Always clean our resources,
        // even if another extension's hook throws.
        const previous=node.onRemoved;
        node.onRemoved=(...args)=>{
            try {this.disposeWorkspace();}
            finally {previous?.apply(node,args);}
        };
        if(this.workspaceSurface)this.syncBackendFallbackWidgets?.();
    },
    disposeWorkspace() {
        if(this._disposed)return;
        this._disposed=true;
        this.latentExecutionFeedback=null;
        this.stopAutoDetect?.({cancelAll:true});
        if(this._canvasUpdateFrame!=null)globalThis.cancelAnimationFrame?.(this._canvasUpdateFrame);
        this._canvasUpdateFrame=null;
        this._pendingCanvasUpdate=false;
        this.workspaceSurface?.dispose();
        this.finishFormatDrag?.();
        this.closeHelpDialog?.();
        this.closeWorkspaceStatus?.();
        this.searchableDropdown?.hide?.();
        this.customValueDialogManager?.closeCustomInputDialog?.();
        this.presetManagerDialog?.hide?.();
    }
};
