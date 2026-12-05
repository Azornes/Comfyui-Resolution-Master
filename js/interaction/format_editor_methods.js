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
        if(!TABS.includes(tab)||tab===(this.activeFormatTab||"resolution"))return;
        this.activeFormatTab=tab;
        // Only permanent controls remain active until the next rendering pass.
        for(const [key,rect] of Object.entries(this.controls??{}))if(rect.tab)delete this.controls[key];
        this.sliderKnobAreas={};
        this.hoverElement=null;
        this.activeDrag=false;
        this.formatDrag=null;
        this.requestCanvasUpdate(true);
    },
    beginFormatDrag(axis,x,y){
        if(!this.formatGeometry)return false;
        this.activeDrag="format";
        const {frame,plot}=this.formatGeometry;
        const cx=plot.x+plot.w/2,cy=plot.y+plot.h/2;
        this.formatDrag={axis,frame:{...frame},plot:{...plot},state:this.getFormatState(),x,y,side:axis==="x"?(x>=cx?1:-1):(y>=cy?1:-1),moved:false};
        return true;
    },
    moveFormatDrag(x,y){
        const drag=this.formatDrag;
        if(!drag)return;
        const delta=drag.axis==="x"?x-drag.x:y-drag.y;
        if(!drag.moved&&Math.abs(delta)<2)return;
        drag.moved=true;
        const {plot,frame,state,side}=drag;
        if(Math.abs(delta)<0.5){
            this.setDimensions(state.width,state.height,{formatIntent:{ratio:state.ratio,targetMP:state.targetMP}});
            return;
        }
        const cx=plot.x+plot.w/2,cy=plot.y+plot.h/2;
        const px=drag.axis==="x"?cx+side*Math.max(0.5,frame.w/2+side*delta):cx;
        const py=drag.axis==="y"?cy+side*Math.max(0.5,frame.h/2+side*delta):cy;
        const ratio=ratioFromDrag(drag.axis,frame,plot,px,py);
        // Fixed gesture origin prevents cumulative rounding drift.
        if(Math.abs(ratio/this.getFormatState().ratio-1)>1e-8)this.applyFormat(ratio,targetForRatio(state,ratio));
    }
};
