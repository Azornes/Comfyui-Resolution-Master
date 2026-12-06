import { FORMAT_GROUPS, TABS, parseRatio, ratioLabel, formatFrame, ratioFromGesture, alignmentFor, mpPosition } from "../canvas/format_model.js";
import { LABELS, BOOLEAN, RADIO, SLIDER, activateControl } from "../interaction/reference_controls.js";
import { referenceStatus, workspaceFeedback } from "../drawing/reference_status.js";
import { isManualControlDisabled } from "../drawing/section_layout.js";
import { resolveCanvasTheme } from "../drawing/canvas_theme.js";
import { latentLabel } from "../drawing/reference_layout.js";

let nextId=0;
const icons={
    width:"M4 5H20V19H4Z M1 12H23 M1 12L4 9 M1 12L4 15 M23 12L20 9 M23 12L20 15",
    height:"M12 2V22 M12 2L8 6 M12 2L16 6 M12 22L8 18 M12 22L16 18",
    ratio:"M3 9V4H9 M15 4H21V9 M21 15V20H15 M9 20H3V15",
    size:"M3 4H21V20H3Z M3 16L9 10L14 15L17 12L21 16",
    output:"M14 3H21V10 M21 3L13 11 M10 21H3V14 M3 21L11 13",
    batch:"M12 3L22 8L12 13L2 8Z M2 12L12 17L22 12 M2 16L12 21L22 16",
    lock:"M7 10V7A5 5 0 0 1 17 7V10 M5 10H19V22H5Z M12 14V18",
    unlock:"M7 10V7A5 5 0 0 1 17 7 M5 10H19V22H5Z M12 14V18",
    swap:"M3 8H21L17 4 M21 16H3L7 20",
    bolt:"M14 2L4 14H11L10 22L20 10H13Z"
};
const icon=name=>'<svg class="rm-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" d="'+icons[name]+'"/></svg>';
const btn=(key,text="",extra="")=>'<button type="button" data-control="'+key+'" '+extra+'>'+text+'</button>';
const checkbox=(key,label)=>'<label class="rm-check"><input type="checkbox" data-control="'+key+'"><span>'+label+'</span></label>';
const radio=(key,label,id)=>'<label class="rm-check"><input type="radio" name="'+id+'-scale" data-control="'+key+'"><span>'+label+'</span></label>';
const range=key=>'<input type="range" data-control="'+key+'">';
const field=(key,label)=>'<label class="rm-field"><span>'+label+'</span>'+btn(key,"",'class="rm-select"')+'</label>';
// One trailing value group for every metric. Actions follow their values in normal flow.
const metric=(name,label,{edit,action,glyph}={})=>{
    const value=edit?btn(edit,"",'class="rm-value"'):'<strong data-value="'+name+'"></strong>';
    return '<div class="rm-metric">'+icon(name)
        +'<span class="rm-metric-label" title="'+label+'">'+label+'</span>'
        +'<div class="rm-metric-end">'+value
        +(action?btn(action,icon(glyph),'class="rm-metric-action"'):'')
        +'</div></div>';
};
const quick=[.1,1,2,4,8,16,20,30];
const handles=[["formatHandleX","x","right"],["formatHandleLeft","x","left"],["formatHandleY","y","top"],["formatHandleBottom","y","bottom"]];
const scaling=[["upscaleRadio","Multiplier","scaleSlider","scaleValueArea","scaleBtn","manual"],["resolutionRadio","Target resolution (16:9 equivalent)","resolutionDropdown","resolutionValueArea","resolutionBtn","resolution"],["megapixelsRadio","Target megapixels","megapixelsSlider","megapixelsValueArea","megapixelsBtn","megapixels"]];
const rules=[["autoFitBtn","autoFitCheckbox","Fit to preset"],["autoResizeBtn","autoResizeCheckbox","Resize using scaling"],["autoSnapBtn","autoSnapCheckbox","Snap to alignment"],["autoCalcBtn","customCalcCheckbox","Apply model rules"]];
const defaultPlot={x:0,y:0,w:340,h:210};
const tpl=id=>[
    '<div class="rm-upper"><div class="rm-editor"><div class="rm-toolbar">',
    btn("compactToggleBtn"),btn("liveHeaderBtn"),btn("headerLatValueArea"),btn("menuBtn","⋮"),'</div>',
    '<div class="rm-plot" title="Drag handles; hold Shift to snap to a preset. Arrow keys also adjust a focused handle."><div class="rm-frame" role="group" aria-label="Aspect ratio editor"><div data-frame aria-hidden="true"></div>',
    ...handles.map(([key,axis,side])=>'<div data-handle="'+key+'" tabindex="0" role="slider" aria-label="Adjust aspect ratio, '+side+' handle" aria-valuemin="0.03125" aria-valuemax="32"></div>'),
    '<span class="rm-ratio-label" data-value="frameRatio"></span></div></div></div>',
    '<div class="rm-metrics">',metric("width","Width",{edit:"widthValueArea"}),metric("height","Height",{edit:"heightValueArea"}),metric("ratio","Target ratio",{action:"swapBtn",glyph:"swap"}),metric("size","Size",{action:"megapixelLockBtn",glyph:"unlock"}),metric("output","Output"),metric("batch","Batch",{edit:"batchSizeValueArea"}),'</div></div>',
    '<section class="rm-formats"><div class="rm-format-heading"><strong>Aspect ratio</strong>',btn("format_1:1","1:1"),btn("formatCustomBtn","Custom"),'<span data-value="orientation"></span></div>',
    ...FORMAT_GROUPS.map(group=>'<div class="rm-format-row" aria-label="'+group.label+'"><span class="rm-orientation '+group.label.toLowerCase()+'" title="'+group.label+'"></span>'+group.ratios.map(r=>btn("format_"+r,r)).join("")+'</div>'),'</section>',
    '<div class="rm-tabs" role="tablist" aria-label="Workspace sections">',...TABS.map(tab=>btn("tab_"+tab,tab[0].toUpperCase()+tab.slice(1),'role="tab" id="'+id+'-'+tab+'" aria-controls="'+id+'-panel-'+tab+'"')),'</div>',
    '<section class="rm-mp"><div class="rm-mp-heading"><span>Target megapixels</span>',btn("baseMPValueArea"),'</div><div class="rm-quick">',...quick.map(n=>btn("baseMP_"+n,n+" MP")),'</div>',range("baseMPSlider"),'<div class="rm-ticks"><span>0.1 MP</span><span>4 MP</span><span>30 MP</span></div></section>',
    '<section class="rm-panel" data-panel="resolution" role="tabpanel" id="'+id+'-panel-resolution" aria-labelledby="'+id+'-resolution"><div class="rm-fields">',field("categoryDropdown","Model profile"),field("presetDropdown","Exact size preset"),field("baseAlignmentDropdown","Base alignment"),'</div>',checkbox("aspectLockBtn","Lock ratio for numeric width/height edits"),'</section>',
    '<section class="rm-panel" data-panel="scaling" role="tabpanel" id="'+id+'-panel-scaling" aria-labelledby="'+id+'-scaling"><span>Choose output factor independently of the base size</span>',
    ...scaling.map(([r,label,slider,value,apply,mode])=>'<div class="rm-scale-row"><div class="rm-scale-heading">'+radio(r,label,id)+'<strong data-value="preview-'+mode+'"></strong></div><div class="rm-scale-controls">'+(slider==="resolutionDropdown"?btn(slider,"",'class="rm-select"'):range(slider))+btn(value)+btn(apply,"Apply")+'</div></div>'),
    '<div class="rm-scale-settings">',checkbox("preserveScalingRatioCheckbox","Prioritize ratio"),checkbox("preserveScalingSnapCheckbox","Prioritize alignment"),btn("snapStepDropdown","",'class="rm-select"'),'</div></section>',
    '<section class="rm-panel" data-panel="automation" role="tabpanel" id="'+id+'-panel-automation" aria-labelledby="'+id+'-automation"><div class="rm-auto-heading">',checkbox("autoDetectToggle","Detect connected image"),btn("detectedInfo"),'</div><div class="rm-auto-heading"><span>Run now</span><span>Automatic</span></div>',
    ...rules.map(([run,check,label])=>'<div class="rm-rule">'+btn(run,label)+checkbox(check,"")+'</div>'),'<span>Automation replaces base dimensions and resets the MP budget.</span></section>',
    '<div class="rm-model-info" data-value="modelInfo" role="status" hidden></div>',
    '<footer class="rm-footer"><span class="rm-auto-summary">'+icon("bolt")+checkbox("compactAutoToggle","Auto")+'<span data-value="auto"></span></span>',btn("workspaceStatusBtn","","aria-live=\"polite\""),'</footer>',
    '<section class="rm-manual" hidden><div class="rm-toolbar">',btn("manualMenu","⋮"),btn("manualHelp","?"),'</div><label>Width <strong data-value="manualWidth"></strong>',range("widthSlider"),'</label><label>Height <strong data-value="manualHeight"></strong>',range("heightSlider"),'</label></section>'
].join("");

