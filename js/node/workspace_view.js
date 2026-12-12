import { glyphMarkup, setGlyph } from "../utils/semantic_glyphs.js";
import { formatMP, FORMAT_GROUPS, TABS, TAB_LABELS, parseRatio, ratioLabel, ratioFromGesture, mpPosition, MP_MIN, MP_MAX, MP_STEP } from "../canvas/format_model.js";
import { LABELS, BOOLEAN, RADIO, SLIDER, LOCK_BUTTONS, lockLabel, activateControl } from "../interaction/reference_controls.js";
import { workspaceFeedback } from "../drawing/reference_status.js";
import { resolveCanvasTheme } from "../drawing/canvas_theme.js";
import { workspaceLayout } from "../drawing/reference_layout.js";
import { baseScalePreview, factorSummary, formatScaleFactor, formatScalingValue } from "../scaling/scaling_math.js";

import { requestedPair } from "../canvas/resolution_math.js";

let nextId=0;
const icon=name=>glyphMarkup(name,{size:15,workspace:true});
const btn=(key,text="",extra="")=>'<button type="button" data-control="'+key+'" '+extra+'>'+text+'</button>';
const checkbox=(key,label)=>'<label class="rm-check"><input type="checkbox" data-control="'+key+'"><span>'+label+'</span></label>';
const range=key=>'<input type="range" data-control="'+key+'">';
const measure=(name,label,edit)=>{
    const value=btn(edit,"",'class="rm-value" data-value="'+name+'"');
    const lock=["width","height"].includes(name)?btn(name+"LockBtn",icon("unlock"),'class="rm-metric-action"'):"";
    return '<div class="rm-measure" data-metric="'+name+'"><div class="rm-measure-heading">'
        +icon(name)+'<span class="rm-metric-label" title="'+label+'">'+label+'</span></div><div class="rm-center-row">'+value+lock+'</div></div>';
};
const quick=[.1,1,2,4,8,16,20,30];
const handles=[["formatHandleX","x","right"],["formatHandleLeft","x","left"],["formatHandleY","y","top"],["formatHandleBottom","y","bottom"]];
const scaling=[["upscaleRadio","Factor","Scale factor","scaleSlider","scaleValueArea","manual"],["megapixelsRadio","Scale to MP","Target MP","megapixelsSlider","megapixelsValueArea","megapixels"],["resolutionRadio","16:9 equivalent","Pixel budget","resolutionDropdown","resolutionValueArea","resolution"]];

