import { formatState, solveFormat, alignmentFor, targetForRatio, normalizeTargetMP, parseRatio, FORMAT_PRESETS, TABS, ratioFromGesture } from "../canvas/format_model.js";

export const formatEditorMethods = {
    getFormatState(){
        const p=this.node.properties;
        return formatState(p,this.widthWidget?.value??p.valueX,this.heightWidget?.value??p.valueY);
    },
    formatFailure(message){
        this.formatNotice=message;this.requestCanvasUpdate(true);return false;
    },
    applyFormat(ratio,targetMP,{longEdge,alignment=this.node.properties.baseAlignment??0,latent=this.latentTypeWidget?.value}={}){
        const p=this.node.properties;
        if(this._disposed||this.hasLinkedParameter?.())return false;
        const step=alignmentFor({baseAlignment:alignment},latent);
        const dims=solveFormat(ratio,targetMP,step);
        if(!dims)return this.formatFailure("Incompatible target / alignment — reduce alignment or change target");
        const oldAlignment=p.baseAlignment,oldLatent=this.latentTypeWidget?.value;
        p.baseAlignment=alignment;
        if(this.latentTypeWidget)this.latentTypeWidget.value=latent;
        this.formatNotice=null;
        if(this.setDimensions(dims.width,dims.height,{formatIntent:{ratio,targetMP,longEdge}})===false){
            p.baseAlignment=oldAlignment;if(this.latentTypeWidget)this.latentTypeWidget.value=oldLatent;return false;
        }
        return true;
    },
    selectFormatRatio(ratio,state=this.getFormatState(),edge=this.node.properties.formatLongEdge||Math.max(state.width,state.height)){
        if(!Number.isFinite(ratio)||ratio<1/32||ratio>32)return this.formatFailure("Aspect ratio must be between 1:32 and 32:1");
        if(Math.abs(ratio/state.ratio-1)<1e-8){this.formatNotice=null;this.requestCanvasUpdate(true);return true;}
        return this.applyFormat(ratio,targetForRatio(state,ratio,edge),{longEdge:state.locked?undefined:edge});
    },
    setBaseTargetMP(value){
        const target=normalizeTargetMP(value);
        return target!==null&&this.applyFormat(this.getFormatState().ratio,target);
    },
    setBaseAlignment(value){
        const p=this.node.properties,state=this.getFormatState();
        if(this.hasLinkedParameter?.())return false;
        return this.applyFormat(state.ratio,state.targetMP,{alignment:Number(value),longEdge:p.formatLongEdge});
    },
    changeLatentFormat(value){
        const p=this.node.properties,state=this.getFormatState();
        if(!this.latentTypeWidget||this.hasLinkedParameter?.())return false;
        if(p.formatSizing==="target")return this.applyFormat(state.ratio,state.targetMP,{latent:value,longEdge:p.formatLongEdge});
        // Exact presets and externally supplied dimensions retain their native contract.
        if(Math.min(state.width,state.height)<(value==="latent_128x16"?16:8))return this.formatFailure("Exact dimensions too small for selected latent format");
        if(this.latentTypeWidget.value!==value)this.cancelBackendCalculation?.();
        this.latentTypeWidget.value=value;
        if(value!=="latent_auto")this.endAutomatedOrigin?.();
        this.formatNotice=null;this.requestCanvasUpdate(true);return true;
    },
    toggleMegapixelLock(){
        if(this.hasLinkedParameter?.())return;
        const p=this.node.properties,s=this.getFormatState();
        this.cancelBackendCalculation?.();
        p.megapixelLock=!p.megapixelLock;
        p.baseTargetMegapixels=s.targetMP;
        p.formatLongEdge=Math.sqrt(s.targetMP*1e6*Math.max(s.ratio,1/s.ratio));
        this.requestCanvasUpdate(true);
    },
    swapFormat(){
        const s=this.getFormatState(),p=this.node.properties;
        this.formatNotice=null;
        return this.setDimensions(s.height,s.width,{formatIntent:{ratio:1/s.ratio,targetMP:s.targetMP,longEdge:p.formatLongEdge??Math.max(s.width,s.height)},exactIntent:p.formatSizing!=="target"});
    },
    showBaseAlignment(e){
        const p=this.node.properties;
        const autoLabel=this.latentTypeWidget?.value==="latent_auto"?"Auto (provisional 8px)":"Auto (latent)";
        const items=[autoLabel,...Array.from(new Set([8,16,32,64,128,256,512,1024,p.baseAlignment].filter(x=>x>0))).sort((a,b)=>a-b).map(String)];
        this.searchableDropdown.show(items,{event:e,title:"Base pixel alignment",callback:v=>this.setBaseAlignment(v===autoLabel?0:Number(v))});
    },
    showCustomRatio(e){
        this.searchableDropdown.show(FORMAT_PRESETS.map(String),{
            event:e,title:"Aspect ratio (W:H)",allowCustomValues:true,
            callback:value=>{const ratio=parseRatio(value);if(ratio!==null)this.selectFormatRatio(ratio);else this.formatFailure("Enter an aspect ratio between 1:32 and 32:1");}
        });
    },
    selectWorkspaceTab(tab){
        if(!TABS.includes(tab)||tab===(this.activeFormatTab||"resolution"))return;
        this.activeFormatTab=tab;
        this.workspaceSurface?.cancelGesture?.();
        this.requestCanvasUpdate(true);
    },
    beginFormatDrag(axis,x,y,side){
        if(this._disposed||this.hasLinkedParameter?.()||!this.formatGeometry||this.formatDrag)return false;
        const {plot}=this.formatGeometry;
        // A thin frame's handle hit area may cross its centerline.
        // Only the activated handle, not the click coordinates, determines direction.
        if(side!==1&&side!==-1)return false;
        this.formatDrag={axis,plot:{...plot},sizing:this.node.properties.formatSizing,state:this.getFormatState(),edge:this.node.properties.formatLongEdge||Math.max(this.getFormatState().width,this.getFormatState().height),x,y,side,moved:false};
        return true;
    },
    finishFormatDrag(){
        if(!this.formatDrag)return false;
        this.formatDrag=null;
        return true;
    },
    moveFormatDrag(x,y,snap=false){
        const drag=this.formatDrag;
        if(!drag||this._disposed||this.hasLinkedParameter?.())return;
        const delta=drag.axis==="x"?x-drag.x:y-drag.y;
        if(!drag.moved&&Math.abs(delta)<2)return;
        drag.moved=true;
        const {plot,state,side}=drag;
        if(Math.abs(delta)<0.5){
            this.setDimensions(state.width,state.height,{formatIntent:{ratio:state.ratio,targetMP:state.targetMP,longEdge:drag.edge},exactIntent:drag.sizing!=="target"});
            return;
        }
        const ratio=ratioFromGesture(state.ratio,drag.axis,side*delta,drag.axis==="x"?plot.w:plot.h,snap);
        // Fixed gesture origin prevents cumulative rounding drift.
        if(Math.abs(ratio/this.getFormatState().ratio-1)>1e-8)this.applyFormat(ratio,targetForRatio(state,ratio,drag.edge),{longEdge:state.locked?undefined:drag.edge});
    }
};