/** Stable visible elements own their focus, hit target and accessibility. */
export function createWorkspaceView(controller,root){
    const id="rm-"+(++nextId);
    root.innerHTML='<div class="rm-content">'+tpl(id)+'</div>';
    const controls=new Map([...root.querySelectorAll("[data-control]")].map(el=>[el.dataset.control,el]));
    const values=new Map([...root.querySelectorAll("[data-value]")].map(el=>[el.dataset.value,el]));
    const panels=new Map([...root.querySelectorAll("[data-panel]")].map(el=>[el.dataset.panel,el]));
    const plane=root.querySelector(".rm-frame"),frame=plane.querySelector("[data-frame]");
    const handleElements=new Map(handles.map(([key])=>[key,plane.querySelector('[data-handle="'+key+'"]')]));
    // Layout dimensions are unscaled CSS pixels; screen coordinates include graph zoom.
    const plotSize=()=>plane.clientWidth>0&&plane.clientHeight>0
        ? {x:0,y:0,w:plane.clientWidth,h:plane.clientHeight}:defaultPlot;
    const control=key=>controls.get(key);
    const set=(key,text)=>{const el=control(key)||values.get(key);if(el&&el.textContent!==String(text))el.textContent=String(text);};
    const pressed=(key,on)=>control(key).setAttribute("aria-pressed",String(on));
    const show=(el,on)=>{el.hidden=!on;};
    const blocked=()=>controller._disposed||controller.hasLinkedParameter?.();
    const action=(key,el)=>{
        if(blocked()||isManualControlDisabled(key,controller.node.properties))return;
        const rect=el.getBoundingClientRect();
        activateControl(controller,key,{clientX:rect.left+rect.width/2,clientY:rect.top+rect.height/2});
    };
    for(const [key,el] of controls){
        const semantic=key==="manualMenu"?"menuBtn":key==="manualHelp"?"compactHelpBtn":key==="compactAutoToggle"?"autoDetectToggle":key;
        if(LABELS[semantic])el.setAttribute("aria-label",LABELS[semantic]);
        if(controller.tooltips?.[semantic])el.title=controller.tooltips[semantic];
        if(SLIDER[key]){
            el.addEventListener("input",()=>{
                if(blocked())return;
                const min=Number(el.min),max=Number(el.max);
                controller.updateSliderValue(key,Number(el.value)-min,max-min);
            });
            if(key==="baseMPSlider")el.addEventListener("keydown",event=>{
                const state=controller.getFormatState(),delta=Number(controller.node.properties.base_mp_step)||.1;
                const value=event.key==="Home"?0.1:event.key==="End"?30:["ArrowRight","ArrowUp"].includes(event.key)?state.targetMP+delta:["ArrowLeft","ArrowDown"].includes(event.key)?state.targetMP-delta:null;
                if(value===null||blocked())return;
                event.preventDefault();controller.setBaseTargetMP(value);
            });
        }else if(el.tagName==="INPUT"){
            el.addEventListener("change",()=>action(semantic,el));
        }else{
            el.addEventListener("click",()=>action(semantic,el));
        }
        if(key.startsWith("tab_"))el.addEventListener("keydown",event=>{
            const index=TABS.indexOf(key.slice(4));
            const next=event.key==="Home"?0:event.key==="End"?TABS.length-1:event.key==="ArrowLeft"?(index+TABS.length-1)%TABS.length:event.key==="ArrowRight"?(index+1)%TABS.length:null;
            if(next===null||blocked())return;
            event.preventDefault();controller.selectWorkspaceTab(TABS[next]);control("tab_"+TABS[next]).focus();
        });
    }
    // Suppress graph shortcuts only while an actual widget is being operated.
    root.addEventListener("keydown",e=>e.stopPropagation());
    root.addEventListener("keyup",e=>e.stopPropagation());
    root.addEventListener("pointerdown",e=>{if(e.target.closest("button,input,label,[data-handle]"))e.stopPropagation();});
    let gesture=null;
    const point=e=>{
        const rect=plane.getBoundingClientRect();
        if(!(rect.width>0&&rect.height>0))return null;
        const plot=gesture?.plot??plotSize();
        return {x:(e.clientX-rect.left)*plot.w/rect.width,y:(e.clientY-rect.top)*plot.h/rect.height};
    };
    const finish=(e,apply=false)=>{
        if(!gesture||(e&&gesture.id!==e.pointerId))return;
        const current=gesture;
        if(apply){const p=point(e);if(p)controller.moveFormatDrag(p.x,p.y,e.shiftKey);}
        gesture=null;
        controller.finishFormatDrag();
        if(current.el.hasPointerCapture?.(current.id))current.el.releasePointerCapture(current.id);
    };
    for(const [key,axis,side] of handles){
        const el=handleElements.get(key);
        el.addEventListener("pointerdown",e=>{
            if(e.button!==0||gesture||blocked())return;
            const p=point(e);if(!p||!controller.beginFormatDrag(axis,p.x,p.y))return;
            e.preventDefault();e.stopPropagation();el.focus({preventScroll:true});gesture={id:e.pointerId,el,plot:plotSize()};el.setPointerCapture(e.pointerId);
        });
        el.addEventListener("pointermove",e=>{
            if(gesture?.id!==e.pointerId||blocked())return;
            const p=point(e);if(p)controller.moveFormatDrag(p.x,p.y,e.shiftKey);
        });
        el.addEventListener("pointerup",e=>finish(e,!blocked()));
        el.addEventListener("pointercancel",e=>finish(e));
        el.addEventListener("lostpointercapture",e=>finish(e));
        el.addEventListener("keydown",e=>{
            if(blocked())return;
            const direction=e.key==="ArrowRight"||e.key==="ArrowUp"?1:e.key==="ArrowLeft"||e.key==="ArrowDown"?-1:0;
            if(!direction)return;
            e.preventDefault();
            const r=controller.getFormatState().ratio;
            const extent=plotSize().w;
            controller.selectFormatRatio(ratioFromGesture(r,"x",direction*(e.shiftKey?16:2)*extent/defaultPlot.w,extent,e.shiftKey));
        });
    }
    function render(){
        const p=controller.node.properties,state=controller.getFormatState(),compact=controller.isCompactWorkspace();
        const width=Number(controller.widthWidget?.value??p.valueX),height=Number(controller.heightWidget?.value??p.valueY);
        const manual=p.mode==="Manual Sliders",tab=TABS.includes(controller.activeFormatTab)?controller.activeFormatTab:"resolution";
        const theme=resolveCanvasTheme(null,root);
        for(const [key,value] of Object.entries({field:theme.field,text:theme.text,muted:theme.muted,border:theme.border,hover:theme.hover,active:theme.active,selected:theme.selectedIndicator,selectionText:theme.selectionText,accent:theme.frameAccent,focus:theme.focus,warning:theme.warning,success:theme.success,font:theme.fontFamily,radius:theme.radius+"px",fontSize:theme.baseFont+"px"})){if(root.style.getPropertyValue("--rm-"+key)!==String(value))root.style.setProperty("--rm-"+key,value);}
        root.dataset.compact=String(compact);
        for(const selector of [".rm-upper",".rm-formats",".rm-footer"])show(root.querySelector(selector),!manual);
        show(root.querySelector(".rm-manual"),manual);
        show(root.querySelector(".rm-tabs"),!manual&&!compact);
        show(root.querySelector(".rm-mp"),!manual&&(compact||tab==="resolution"));
        show(root.querySelector(".rm-quick"),!compact);
        for(const [key,panel] of panels)show(panel,!manual&&!compact&&tab===key);
        for(const [key,el] of controls){
            el.disabled=isManualControlDisabled(key,p)||(key==="presetDropdown"&&!p.selectedCategory);
            if(BOOLEAN[key]){
                if(el.tagName==="INPUT")el.checked=Boolean(p[BOOLEAN[key]]);
                else pressed(key,Boolean(p[BOOLEAN[key]]));
            }
            if(RADIO[key])el.checked=p.rescaleMode===RADIO[key];
            if(key.startsWith("format_"))pressed(key,Math.abs(parseRatio(key.slice(7))/state.ratio-1)<1e-6);
            if(key.startsWith("baseMP_"))pressed(key,Math.abs(Number(key.slice(7))-state.targetMP)<.005);
            if(key.startsWith("tab_")){const selected=key.slice(4)===tab;el.tabIndex=selected?0:-1;el.setAttribute("aria-selected",String(selected));}
            if(SLIDER[key]){
                const [value,min,max,step]=SLIDER[key];
                if(key==="baseMPSlider"){el.min=0;el.max=1;el.step=".0001";const pos=mpPosition(state.targetMP);if(Math.abs(Number(el.value)-pos)>.0001)el.value=pos;el.setAttribute("aria-valuetext",state.targetMP.toFixed(2)+" MP");}
                else{el.min=p[min];el.max=p[max];el.step=p[step];el.value=p[value];}
            }
        }
        set("compactToggleBtn",compact?"Expand":"Compact");control("compactToggleBtn").setAttribute("aria-label",compact?"Expand workspace":"Compact workspace");control("compactToggleBtn").setAttribute("aria-expanded",String(!compact));
        const status=referenceStatus(controller,width,height),detected=controller.detectedDimensions;
        const detection=status.available?status.label+": "+detected.width+" × "+detected.height:status.label;
        for(const key of ["liveHeaderBtn","detectedInfo"]){set(key,detection);control(key).disabled=!status.available;}
        set("headerLatValueArea",latentLabel(controller.latentTypeWidget?.value));
        set("widthValueArea",width);set("heightValueArea",height);set("ratio",ratioLabel(state.ratio));set("size",state.actualMP.toFixed(2)+" MP");set("output",Number(p.rescaleValue||0).toFixed(2)+"×");set("batchSizeValueArea",controller.batchSizeWidget?.value??p.batch_size??1);
        control("megapixelLockBtn").querySelector("path").setAttribute("d",icons[state.locked?"lock":"unlock"]);
        control("megapixelLockBtn").title=state.locked?"Locked: format changes keep target megapixels":"Unlocked: format changes keep the long edge";
        set("orientation",state.ratio>1?"Landscape":state.ratio<1?"Portrait":"Square");
        set("frameRatio",ratioLabel(state.ratio));
        const plot=plotSize(),padding=19*Math.min(plot.w/defaultPlot.w,plot.h/defaultPlot.h);
        const f=formatFrame(plot,state.ratio,padding);
        controller.formatGeometry={plot,frame:f};
        const percent=(n,extent)=>100*n/extent+"%";
        Object.assign(frame.style,{left:percent(f.x,plot.w),top:percent(f.y,plot.h),width:percent(f.w,plot.w),height:percent(f.h,plot.h)});
        const cx=f.x+f.w/2,cy=f.y+f.h/2;
        plane.dataset.dots=String(p.canvas_dots!==false);
        for(const [key,axis,side] of handles){
            const el=handleElements.get(key);
            // Preserve a captured handle until the gesture completes.
            const visible=gesture?.el===el||!(side==="left"&&f.w<20)&&!(side==="bottom"&&f.h<20);
            el.hidden=!visible;el.tabIndex=visible?0:-1;
            el.style.left=percent(side==="left"?f.x:side==="right"?f.x+f.w:cx,plot.w);
            el.style.top=percent(side==="top"?f.y:side==="bottom"?f.y+f.h:cy,plot.h);
            el.setAttribute("aria-valuenow",state.ratio);el.setAttribute("aria-valuetext",ratioLabel(state.ratio));
        }
        set("baseMPValueArea",Number(state.targetMP.toFixed(2))+" MP");
        set("categoryDropdown",p.selectedCategory||"Choose profile");set("presetDropdown",p.selectedPreset||"Choose exact size");
        set("baseAlignmentDropdown",p.baseAlignment?p.baseAlignment+" px":"Auto · "+alignmentFor(p,controller.latentTypeWidget?.value)+" px");
        set("resolutionDropdown",p.targetResolution+"p");set("scaleValueArea",Number(p.upscaleValue||0).toFixed(2)+"×");set("resolutionValueArea","× "+Number(controller.calculateScaleFactor("resolution")).toFixed(2));set("megapixelsValueArea",Number(p.targetMegapixels||0).toFixed(2)+" MP");set("snapStepDropdown","Snap: "+p.snapValue+" px");
        for(const [,,,,,mode] of scaling){const d=controller.calculateScalingPreview(mode);set("preview-"+mode,d?Math.round(d.width)+" × "+Math.round(d.height):"—");}
        set("manualWidth",width);set("manualHeight",height);
        const feedback=workspaceFeedback(controller,width,height,state);controller.workspaceFeedback=feedback;
        show(control("compactAutoToggle").parentElement,compact);control("compactAutoToggle").checked=Boolean(p.autoDetect);set("auto",compact?feedback.auto.split(" · ").slice(1).join(" · "):feedback.auto);set("workspaceStatusBtn",feedback.short);control("workspaceStatusBtn").title=feedback.details;control("workspaceStatusBtn").setAttribute("aria-label","Workspace status details: "+feedback.short);control("workspaceStatusBtn").dataset.warning=String(feedback.warning);
        const info=values.get("modelInfo");show(info,!manual&&!compact&&p.showCalcInfo&&p.selectedCategory);if(!info.hidden)set("modelInfo",controller.getCalcInfoMessage());
    }
    return {render,cancelGesture:()=>finish(null)};
}
