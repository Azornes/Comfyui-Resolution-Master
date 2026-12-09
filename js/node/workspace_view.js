import { glyphMarkup, setGlyph } from "../utils/semantic_glyphs.js";
import { FORMAT_GROUPS, TABS, TAB_LABELS, parseRatio, ratioLabel, ratioFromGesture, mpPosition } from "../canvas/format_model.js";
import { LABELS, BOOLEAN, RADIO, SLIDER, LOCK_BUTTONS, activateControl } from "../interaction/reference_controls.js";
import { workspaceFeedback } from "../drawing/reference_status.js";
import { isManualControlDisabled } from "../drawing/section_layout.js";
import { resolveCanvasTheme } from "../drawing/canvas_theme.js";
import { workspaceLayout } from "../drawing/reference_layout.js";
import { formatScaleFactor, formatScalingValue } from "../scaling/scaling_math.js";

let nextId=0;
const icon=name=>glyphMarkup(name,{size:15,workspace:true});
const btn=(key,text="",extra="")=>'<button type="button" data-control="'+key+'" '+extra+'>'+text+'</button>';
const checkbox=(key,label)=>'<label class="rm-check"><input type="checkbox" data-control="'+key+'"><span>'+label+'</span></label>';
const range=key=>'<input type="range" data-control="'+key+'">';
const field=(key,label)=>'<label class="rm-field"><span>'+label+'</span>'+btn(key,"",'class="rm-select"')+'</label>';
// Keep the native numeric buttons and their existing control keys.
const measure=(name,label,edit)=>{
    const value=edit?btn(edit,"",'class="rm-value"'):'<strong class="rm-value" data-value="'+name+'"></strong>';
    const lock=["width","height"].includes(name)?btn(name+"LockBtn",icon("unlock"),'class="rm-metric-action"'):"";
    return '<div class="rm-measure" data-metric="'+name+'"><div class="rm-measure-heading">'
        +icon(name)+'<span class="rm-metric-label" title="'+label+'">'+label+'</span></div><div class="rm-center-row">'+value+lock+'</div></div>';
};
const quick=[.1,1,2,4,8,16,20,30];
const handles=[["formatHandleX","x","right"],["formatHandleLeft","x","left"],["formatHandleY","y","top"],["formatHandleBottom","y","bottom"]];
const scaling=[["upscaleRadio","Factor","Scale factor","scaleSlider","scaleValueArea","manual"],["megapixelsRadio","Megapixels","Output megapixels","megapixelsSlider","megapixelsValueArea","megapixels"],["resolutionRadio","Preset","Output preset","resolutionDropdown","resolutionValueArea","resolution"]];
const rules=[["autoFitBtn","autoFitCheckbox"],["autoResizeBtn","autoResizeCheckbox"],["autoSnapBtn","autoSnapCheckbox"],["autoCalcBtn","customCalcCheckbox"]];
const defaultPlot={x:0,y:0,w:340,h:210};
const tpl=id=>[
    '<div class="rm-upper"><div class="rm-toolbar">',
    btn("compactToggleBtn"),btn("liveHeaderBtn"),btn("headerLatValueArea"),btn("menuBtn","⋮"),'</div>',
    '<div class="rm-plot" title="Drag handles; hold Shift to snap to a preset. Arrow keys also adjust a focused handle."><div class="rm-frame" role="group" aria-label="Aspect ratio editor"><div data-frame aria-hidden="true"></div>',
    ...handles.map(([key,axis,side])=>'<div data-handle="'+key+'" tabindex="0" role="slider" aria-label="Adjust aspect ratio, '+side+' handle" aria-valuemin="0.03125" aria-valuemax="32"></div>'),
    '<div class="rm-center"><div class="rm-center-row"><strong class="rm-ratio-label" data-value="ratio" title="Target aspect ratio"></strong>',btn("swapBtn",icon("swap"),'class="rm-metric-action"'),btn("aspectLockBtn",icon("unlock"),'class="rm-metric-action"'),'</div>',
    '<div class="rm-center-row rm-mp-summary">',icon("size"),'<strong class="rm-value" data-value="size" title="Actual megapixels"></strong>',btn("megapixelLockBtn",icon("unlock"),'class="rm-metric-action"'),'</div></div>',
    measure("width","Width","widthValueArea"),measure("height","Height","heightValueArea"),measure("output","Scale"),measure("batch","Batch","batchSizeValueArea"),'</div></div></div>',
    '<section class="rm-formats"><div class="rm-format-heading"><strong>Aspect ratio</strong>',btn("format_1:1","1:1"),btn("formatCustomBtn","Custom"),'<span data-value="orientation"></span></div>',
    ...FORMAT_GROUPS.map(group=>'<div class="rm-format-row" aria-label="'+group.label+'"><span class="rm-orientation '+group.label.toLowerCase()+'" title="'+group.label+'"></span>'+group.ratios.map(r=>btn("format_"+r,r)).join("")+'</div>'),'</section>',
    '<div class="rm-tabs" role="tablist" aria-label="Workspace sections">',...TABS.map(tab=>btn("tab_"+tab,TAB_LABELS[tab],'role="tab" id="'+id+'-'+tab+'" aria-controls="'+id+'-panel-'+tab+'"')),'</div>',
    '<section class="rm-mp"><div class="rm-mp-heading"><span>Target megapixels</span>',btn("baseMPValueArea"),'</div><div class="rm-quick">',...quick.map(n=>btn("baseMP_"+n,n+" MP")),'</div>',range("baseMPSlider"),'<div class="rm-ticks"><span>0.1 MP</span><span>4 MP</span><span>30 MP</span></div></section>',
    '<section class="rm-panel" data-panel="resolution" role="tabpanel" id="'+id+'-panel-resolution" aria-labelledby="'+id+'-resolution"><div class="rm-fields">',field("presetDropdown","Resolution preset"),'</div></section>',
    '<section class="rm-panel" data-panel="scaling" role="tabpanel" id="'+id+'-panel-scaling" aria-labelledby="'+id+'-scaling">',
    '<div class="rm-scale-method"><span class="rm-scale-label" id="'+id+'-scale-method">Scaling method</span><div class="rm-scale-modes" role="radiogroup" aria-labelledby="'+id+'-scale-method">',...scaling.map(([key,label,,,,mode])=>'<label class="rm-check"><input type="radio" name="'+id+'-scale-mode" data-control="'+key+'" value="'+mode+'"><span>'+label+'</span></label>'),'</div></div>',
    ...scaling.map(([,,label,slider,value,mode])=>'<div class="rm-scale-row" data-scale-mode="'+mode+'" hidden><span class="rm-scale-label">'+label+'</span><div class="rm-scale-controls">'+(slider==="resolutionDropdown"?btn(slider,"",'class="rm-select"'):range(slider))+btn(value,mode==="resolution"?"Set via factor":"")+'</div></div>'),
    '<div class="rm-scale-result" aria-live="polite"><div><span>Output resolution</span><strong data-value="outputResolution"></strong></div><div><span>Output factor</span><strong data-value="outputFactor"></strong></div></div>',
    '<span class="rm-scale-note">Estimates use editor size; execution may change base size.</span></section>',
    '<section class="rm-panel" data-panel="automation" role="tabpanel" id="'+id+'-panel-automation" aria-labelledby="'+id+'-automation"><div class="rm-auto-heading">',checkbox("autoDetectToggle","Detect connected image"),btn("detectedInfo"),'</div><div class="rm-auto-heading"><span>Run now</span><span>Automatic</span></div>',
    ...rules.map(([run,check])=>'<div class="rm-rule">'+btn(run,LABELS[run])+checkbox(check,"")+'</div>'),
    '<div class="rm-scale-settings">',checkbox("preserveScalingRatioCheckbox","Prioritize ratio"),checkbox("preserveScalingSnapCheckbox","Prioritize alignment"),btn("snapStepDropdown","",'class="rm-select"'),'</div>',
    '<span>Automation replaces base dimensions and resets the MP budget.</span></section>',
    '<div class="rm-model-info" data-value="modelInfo" role="status" hidden><span class="rm-model-info-glyph" aria-hidden="true"></span><span class="rm-model-info-message"></span></div>',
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
    const scaleRows=new Map([...root.querySelectorAll("[data-scale-mode]")].map(el=>[el.dataset.scaleMode,el]));
    const plane=root.querySelector(".rm-frame"),frame=plane.querySelector("[data-frame]");
    const measures={center:plane.querySelector(".rm-center"),width:plane.querySelector('[data-metric="width"]'),
        height:plane.querySelector('[data-metric="height"]'),scale:plane.querySelector('[data-metric="output"]'),
        batch:plane.querySelector('[data-metric="batch"]')};
    const handleElements=new Map(handles.map(([key])=>[key,plane.querySelector('[data-handle="'+key+'"]')]));
    // Layout dimensions are unscaled CSS pixels; screen coordinates include graph zoom.
    const plotSize=()=>plane.clientWidth>0&&plane.clientHeight>0
        ? {x:0,y:0,w:plane.clientWidth,h:plane.clientHeight}:defaultPlot;
    const control=key=>controls.get(key);
    const set=(key,text)=>{const el=control(key)||values.get(key);if(el&&el.textContent!==String(text))el.textContent=String(text);};
    const pressed=(key,on)=>control(key).setAttribute("aria-pressed",String(on));
    const show=(el,on)=>{el.hidden=!on;};
    const blocked=()=>controller._disposed||controller.workspaceSurface?.available===false||controller.hasLinkedParameter?.();
    const action=(key,el)=>{
        if(blocked()||el.disabled||isManualControlDisabled(key,controller.node.properties)||controller.isResolutionControlDisabled?.(key))return;
        const rect=el.getBoundingClientRect();
        activateControl(controller,key,{clientX:rect.left+rect.width/2,clientY:rect.top+rect.height/2});
    };
    for(const [key,el] of controls){
        const semantic=key==="manualMenu"?"menuBtn":key==="manualHelp"?"compactHelpBtn":key==="compactAutoToggle"?"autoDetectToggle":key;
        if(LABELS[semantic])el.setAttribute("aria-label",LABELS[semantic]);
        if(controller.tooltips?.[semantic])el.title=controller.tooltips[semantic];
        if(SLIDER[key]){
            el.addEventListener("input",()=>{
                if(blocked()||el.disabled)return;
                const min=Number(el.min),max=Number(el.max);
                controller.updateSliderValue(key,Number(el.value)-min,max-min);
            });
            if(key==="baseMPSlider")el.addEventListener("keydown",event=>{
                const state=controller.getFormatState(),delta=Number(controller.node.properties.base_mp_step)||.1;
                const value=event.key==="Home"?0.1:event.key==="End"?30:["ArrowRight","ArrowUp"].includes(event.key)?state.targetMP+delta:["ArrowLeft","ArrowDown"].includes(event.key)?state.targetMP-delta:null;
                if(value===null||blocked()||el.disabled)return;
                event.preventDefault();controller.setBaseTargetMP(value);
            });
        }else if(el.tagName==="INPUT"){
            el.addEventListener("change",()=>{if(!RADIO[key]||el.checked)action(semantic,el);});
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
        try {
            if(apply){const p=point(e);if(p)controller.moveFormatDrag(p.x,p.y,e.shiftKey);}
        } finally {
            gesture=null;
            controller.finishFormatDrag();
            if(current.el.hasPointerCapture?.(current.id))current.el.releasePointerCapture(current.id);
        }
    };
    for(const [key,axis,side] of handles){
        const el=handleElements.get(key);
        el.addEventListener("pointerdown",e=>{
            if(e.button!==0||gesture||blocked())return;
            const p=point(e);if(!p||!controller.beginFormatDrag(axis,p.x,p.y,side==="left"||side==="top"?-1:1))return;
            gesture={id:e.pointerId,el,plot:plotSize()};
            try {
                e.preventDefault();e.stopPropagation();el.focus({preventScroll:true});el.setPointerCapture(e.pointerId);
            } catch(error) {
                finish(null);
                throw error;
            }
        });
        el.addEventListener("pointermove",e=>{
            if(gesture?.id!==e.pointerId||blocked())return;
            const p=point(e);if(p)controller.moveFormatDrag(p.x,p.y,e.shiftKey);
        });
        el.addEventListener("pointerup",e=>finish(e,!blocked()));
        el.addEventListener("pointercancel",e=>finish(e));
        el.addEventListener("lostpointercapture",e=>finish(e));
        el.addEventListener("keydown",e=>{
            if(blocked()||controller.getFormatState().ratioLocked)return;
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
        const scaleMode=scaleRows.has(p.rescaleMode)?p.rescaleMode:"resolution";
        for(const [mode,el] of scaleRows)show(el,mode===scaleMode);
        for(const [key,el] of controls){
            el.disabled=isManualControlDisabled(key,p)||Boolean(controller.isResolutionControlDisabled?.(key)) ;
            if(BOOLEAN[key]){
                if(el.tagName==="INPUT")el.checked=Boolean(p[BOOLEAN[key]]);
                else pressed(key,Boolean(p[BOOLEAN[key]]));
            }
            if(RADIO[key])el.checked=scaleMode===RADIO[key];
            if(key.startsWith("format_"))pressed(key,Math.abs(parseRatio(key.slice(7))/state.ratio-1)<1e-6);
            if(key.startsWith("baseMP_"))pressed(key,Math.abs(Number(key.slice(7))-state.targetMP)<.005);
            if(key.startsWith("tab_")){const selected=key.slice(4)===tab;el.tabIndex=selected?0:-1;el.setAttribute("aria-selected",String(selected));}
            if(SLIDER[key]){
                const [value,min,max,step]=SLIDER[key];
                if(key==="baseMPSlider"){el.min=0;el.max=1;el.step=".0001";const pos=mpPosition(state.targetMP);if(Math.abs(Number(el.value)-pos)>.0001)el.value=pos;el.setAttribute("aria-valuetext",state.targetMP.toFixed(2)+" MP");}
                else if(key==="widthSlider"||key==="heightSlider"){
                    const d=controller.getResolutionGrid?.()??8;
                    el.min=d;el.max=Math.floor(Math.max(p[max],p[value])/d)*d;el.step=d;el.value=p[value];
                }else{el.min=p[min];el.max=p[max];el.step=p[step];el.value=p[value];}
            }
        }
        set("compactToggleBtn",compact?"Expand":"Compact");control("compactToggleBtn").setAttribute("aria-label",compact?"Expand workspace":"Compact workspace");control("compactToggleBtn").setAttribute("aria-expanded",String(!compact));
        const feedback=workspaceFeedback(controller,width,height,state);
        const status=feedback.host,detected=controller.detectedDimensions;
        const detection=status.available?status.label+": "+detected.width+" × "+detected.height:status.label;
        for(const key of ["liveHeaderBtn","detectedInfo"]){set(key,detection);control(key).disabled=!status.available;}
        const latentButton=control("headerLatValueArea");
        const {label:latentLabel,phase:latentPhase}=status.latent;
        if(latentButton.dataset.latentState!==latentPhase||latentButton.dataset.latentLabel!==latentLabel){
            if(latentPhase==="success"||latentPhase==="failed"){
                const doc=latentButton.ownerDocument,indicator=doc.createElement("span");
                indicator.className="rm-latent-indicator";
                setGlyph(indicator,latentPhase==="success"?"success":"error",{size:14,workspace:true,after:3});
                latentButton.replaceChildren(indicator,doc.createTextNode(latentLabel));
            }else set("headerLatValueArea",latentLabel);
            latentButton.dataset.latentState=latentPhase;
            latentButton.dataset.latentLabel=latentLabel;
        }
        const latentDetails=[controller.tooltips?.headerLatValueArea,...status.latent.details].filter(Boolean).join("\n");
        latentButton.title=latentDetails;
        latentButton.setAttribute("aria-description",latentDetails);
        set("widthValueArea",width);set("heightValueArea",height);set("ratio",ratioLabel(state.ratio));set("size",state.actualMP.toFixed(2)+" MP");set("output",({manual:"Factor",megapixels:"MP",resolution:"Preset"})[scaleMode]+" · "+formatScaleFactor(Number(p.rescaleValue),scaleMode==="manual"));set("batchSizeValueArea",controller.batchSizeWidget?.value??p.batch_size??1);
        for(const [key,axis] of Object.entries(LOCK_BUTTONS)){
            const locked=state.lockMode==="all"||state.lockMode===axis,button=control(key);
            setGlyph(button,locked?"lock":"unlock",{size:15,workspace:true});
            pressed(key,locked);
            button.title=(locked?"Unlock ":"Lock ")+({mp:"megapixels",ratio:"aspect ratio"}[axis]??axis);
            button.setAttribute("aria-label",button.title);
            button.setAttribute("aria-description",state.lockMode==="all"?"All resolution properties locked":locked?"Fixed across all sizing operations":"Click to lock; a second distinct lock freezes the resolution");
        }
        set("orientation",state.ratio>1?"Landscape":state.ratio<1?"Portrait":"Square");
        const plot=plotSize();
        const sizes=Object.fromEntries(Object.entries(measures).map(([key,el])=>[key,{w:el.offsetWidth,h:el.offsetHeight}]));
        const layout=workspaceLayout(plot,state.ratio,sizes),f=layout.frame;
        controller.formatGeometry={plot:layout.plot,frame:f};
        const percent=(n,extent)=>100*n/extent+"%";
        const position=(el,{x,y})=>Object.assign(el.style,{left:percent(x,plot.w),top:percent(y,plot.h)});
        Object.assign(frame.style,{left:percent(f.x,plot.w),top:percent(f.y,plot.h),width:percent(f.w,plot.w),height:percent(f.h,plot.h)});
        position(measures.center,layout.center);
        measures.center.dataset.placement=layout.center.placement;
        position(measures.width,layout.width);
        position(measures.height,layout.height);
        const cx=f.x+f.w/2,cy=f.y+f.h/2;
        plane.dataset.dots=String(p.canvas_dots!==false);
        // Opposite hit areas are 22px wide/high (workspace.css). When
        // they would overlap, retain the focused or captured side so both
        // pointer gestures and keyboard adjustment can finish uninterrupted.
        const activeHandle=gesture?.el??plane.ownerDocument.activeElement;
        const preferLeft=activeHandle===handleElements.get("formatHandleLeft");
        const preferBottom=activeHandle===handleElements.get("formatHandleBottom");
        for(const [key,axis,side] of handles){
            const el=handleElements.get(key);
            const visible=!(f.w<22&&side===(preferLeft?"right":"left"))
                &&!(f.h<22&&side===(preferBottom?"top":"bottom"));
            el.hidden=!visible||state.ratioLocked;el.tabIndex=visible&&!state.ratioLocked?0:-1;
            el.setAttribute("aria-disabled",String(state.ratioLocked));
            el.style.left=percent(side==="left"?f.x:side==="right"?f.x+f.w:cx,plot.w);
            el.style.top=percent(side==="top"?f.y:side==="bottom"?f.y+f.h:cy,plot.h);
            el.setAttribute("aria-valuenow",state.ratio);el.setAttribute("aria-valuetext",ratioLabel(state.ratio));
        }
        set("baseMPValueArea",Number(state.targetMP.toFixed(2))+" MP");
        const selection=controller.getSelectedPreset?.();
        set("presetDropdown",selection?selection.name+(selection.adjusted?" · adjusted":""):"Choose preset");
        control("presetDropdown").title=selection?selection.group+" / "+selection.name+" · nominal "+selection.width+"×"+selection.height+
            (selection.adjusted?" · actual "+width+"×"+height:""):"Choose a resolution preset";
        values.get("ratio").title="Target "+ratioLabel(state.ratio)+" · actual "+ratioLabel(state.actualRatio);
        set("resolutionDropdown",p.targetResolution+"p equivalent");set("scaleValueArea",formatScalingValue(Number(p.upscaleValue),"×"));set("megapixelsValueArea",formatScalingValue(Number(p.targetMegapixels)," MP"));set("snapStepDropdown","Snap: "+p.snapValue+" px");
        if(!manual&&!compact&&tab==="scaling"){
            const estimate=controller.calculateScalingPreview();
            set("outputResolution",estimate?estimate.width+" × "+estimate.height:"—");
            set("outputFactor",formatScaleFactor(Number(p.rescaleValue),scaleMode==="manual"));
            values.get("outputFactor").title="Editor factor: "+String(p.rescaleValue);
            for(const [key,value,unit] of [["scaleValueArea",p.upscaleValue,"×"],["megapixelsValueArea",p.targetMegapixels," MP"]]){
                control(key).title=(controller.tooltips?.[key]??"")+" Current: "+formatScalingValue(Number(value),unit);
            }
        }
        set("manualWidth",width);set("manualHeight",height);
        controller.workspaceFeedback=feedback;
        show(control("compactAutoToggle").parentElement,compact);control("compactAutoToggle").checked=Boolean(p.autoDetect);set("auto",compact?feedback.auto.split(" · ").slice(1).join(" · "):feedback.auto);set("workspaceStatusBtn",feedback.short);control("workspaceStatusBtn").title=feedback.details;control("workspaceStatusBtn").setAttribute("aria-label","Workspace status details: "+feedback.short);control("workspaceStatusBtn").dataset.warning=String(feedback.warning);
        const info=values.get("modelInfo");
        show(info,!manual&&!compact&&p.showCalcInfo&&p.selectedCategory);
        if(!info.hidden){
            const {role,message}=controller.getCalcInfo();
            setGlyph(info.firstElementChild,role,{size:14,after:3});
            const text=info.lastElementChild;
            if(text.textContent!==message)text.textContent=message;
        }
    }
    return {render,cancelGesture:()=>finish(null)};
}
