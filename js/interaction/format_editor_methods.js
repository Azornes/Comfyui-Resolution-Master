import { formatState, normalizeTargetMP, parseRatio, FORMAT_PRESETS, TABS, ratioFromGesture } from "../canvas/format_model.js";

export const formatEditorMethods = {
    getFormatState(){
        const current=this.currentResolution();
        return formatState(this.getResolutionIntent(current),...current);
    },
    formatFailure(message){
        this.formatNotice={short:"Target rejected",detail:message};this.requestCanvasUpdate(true);return false;
    },
    selectFormatRatio(ratio,state=this.getFormatState(),edge=Math.max(state.width,state.height)){
        if(!Number.isFinite(ratio)||ratio<1/32||ratio>32)return this.formatFailure("Aspect ratio must be between 1:32 and 32:1");
        if(state.ratioLocked)return this.formatFailure("Aspect ratio is locked");
        if(Math.abs(ratio/state.ratio-1)<1e-8){this.formatNotice=null;this.requestCanvasUpdate(true);return true;}
        return this.commitResolution({kind:"ratio",value:ratio,edge});
    },
    setBaseTargetMP(value){
        const target=normalizeTargetMP(value);
        if(target===null)return false;
        return this.commitResolution({kind:"area",value:target*1e6,ratio:this.getFormatState().ratio});
    },
    changeLatentFormat(value){
        if(!["latent_4x8","latent_128x16","latent_auto"].includes(value)||!this.latentTypeWidget||this.hasLinkedParameter?.())return false;
        if(value===this.latentTypeWidget.value)return true;
        const intent=this.getResolutionIntent();
        return Boolean(intent)&&this.commitResolution(intent.action,{intent,latent:value,divisor:this.getResolutionGrid(value)});
    },
    toggleMegapixelLock(){return this.toggleResolutionLock("mp");},
    swapFormat(){return this.commitResolution({kind:"swap"});},
    showCustomRatio(e){
        if(this.getFormatState().ratioLocked)return;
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
        if(this._disposed||this.hasLinkedParameter?.()||!this.formatGeometry||this.formatDrag||this.getFormatState().ratioLocked)return false;
        const {plot}=this.formatGeometry;
        if(side!==1&&side!==-1)return false;
        const state=this.getFormatState();
        this.formatDrag={axis,plot:{...plot},state,intent:this.getResolutionIntent(),edge:Math.max(state.width,state.height),x,y,side,moved:false};
        return true;
    },
    finishFormatDrag(){
        if(!this.formatDrag)return false;
        this.formatDrag=null;
        return true;
    },
    moveFormatDrag(x,y,snap=false){
        const drag=this.formatDrag;
        if(!drag||this._disposed||this.hasLinkedParameter?.()||this.getFormatState().ratioLocked)return;
        const delta=drag.axis==="x"?x-drag.x:y-drag.y;
        if(!drag.moved&&Math.abs(delta)<2)return;
        drag.moved=true;
        const {plot,state,side}=drag;
        if(Math.abs(delta)<0.5){
            // Return to the original intent, not the last rounded result.
            this.commitResolution(drag.intent.action,{intent:drag.intent,current:[state.width,state.height]});
            return;
        }
        const ratio=ratioFromGesture(state.ratio,drag.axis,side*delta,drag.axis==="x"?plot.w:plot.h,snap);
        if(Math.abs(ratio/this.getFormatState().ratio-1)>1e-8)this.selectFormatRatio(ratio,state,drag.edge);
    }
};
