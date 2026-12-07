import { getModelInfoFeedback } from "../calculations/model_profiles.js";
import { SCALING_LIMITS, normalizeScalingSetting } from "../calculations/calculation_settings.js";
import { dimensionIntent } from "../canvas/format_model.js";
import { isInputConnected } from "./graph_inputs.js";
import { REFERENCE_WIDTH, REFERENCE_MIN_WIDTH } from "../drawing/reference_layout.js";
import { installWorkspaceWidget } from "./workspace_widget.js";
import { DEFAULT_NODE_PROPERTIES } from "./default_node_properties.js";
import { createModuleLogger } from "../log_system/log_funcs.js";

const log = createModuleLogger("resolution_master_node_lifecycle");
const RESOLUTION_MASTER_AUX_ID = "Azornes/Comfyui-Resolution-Master";
const OUTPUT_NAMES = ["width","height","rescale_factor","batch_size","latent"];
const SETTINGS = Object.freeze({
    autoFitOnChange:"auto_fit_on_change",autoResizeOnChange:"auto_resize_on_change",
    autoSnapOnChange:"auto_snap_on_change",smartFit:"smart_fit",useCustomCalc:"use_custom_calc",
    preserveScalingRatio:"preserve_scaling_ratio",preserveScalingSnap:"preserve_scaling_snap",
    selectedCategory:"selected_category",snapValue:"snap_value",upscaleValue:"upscale_value",
    targetResolution:"target_resolution",targetMegapixels:"target_megapixels",autoDetectPresetsJSON:"auto_detect_presets_json"
});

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
        if(p.formatSizing==null&&Number.isFinite(p.formatRatio)&&p.formatRatio>0&&Number.isFinite(p.baseTargetMegapixels)&&p.baseTargetMegapixels>0&&p.valueX>0&&p.valueY>0){
            p.formatSizing=Math.abs(p.formatRatio/(p.valueX/p.valueY)-1)>1e-8||Math.abs(p.baseTargetMegapixels/(p.valueX*p.valueY/1e6)-1)>1e-8?"target":"exact";
        }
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
    getCalcInfo() {
        return getModelInfoFeedback(this.node.properties.selectedCategory,{width:this.widthWidget?.value,height:this.heightWidget?.value});
    },
    bindBackendWidgets() {
        const widget = name => this.node.widgets?.find(w=>w.name===name);
        this.widthWidget=widget("width");
        this.heightWidget=widget("height");
        this.modeWidget=widget("mode");
        this.latentTypeWidget=widget("latent_type");
        this.autoDetectWidget=widget("auto_detect");
        this.autoDetectSourceWidget=widget("auto_detect_source");
        this.autoDetectWidthWidget=widget("auto_detect_width");
        this.autoDetectHeightWidget=widget("auto_detect_height");
        this.rescaleModeWidget=widget("rescale_mode");
        this.rescaleValueWidget=widget("rescale_value");
        this.batchSizeWidget=widget("batch_size");
        this.backendFallbackWidgets=Object.fromEntries(Object.entries(SETTINGS).map(([key,name])=>[key,widget(name)]));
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
            this.stopAutoDetect?.();
            this.cancelBackendCalculation?.({preserveDetection:true});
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
        dimensionIntent(p,w,h);
        this.reconcileExactPreset?.(selected);
        p.valueX=w;p.valueY=h;
        // Old saved slider limits are migrated to the new supported range.
        if(p.megapixels_slider_min===.5&&p.megapixels_slider_max===6){p.megapixels_slider_min=.1;p.megapixels_slider_max=30;}
        p.base_mp_min=.1;p.base_mp_max=30;p.base_mp_step=.1;
        if(this.autoDetectSourceWidget?.value!=null)p.autoDetectSource=this.autoDetectSourceWidget.value;
        if(this.autoDetectWidthWidget?.value!=null)p.autoDetectWidth=this.autoDetectWidthWidget.value;
        if(this.autoDetectHeightWidget?.value!=null)p.autoDetectHeight=this.autoDetectHeightWidget.value;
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
        const graph=this.node.graph;
        // Frontend 1.61 tracks the canvas before/after events, while legacy
        // integrations listen to graph callbacks. Follow the host's own
        // convertToSubgraph transaction pattern, with a balanced finally.
        const transaction=typeof graph?.beforeChange==="function"&&typeof graph?.afterChange==="function";
        const canvas=this.app?.canvas;
        const visible=canvas&&(canvas.graph===graph||canvas.subgraph===graph);
        const events=visible&&typeof canvas.emitBeforeChange==="function"&&typeof canvas.emitAfterChange==="function";
        if(transaction)graph.beforeChange(this.node);
        try{
            if(events)canvas.emitBeforeChange();
            try{return action();}finally{if(events)canvas.emitAfterChange();}
        }finally{if(transaction)graph.afterChange(this.node);}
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
            this.cancelBackendCalculation?.();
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
        // Keep extension defaults for a newly created node (notably Standard
        // profile); actual saved widget values are read in onConfigure.
        this.syncBackendFallbackWidgets?.();
        this.restoreWidgetState();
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
            this.workspaceSurface?.cancelGesture?.();
            this.finishFormatDrag?.();
            const legacyMode=!data?.properties?.resolutionMasterWorkspaceVersion && data?.properties?.mode;
            this.initializeProperties();
            this.bindBackendWidgets();
            this.restoreNativeSlotNames();
            // The host has restored native widget values before this hook.
            this.customPresetsManager?.loadCustomPresets();
            this.restoreWidgetState();
            if(["Manual","Manual Sliders","Common Resolutions","Aspect Ratios"].includes(legacyMode)) {
                node.properties.mode=legacyMode;
                if(this.modeWidget)this.modeWidget.value=legacyMode;
            }
            node.properties.resolutionMasterWorkspaceVersion=1;
            if(!this.hasLinkedParameter())this.updateRescaleValue?.();
            this.prepareAutoDetectWorkflowRestore?.();
            this.syncNativeWidgetVisibility();
            this.requestCanvasUpdate?.(true);
        });
        chain(node,"onConnectionsChange",(type)=>{
            // LiteGraph NodeSlotType.INPUT = 1. Observe effective image-link
            // topology before scheduling; output links cannot announce intent.
            if(type===1&&node.properties.autoDetect&&this.isWorkspaceActive()) {
                this.refreshLivePreviewWatcher?.(false);
            }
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
            if(data?.properties)data.properties.resolutionMasterWorkspaceVersion=1;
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
        this.stopAutoDetect?.();
        this.cancelBackendCalculation?.({preserveDetection:true});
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
