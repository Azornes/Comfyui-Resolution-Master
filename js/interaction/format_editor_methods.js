import { formatState, solveFormat, alignmentFor, targetForRatio, normalizeTargetMP, parseRatio, FORMAT_PRESETS, TABS, ratioFromDrag } from "../canvas/format_model.js";

export const formatEditorMethods = {
    getFormatState(){
        const p=this.node.properties;
        return formatState(p,this.widthWidget?.value??p.valueX,this.heightWidget?.value??p.valueY);
    },
    applyFormat(ratio,targetMP){
        const p=this.node.properties;
        if(!Number.isFinite(ratio)||ratio<=0||!Number.isFinite(targetMP)||targetMP<=0)return false;
        const dims=solveFormat(ratio,targetMP,alignmentFor(p,this.latentTypeWidget?.value));
        if(!dims)return false;
        return this.setDimensions(dims.width,dims.height,{formatIntent:{ratio,targetMP}});
    },
    selectFormatRatio(ratio,state=this.getFormatState()){
        if(!Number.isFinite(ratio)||ratio<1/32||ratio>32)return false;
        // A click on the current pill must not round an existing exact-size preset.
        if(Math.abs(ratio/state.ratio-1)<1e-8)return true;
        return this.applyFormat(ratio,targetForRatio(state,ratio));
    },
    setBaseTargetMP(value){
        const target=normalizeTargetMP(value);
        return target!==null&&this.applyFormat(this.getFormatState().ratio,target);
    },
    toggleMegapixelLock(){
        if(this.hasLinkedParameter?.())return;
        const p=this.node.properties,s=this.getFormatState();
        p.megapixelLock=!p.megapixelLock;
        // Capture existing requested target, not its rounded actual result.
        p.baseTargetMegapixels=s.targetMP;
        this.requestCanvasUpdate(true);
    },
    swapFormat(){
        const s=this.getFormatState();
        return this.setDimensions(s.height,s.width,{formatIntent:{ratio:1/s.ratio,targetMP:s.targetMP}});
    },
    showCustomRatio(e){
        this.searchableDropdown.show(FORMAT_PRESETS.map(String),{
            event:e,title:"Aspect ratio (W:H)",allowCustomValues:true,
            callback:value=>{const ratio=parseRatio(value);if(ratio!==null)this.selectFormatRatio(ratio);}
        });
    },
    selectWorkspaceTab(tab){
        if(!TABS.includes(tab))return;
        this.activeFormatTab=tab;
        // Only permanent controls remain active until the next rendering pass.
        for(const [key,rect] of Object.entries(this.controls??{}))if(rect.tab)delete this.controls[key];
        this.sliderKnobAreas={};
        this.hoverElement=null;
        this.activeDrag=false;
        this.formatDrag=null;
        this.requestCanvasUpdate(true);
    },
    beginFormatDrag(axis){
        if(!this.formatGeometry)return false;
        this.activeDrag="format";
        this.formatDrag={axis,frame:{...this.formatGeometry.frame},plot:{...this.formatGeometry.plot},state:this.getFormatState()};
        return true;
    },
    moveFormatDrag(x,y){
        const drag=this.formatDrag;
        if(!drag)return;
        const ratio=ratioFromDrag(drag.axis,drag.frame,drag.plot,x,y);
        // Use the initial budget/long edge throughout one gesture; no rounding drift.
        if(Math.abs(ratio/this.getFormatState().ratio-1)>1e-8)this.applyFormat(ratio,targetForRatio(drag.state,ratio));
    }
};