const defaultPlot={x:0,y:0,w:340,h:210};
const tpl=id=>[
    '<div class="rm-upper"><div class="rm-toolbar">',
    btn("compactToggleBtn"),btn("autoDetectToggle","Follow image"),btn("headerLatValueArea"),btn("menuBtn","⋮"),'</div>',
    '<div class="rm-plot" title="Drag handles; hold Shift to snap to a preset. Arrow keys also adjust a focused handle."><div class="rm-frame" role="group" aria-label="Aspect ratio editor"><div data-frame aria-hidden="true"></div>',
    ...handles.map(([key,axis,side])=>'<div data-handle="'+key+'" tabindex="0" role="slider" aria-label="Adjust aspect ratio, '+side+' handle" aria-valuemin="0.03125" aria-valuemax="32"></div>'),
    '<div class="rm-center"><div class="rm-center-row"><button type="button" class="rm-ratio-label" data-control="ratioBtn" data-value="ratio"></button>',btn("swapBtn",icon("swap"),'class="rm-metric-action"'),btn("aspectLockBtn",icon("unlock"),'class="rm-metric-action"'),'</div>',
    '<div class="rm-center-row rm-mp-summary">',icon("size"),'<strong class="rm-value" data-value="size" title="Actual megapixels"></strong>',btn("megapixelLockBtn",icon("unlock"),'class="rm-metric-action"'),'</div></div>',
    measure("width","Width","widthValueArea"),measure("height","Height","heightValueArea"),measure("output","Scale","scaleShortcut"),measure("batch","Batch","batchSizeValueArea"),'</div></div></div>',
    '<section class="rm-formats"><div class="rm-format-heading"><strong>Aspect ratio</strong>',btn("format_1:1","1:1"),btn("formatCustomBtn","Custom"),'<span data-value="orientation"></span></div>',
    ...FORMAT_GROUPS.map(group=>'<div class="rm-format-row" aria-label="'+group.label+'"><span class="rm-orientation '+group.label.toLowerCase()+'" title="'+group.label+'"></span>'+group.ratios.map(r=>btn("format_"+r,r)).join("")+'</div>'),'</section>',
    '<div class="rm-tabs" role="tablist" aria-label="Workspace sections">',...TABS.map(tab=>btn("tab_"+tab,TAB_LABELS[tab],'role="tab" id="'+id+'-'+tab+'" aria-controls="'+id+'-panel-'+tab+'"')),'</div>',
    '<section class="rm-panel" data-panel="resolution" id="'+id+'-panel-resolution" aria-labelledby="'+id+'-resolution">',
    '<div class="rm-size-row"><label class="rm-field">Size preset',btn("presetDropdown","",'class="rm-select"'),'</label>',
    btn("autoFitBtn","Fit to preset"),'<label class="rm-field">Base MP target',btn("baseMPValueArea"),'</label></div>',
    '<div class="rm-quick">',...quick.map(n=>btn("baseMP_"+n,n+" MP")),'</div>',
    range("baseMPSlider"),'<div class="rm-ticks"><span>0.1 MP</span><span data-value="rangeHint"></span><span>30 MP</span></div>',
    '<div class="rm-auto-heading"><span data-value="projection"></span>',btn("managePresetsBtn","Manage presets"),'</div></section>',
    '<section class="rm-panel" data-panel="scaling" role="tabpanel" id="'+id+'-panel-scaling" aria-labelledby="'+id+'-scaling">',
    '<div class="rm-scale-method"><span class="rm-scale-label" id="'+id+'-scale-method">Scaling method</span><div class="rm-scale-modes" role="radiogroup" aria-labelledby="'+id+'-scale-method">',...scaling.map(([key,label,,,,mode])=>'<label class="rm-check"><input type="radio" name="'+id+'-scale-mode" data-control="'+key+'" value="'+mode+'"><span>'+label+'</span></label>'),'</div></div>',
    ...scaling.map(([,,label,slider,value,mode])=>'<div class="rm-scale-row" data-scale-mode="'+mode+'" hidden><span class="rm-scale-label">'+label+'</span><div class="rm-scale-controls">'+(slider==="resolutionDropdown"?btn(slider,"",'class="rm-select"'):range(slider))+btn(value,mode==="resolution"?"Calculate from factor":"")+'</div></div>'),
    '<table class="rm-scale-result" aria-label="Scale comparison" aria-live="polite"><thead><tr><th scope="col">Size and scale</th><th scope="col">Current</th><th scope="col">After applying</th></tr></thead><tbody>',
    ...[["Base","base","nextBase"],["Scale factor","outputFactor","nextFactor"],["Estimated size","outputResolution","nextEstimate"]].map(([label,now,next])=>
        '<tr><th scope="row">'+label+'</th><td data-value="'+now+'"></td><td data-value="'+next+'"></td></tr>'),
    '</tbody></table>',
    '<span class="rm-scale-note" data-value="scaleNote"></span>',
    '<div class="rm-apply">',btn("autoResizeBtn","Apply to base"),'<span data-value="candidate"></span></div></section>',
    '<section class="rm-panel" data-panel="automation" role="tabpanel" id="'+id+'-panel-automation" aria-labelledby="'+id+'-automation">',
    '<div class="rm-auto-heading"><strong data-value="source"></strong>',btn("detectedInfo","Use image size"),'</div>',
    '<div class="rm-rule">',checkbox("autoFitCheckbox","1. Fit to preset"),'<span>Closest visible size that fits, including swapped orientations.</span></div>',
    '<div class="rm-rule">',checkbox("autoResizeCheckbox","2. Apply scale"),btn("ruleScaleBtn"),'</div>',
    '<div class="rm-apply">',btn("runStepsBtn","Run steps now"),'<span data-value="runHint"></span></div></section>',
    '<footer class="rm-footer">',btn("stepsBtn"),btn("clearLockBtn"),btn("workspaceStatusBtn","","aria-live=\"polite\""),'</footer>',
    '<section class="rm-manual" hidden><div class="rm-toolbar">',btn("backBtn","Back to editor"),btn("manualMenu","⋮"),btn("manualHelp","?"),'</div><label>Width <strong data-value="manualWidth"></strong>',range("widthSlider"),'</label><label>Height <strong data-value="manualHeight"></strong>',range("heightSlider"),'</label></section>'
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
        if(blocked()||el.disabled||controller.isResolutionControlDisabled?.(key))return;
        const rect=el.getBoundingClientRect();
        activateControl(controller,key,{clientX:rect.left+rect.width/2,clientY:rect.top+rect.height/2});
    };
    for(const [key,el] of controls){
        const semantic=key==="manualMenu"?"menuBtn":key==="manualHelp"?"compactHelpBtn":key;
        if(LABELS[semantic])el.setAttribute("aria-label",LABELS[semantic]);
        if(controller.tooltips?.[semantic])el.title=controller.tooltips[semantic];
        if(SLIDER[key]){
            el.addEventListener("input",()=>{
                if(blocked()||el.disabled)return;
                const min=Number(el.min),max=Number(el.max);
                controller.updateSliderValue(key,Number(el.value)-min,max-min);
            });
            if(key==="baseMPSlider")el.addEventListener("keydown",event=>{
                const state=controller.getFormatState();
                const value=event.key==="Home"?MP_MIN:event.key==="End"?MP_MAX:["ArrowRight","ArrowUp"].includes(event.key)?state.targetMP+MP_STEP:["ArrowLeft","ArrowDown"].includes(event.key)?state.targetMP-MP_STEP:null;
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
    root.addEventListener("keydown",e=>{
        if((e.ctrlKey||e.metaKey)&&["z","y"].includes(e.key.toLowerCase()))return;
        e.stopPropagation();
    });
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
        show(control("autoFitBtn"),!compact);
        show(control("managePresetsBtn").parentElement,!compact);
        const sizePanel=panels.get("resolution");
        sizePanel.setAttribute("role",compact?"group":"tabpanel");
        if(compact){sizePanel.removeAttribute("aria-labelledby");sizePanel.setAttribute("aria-label","Base size");}
        else {sizePanel.removeAttribute("aria-label");sizePanel.setAttribute("aria-labelledby",id+"-resolution");}
        show(root.querySelector(".rm-quick"),!compact);
        for(const [key,panel] of panels)show(panel,!manual&&(compact?"resolution":tab)===key);
        const scaleMode=scaleRows.has(p.rescaleMode)?p.rescaleMode:"resolution";
        for(const [mode,el] of scaleRows)show(el,mode===scaleMode);
        for(const [key,el] of controls){
            el.disabled=Boolean(controller.isResolutionControlDisabled?.(key)) ;
            if(BOOLEAN[key]){
                if(el.tagName==="INPUT")el.checked=Boolean(p[BOOLEAN[key]]);
                else pressed(key,Boolean(p[BOOLEAN[key]]));
            }
            if(RADIO[key])el.checked=scaleMode===RADIO[key];
            if(key.startsWith("format_"))pressed(key,parseRatio(key.slice(7))===state.ratio);
            if(key.startsWith("baseMP_"))pressed(key,Number(key.slice(7))===state.targetMP);
            if(key.startsWith("tab_")){const selected=key.slice(4)===tab;el.tabIndex=selected?0:-1;el.setAttribute("aria-selected",String(selected));}
            if(SLIDER[key]){
                const [value,min,max,step]=SLIDER[key];
                if(key==="baseMPSlider"){el.min=0;el.max=1;el.step=".0001";const pos=mpPosition(state.targetMP);if(Math.abs(Number(el.value)-pos)>.0001)el.value=pos;el.setAttribute("aria-valuetext",state.targetMP+" MP");}
                else if(key==="widthSlider"||key==="heightSlider"){
                    const d=controller.getResolutionGrid?.()??8;
                    el.min=d;el.max=Math.floor(Math.max(p[max],p[value])/d)*d;el.step=d;el.value=p[value];
                }else{el.min=p[min];el.max=p[max];el.step=p[step];el.value=p[value];}
            }
        }
        set("compactToggleBtn",compact?"Expand":"Compact");control("compactToggleBtn").setAttribute("aria-label",compact?"Expand workspace":"Compact workspace");control("compactToggleBtn").setAttribute("aria-expanded",String(!compact));
        const feedback=workspaceFeedback(controller,width,height,state);
        const status=feedback.host;
        control("autoDetectToggle").title=status.source.onEnable?"Use current image on enable":controller.tooltips?.autoDetectToggle??"Follow image";
        set("source",feedback.source);
        show(control("detectedInfo"),feedback.canUse);
        control("runStepsBtn").disabled=Boolean(feedback.runReason);
        set("runHint",feedback.runReason||"Start from the original image size each time.");
        set("stepsBtn",feedback.steps);show(control("stepsBtn"),!!feedback.steps);
        const frozen=state.lockMode==="all",constrained=state.lockMode!=="none";
        const unlock=frozen?"Unfreeze":lockLabel(state.lockMode,state.lockMode);
        set("clearLockBtn",unlock);show(control("clearLockBtn"),constrained);
        const swapBlocked=control("swapBtn").disabled;
        control("swapBtn").title=swapBlocked?unlock+" to swap":"Swap dimensions";
        control("swapBtn").setAttribute("aria-description",control("swapBtn").title);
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
        const latentDetails=[latentLabel,controller.tooltips?.headerLatValueArea,...status.latent.details].filter(Boolean).join("\n");
        latentButton.title=latentDetails;
        latentButton.setAttribute("aria-description",latentDetails);
        const factor=Number(p.rescaleValue);
        const factorText=scaleMode==="manual"?formatScaleFactor(factor,true):factorSummary(factor);
        const method=scaleMode==="manual"?"Factor":scaleMode==="resolution"?p.targetResolution+"p equivalent":p.targetMegapixels+" MP";
        set("widthValueArea",width);set("heightValueArea",height);
        set("ratio",ratioLabel(state.ratio));set("size",formatMP(state.actualMP));
        set("output",factorText.length>12?factorSummary(factor):factorText);
        set("ruleScaleBtn",method+" · "+factorText+" · Edit scale");
        set("batchSizeValueArea",controller.batchSizeWidget?.value??p.batch_size??1);
        for(const [key,axis] of Object.entries(LOCK_BUTTONS)){
            const locked=state.lockMode===axis,button=control(key);
            setGlyph(button,locked?"lock":"unlock",{size:15,workspace:true});
            pressed(key,locked);
            button.title=lockLabel(state.lockMode,axis);
            button.setAttribute("aria-label",button.title);
            button.setAttribute("aria-description",frozen?"Replaces Freeze size":locked?"Release this constraint":controller.tooltips?.[key]??"");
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
        set("baseMPValueArea",formatMP(state.targetMP));
        set("rangeHint",state.targetMP<MP_MIN||state.targetMP>MP_MAX?"Outside slider range · enter 0.1–30 MP":"4 MP");
        const nominal=requestedPair(controller.getResolutionIntent(),[width,height]);
        const projection=nominal[0]!==width||nominal[1]!==height?
            "Requested "+nominal.map(n=>Number(n.toFixed(3))).join(" × ")+" → "+width+" × "+height+" · ":"";
        set("projection",projection+controller.getResolutionGrid()+" px grid");
        for(const key of ["widthValueArea","heightValueArea","scaleShortcut","ratioBtn","batchSizeValueArea","baseMPValueArea"]){
            const unit=["widthValueArea","heightValueArea"].includes(key)?" px":"";
            control(key).setAttribute("aria-label",LABELS[key]+" · "+control(key).textContent+unit);
        }
        const selection=controller.getSelectedPreset?.();
        set("presetDropdown",selection?selection.name+(selection.adjusted?" · adjusted":""):"Choose preset");
        control("presetDropdown").title=selection?selection.group+" / "+selection.name+" · nominal "+selection.width+"×"+selection.height+
            (selection.adjusted?" · actual "+width+"×"+height:""):"Choose a size preset";
        values.get("ratio").title="Target "+ratioLabel(state.ratio)+" · actual "+ratioLabel(state.actualRatio);
        set("resolutionDropdown",p.targetResolution+"p equivalent");set("scaleValueArea",formatScalingValue(Number(p.upscaleValue),"×"));set("megapixelsValueArea",formatScalingValue(Number(p.targetMegapixels)," MP"));
        if(!manual&&!compact&&tab==="scaling"){
            const estimate=controller.calculateScalingPreview();
            set("outputResolution",estimate?estimate.width+" × "+estimate.height:"—");
            set("base",width+" × "+height);
            set("outputFactor",factorText);
            const candidate=baseScalePreview(controller);
            controller.displayedScaleKey=candidate.key;
            set("nextBase",candidate.pair?.join(" × ")??"—");
            set("nextFactor",candidate.pair?(scaleMode==="manual"?factorText:factorSummary(candidate.next)):"—");
            set("nextEstimate",candidate.downstream?candidate.downstream.width+" × "+candidate.downstream.height:"—");
            set("candidate",controller.applyingScale?"Applying…":candidate.reason||candidate.note||"Change the base once. Keep scale settings.");
            control("autoResizeBtn").disabled=!!candidate.reason||!!controller.applyingScale;
            const equivalent=scaleMode==="resolution"?"Pixel count of "+Number((p.targetResolution*16/9).toFixed(2))+" × "+p.targetResolution+". ":"";
            set("scaleNote",equivalent+"Estimated size assumes a downstream scaler. The model grid may change the base."+
                (p.autoResizeOnChange?" This setting also scales future images.":""));
            values.get("outputFactor").title="Editor factor: "+String(p.rescaleValue);
            for(const [key,value,unit] of [["scaleValueArea",p.upscaleValue,"×"],["megapixelsValueArea",p.targetMegapixels," MP"]]){
                control(key).title=(controller.tooltips?.[key]??"")+" Current: "+formatScalingValue(Number(value),unit);
            }
        }
        set("manualWidth",width);set("manualHeight",height);
        for(const key of ["presetDropdown","resolutionDropdown","scaleValueArea","megapixelsValueArea"]){
            const button=control(key);
            button.setAttribute("aria-description",button.textContent+" · "+button.title);
        }
        if(swapBlocked)feedback.details+="\n"+control("swapBtn").title;
        controller.workspaceFeedback=feedback;
        set("workspaceStatusBtn",feedback.short+"  ›");
        const statusButton=control("workspaceStatusBtn");
        statusButton.title=feedback.details;
        statusButton.setAttribute("aria-label","Workspace status details: "+feedback.short);
        statusButton.dataset.warning=String(feedback.warning);
    }
    return {render,cancelGesture:()=>finish(null)};
}
