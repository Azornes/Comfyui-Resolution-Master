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
    const dimension=["width","height"].includes(name);
    const lock=dimension?btn(name+"LockBtn",icon("unlock"),'class="rm-metric-action"'):"";
    const heading=dimension?"":'<div class="rm-measure-heading">'+icon(name)+'<span class="rm-metric-label" title="'+label+'">'+label+'</span></div>';
    return '<div class="rm-measure" data-metric="'+name+'">'+heading+'<div class="rm-center-row">'+value+lock+'</div></div>';
};
const handles=[["formatHandleX","x","right"],["formatHandleLeft","x","left"],["formatHandleY","y","top"],["formatHandleBottom","y","bottom"]];
const scaling=[["upscaleRadio","Factor","Scale factor","scaleSlider","scaleValueArea","manual"],["megapixelsRadio","Scale to MP","Target MP","megapixelsSlider","megapixelsValueArea","megapixels"]];

// Presentation-only partition: preserve the complete model preset order and snap set.
const commonLandscape=new Set(["5:4","4:3","3:2","16:9","2:1","21:9"]);
const formatRows=FORMAT_GROUPS.map((group,index)=>{
    const common=ratio=>commonLandscape.has(index?ratio.split(":").reverse().join(":"):ratio);
    return {label:group.label,primary:group.ratios.filter(common),extra:group.ratios.filter(r=>!common(r))};
});
const formatButtons=ratios=>ratios.map(r=>btn("format_"+r,r)).join("");
const formatSection=id=>'<section class="rm-formats" aria-label="Aspect ratio presets">'
    +btn("format_1:1","1:1",'class="rm-format-square"')
    +'<div class="rm-format-groups">'+formatRows.map((group,index)=>{
        const extraId=id+"-formats-"+index;
        return '<div class="rm-format-group" role="group" aria-label="'+group.label+'">'
            +'<span class="rm-orientation" data-orientation="'+group.label.toLowerCase()+'" title="'+group.label+'" aria-hidden="true"></span>'
            +'<div class="rm-format-row">'+formatButtons(group.primary)+'</div>'
            +'<button type="button" class="rm-format-more" data-format-more="'+index+'" aria-expanded="false" aria-controls="'+extraId+'" aria-label="More '+group.label.toLowerCase()+' formats">More '+icon("expandWorkspace")+'</button>'
            +'<div class="rm-format-row rm-format-extra" id="'+extraId+'" hidden>'+formatButtons(group.extra)+'</div></div>';
    }).join("")+'</div></section>';
const defaultPlot={x:0,y:0,w:340,h:300};
const tpl=id=>[
    '<div class="rm-upper"><div class="rm-toolbar">',
    btn("compactToggleBtn"),btn("autoDetectToggle",'<span class="rm-toggle-track" aria-hidden="true"></span><span>Follow Input Image</span>'),btn("presetDropdown","",'class="rm-select" aria-haspopup="dialog"'),btn("headerLatValueArea"),btn("menuBtn","⋮"),'</div>',
    '<div class="rm-plot" title="Drag handles; hold Shift to snap to a preset. Arrow keys also adjust a focused handle."><div class="rm-frame" role="group" aria-label="Aspect ratio editor"><div data-frame aria-hidden="true"></div>',
    ...handles.map(([key,axis,side])=>'<div data-handle="'+key+'" tabindex="0" role="slider" aria-label="Adjust aspect ratio, '+side+' handle" aria-valuemin="0.03125" aria-valuemax="32"></div>'),
    '<div class="rm-center"><div class="rm-center-row"><button type="button" class="rm-ratio-label" data-control="ratioBtn" data-value="ratio"></button>',btn("swapBtn",icon("swap"),'class="rm-metric-action"'),btn("aspectLockBtn",icon("unlock"),'class="rm-metric-action"'),'</div>',
    '<div class="rm-center-row rm-mp-summary">',icon("size"),btn("baseMPValueArea","",'class="rm-value" data-value="size"'),btn("megapixelLockBtn",icon("unlock"),'class="rm-metric-action"'),'</div></div>',
    measure("width","Width","widthValueArea"),measure("height","Height","heightValueArea"),measure("output","Scale","scaleShortcut"),measure("batch","Batch","batchSizeValueArea"),'</div></div><div class="rm-run-summary" data-value="runSummary" aria-live="polite" hidden></div><div class="rm-context">',btn("clearLockBtn"),btn("stepsBtn"),'</div></div>',
    formatSection(id),
    '<section class="rm-base" aria-label="Base resolution">',range("baseMPSlider"),'<div class="rm-ticks"><span>0.1 MP</span><span data-value="rangeHint"></span><span>30 MP</span></div>',
    '<span class="rm-preset-note" data-value="presetNote" hidden></span><span class="rm-preset-note" data-value="projection"></span></section>',
    '<div class="rm-tabs" role="tablist" aria-label="Workspace sections">',...TABS.map(tab=>btn("tab_"+tab,TAB_LABELS[tab],'role="tab" id="'+id+'-'+tab+'" aria-controls="'+id+'-panel-'+tab+'"')),'</div>',
    '<section class="rm-panel" data-panel="scaling" role="tabpanel" id="'+id+'-panel-scaling" aria-labelledby="'+id+'-scaling">',
    '<div class="rm-scale-method"><div class="rm-scale-modes" role="radiogroup" aria-label="Scaling method">',...scaling.map(([key,label,,,,mode])=>'<label class="rm-check"><input type="radio" name="'+id+'-scale-mode" data-control="'+key+'" value="'+mode+'"><span>'+label+'</span></label>'),'</div></div>',
    ...scaling.map(([,,label,slider,value,mode])=>'<div class="rm-scale-row" data-scale-mode="'+mode+'" hidden><div class="rm-scale-controls">'+range(slider)+btn(value,"",'class="rm-scale-number"')+'</div></div>'),
    '<table class="rm-scale-result" aria-label="Estimated scaled output" aria-live="polite"><colgroup><col><col><col class="rm-scale-arrow"><col><col></colgroup><thead><tr><th scope="col" aria-label="Measure"></th><th scope="col">Current</th><th aria-hidden="true"></th><th scope="col">Scaled</th><th scope="col">Factor</th></tr></thead><tbody>',
    ...[["Width","width"],["Height","height"],["Megapixels","mp"]].map(([label,key])=>
        '<tr><th scope="row">'+label+'</th><td data-value="current-'+key+'"></td><td class="rm-scale-arrow" aria-hidden="true">→</td><td data-value="scaled-'+key+'"></td><td data-value="factor-'+key+'"></td></tr>'),
    '</tbody></table>',
    '<div class="rm-apply rm-scale-apply">',btn("autoResizeBtn","Resize base"),'<span data-value="candidate"></span></div></section>',
    '<section class="rm-panel" data-panel="automation" role="tabpanel" id="'+id+'-panel-automation" aria-labelledby="'+id+'-automation">',
    '<div class="rm-automation-heading"><span class="rm-automation-info">ⓘ Adjusts the base resolution for incoming images, even during workflow execution.</span>',btn("runStepsBtn","Run now"),'</div>',
    '<div class="rm-automation-flow">',
    '<div class="rm-automation-row"><span aria-hidden="true">▧</span><div class="rm-automation-label">Input image <span data-value="source"></span></div><div class="rm-automation-number"><strong data-value="input-pair"></strong><small data-value="input-mp"></small></div></div>',
    '<span class="rm-automation-arrow" aria-hidden="true">↓</span>',
    '<div class="rm-automation-row" data-stage="fit"><label class="rm-automation-label"><input type="checkbox" data-control="autoFitCheckbox"><span>Fit to preset<small data-value="fit-name"></small></span></label>',btn("fitGroupDropdown","","class=\"rm-select rm-fit-group\" aria-haspopup=\"dialog\""),'<div class="rm-automation-number"><strong data-value="fit-pair"></strong><small data-value="fit-mp"></small></div></div>',
    '<span class="rm-automation-arrow" aria-hidden="true">↓</span>',
    '<div class="rm-automation-row" data-stage="scale"><div class="rm-automation-label"><label><input type="checkbox" data-control="autoResizeCheckbox"><span>Apply scale</span></label>',btn("ruleScaleBtn"),'</div><div class="rm-automation-final"><span aria-hidden="true">→</span><div class="rm-automation-number"><small>New base</small><strong data-value="final-pair"></strong><small data-value="final-mp"></small></div></div></div>',
    '</div><div class="rm-automation-status"><span data-value="runHint"></span>',btn("detectedInfo","Use image size"),'</div></section>',
    '<footer class="rm-footer">',btn("workspaceStatusBtn","","aria-live=\"polite\""),'</footer>',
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
    const disclosures=[...root.querySelectorAll("[data-format-more]")].map((button,index)=>({
        button,extra:root.querySelector("#"+button.getAttribute("aria-controls")),group:formatRows[index],open:false
    }));
    const renderFormats=ratio=>{
        for(const entry of disclosures){
            const active=entry.group.extra.some(r=>parseRatio(r)===ratio);
            const open=entry.open||active;
            show(entry.extra,open);
            entry.button.setAttribute("aria-expanded",String(open));
            const label=(open?"Less ":"More ")+entry.group.label.toLowerCase()+" formats";
            entry.button.setAttribute("aria-label",label);
            entry.button.title=active?"Select another ratio to hide additional formats":label;
            entry.button.disabled=blocked()||active;
            if(entry.button.dataset.open!==String(open)){
                entry.button.dataset.open=String(open);
                entry.button.innerHTML=(open?"Less ":"More ")+icon(open?"compactWorkspace":"expandWorkspace");
            }
        }
    };
    for(const entry of disclosures)entry.button.addEventListener("click",()=>{
        if(blocked()||entry.button.disabled)return;
        entry.open=!entry.open;
        renderFormats(controller.getFormatState().ratio);
        controller.workspaceSurface?.requestDraw();
    });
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
    let previewKey=null,previewResult=null,previewRequest=null;
    function clearPreview(){previewRequest?.abort();previewRequest=null;previewKey=null;previewResult=null;}
    function render(){
        const p=controller.node.properties,state=controller.getFormatState(),compact=controller.isCompactWorkspace();
        const width=Number(controller.widthWidget?.value??p.valueX),height=Number(controller.heightWidget?.value??p.valueY);
        const manual=p.mode==="Manual Sliders",tab=TABS.includes(controller.activeFormatTab)?controller.activeFormatTab:TABS[0];
        const theme=resolveCanvasTheme(null,root);
        for(const [key,value] of Object.entries({field:theme.field,text:theme.text,muted:theme.muted,border:theme.border,hover:theme.hover,active:theme.active,selected:theme.selectedIndicator,selectionText:theme.selectionText,accent:theme.frameAccent,result:theme.resultColor??theme.text,focus:theme.focus,warning:theme.warning,success:theme.success,font:theme.fontFamily,radius:theme.radius+"px",fontSize:theme.baseFont+"px"})){if(root.style.getPropertyValue("--rm-"+key)!==String(value))root.style.setProperty("--rm-"+key,value);}
        root.dataset.compact=String(compact);
        renderFormats(state.ratio);
        for(const selector of [".rm-upper",".rm-formats",".rm-base",".rm-footer"])show(root.querySelector(selector),!manual);
        show(root.querySelector(".rm-manual"),manual);
        show(root.querySelector(".rm-tabs"),!manual&&!compact);
        for(const [key,panel] of panels)show(panel,!manual&&!compact&&tab===key);
        const scaleMode=scaleRows.has(p.rescaleMode)?p.rescaleMode:"megapixels";
        for(const [mode,el] of scaleRows)show(el,mode===scaleMode);
        for(const [key,el] of controls){
            el.disabled=Boolean(controller.isResolutionControlDisabled?.(key)) ;
            if(BOOLEAN[key]){
                if(el.tagName==="INPUT")el.checked=Boolean(p[BOOLEAN[key]]);
                else pressed(key,Boolean(p[BOOLEAN[key]]));
            }
            if(RADIO[key])el.checked=scaleMode===RADIO[key];
            if(key.startsWith("format_"))pressed(key,parseRatio(key.slice(7))===state.ratio);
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
        setGlyph(control("compactToggleBtn"),compact?"expandWorkspace":"compactWorkspace",{size:15,workspace:true});control("compactToggleBtn").setAttribute("aria-label",compact?"Expand workspace":"Compact workspace");control("compactToggleBtn").setAttribute("aria-expanded",String(!compact));
        const feedback=workspaceFeedback(controller,width,height,state);
        const status=feedback.host;
        set("runSummary",feedback.runSummary||"");
        show(values.get("runSummary"),!!feedback.runSummary);
        control("autoDetectToggle").title=status.source.onEnable?"Use current image on enable":controller.tooltips?.autoDetectToggle??"Follow Input Image";
        const raw=feedback.host.available?controller.detectedDimensions:null;
        set("source",raw?"":feedback.source);
        const visible=!manual&&!compact&&tab==="automation"&&!blocked();
        const payload=visible&&raw?controller.buildCalculationPayload("auto_detect",raw):null;
        const key=payload?JSON.stringify(payload):null;
        if(key!==previewKey){
            clearPreview();previewKey=key;
            if(key){
                const request=previewRequest=new AbortController();
                controller.requestBackendCalculation("auto_detect",raw,{preview:true,silent:true,request}).then(result=>{
                    if(request.signal.aborted||previewRequest!==request)return;
                    previewResult=result?.automation_trace?result:null;
                    previewRequest=null;controller.workspaceSurface?.requestDraw();
                });
            }
        }
        const pairText=(name,pair)=>{
            set(name+"-pair",pair?pair.join(" × "):"—");
            set(name+"-mp",pair?formatMP(pair[0]*pair[1]/1e6):"");
        };
        const trace=previewResult?.automation_trace;
        pairText("input",raw?[raw.width,raw.height]:null);
        pairText("fit",trace?.fit);
        pairText("final",trace?.final);
        const fitGroup=p.autoFitPresetGroup;
        set("fitGroupDropdown",fitGroup??"All presets");
        control("fitGroupDropdown").title=fitGroup==null?"Search all visible presets":"Search only "+fitGroup;
        control("fitGroupDropdown").setAttribute("aria-label","Fit preset category: "+(fitGroup??"All presets"));
        control("fitGroupDropdown").disabled=blocked()||!p.autoFitOnChange;
        set("fit-name",!p.autoFitOnChange?"Skipped":previewResult?.skipped?.includes("Detect")?"Input blocked":previewResult?.skipped?.includes("Fit")?"No compatible preset":trace?.preset_name?trace.preset_name+(trace.preset_flipped?" · swapped":""):previewRequest?"Calculating…":"—");
        for(const [stage,on] of [["fit",p.autoFitOnChange],["scale",p.autoResizeOnChange]])root.querySelector("[data-stage="+stage+"]").dataset.enabled=String(on);
        root.querySelector(".rm-automation-final").dataset.ready=String(Boolean(trace));
        set("presetNote",feedback.presetNote||"");
        show(values.get("presetNote"),!!feedback.presetNote);
        show(control("detectedInfo"),feedback.canUse);
        control("runStepsBtn").disabled=Boolean(feedback.runReason);
        set("runHint",feedback.runReason||(previewRequest?"Calculating preview…":!previewResult?"Preview unavailable":previewResult.skipped?.length?"Skipped: "+previewResult.skipped.join(", "):feedback.host.awaitingBound?"Preview · model grid pending":""));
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
        const method=scaleMode==="manual"?"Factor":p.targetMegapixels+" MP";
        set("widthValueArea",width);set("heightValueArea",height);
        set("ratio",ratioLabel(state.ratio));set("size",formatMP(state.actualMP));
        set("output",factorText.length>12?factorSummary(factor):factorText);
        set("ruleScaleBtn",p.autoResizeOnChange?(scaleMode==="manual"?"Factor · "+factorText:method):"Skipped");
        set("batchSizeValueArea",controller.batchSizeWidget?.value??p.batch_size??1);
        for(const [key,axis] of Object.entries(LOCK_BUTTONS)){
            const locked=state.lockMode===axis,button=control(key);
            setGlyph(button,locked||frozen?"lock":"unlock",{size:15,workspace:true});
            pressed(key,locked);
            button.dataset.frozen=String(frozen);
            button.title=lockLabel(state.lockMode,axis);
            button.setAttribute("aria-label",button.title);
            button.setAttribute("aria-description",frozen?"Replaces Freeze size":locked?"Release this constraint":controller.tooltips?.[key]??"");
        }
        const plot=plotSize();
        const sizes=Object.fromEntries(Object.entries(measures).map(([key,el])=>[key,key==="height"?{w:el.offsetHeight,h:el.offsetWidth}:{w:el.offsetWidth,h:el.offsetHeight}]));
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
        control("baseMPValueArea").title="Edit target megapixels · Target: "+state.targetMP+" MP · Actual: "+state.actualMP+" MP";
        control("baseMPValueArea").setAttribute("aria-description",control("baseMPValueArea").title);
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
        set("presetDropdown",selection?selection.name:"Choose Size Preset");
        control("presetDropdown").title=selection?selection.group+" / "+selection.name+" · nominal "+selection.width+"×"+selection.height+
            (selection.adjusted?" · actual "+width+"×"+height:""):"Choose a size preset";
        values.get("ratio").title="Target "+ratioLabel(state.ratio)+" · actual "+ratioLabel(state.actualRatio);
        set("scaleValueArea",formatScalingValue(Number(p.upscaleValue),"×"));set("megapixelsValueArea",formatScalingValue(Number(p.targetMegapixels)," MP"));
        if(!manual&&!compact&&tab==="scaling"){
            const estimate=controller.calculateScalingPreview();
            const result=estimate?[estimate.width,estimate.height,estimate.width*estimate.height/1e6]:[];
            const current=[width,height,width*height/1e6];
            for(const [index,key] of ["width","height","mp"].entries()){
                const before=current[index],after=result[index];
                const display=n=>Number.isFinite(n)?(key==="mp"?formatMP(n).replace(/ MP$/,""):String(n)):"—";
                set("current-"+key,display(before));
                set("scaled-"+key,display(after));
                set("factor-"+key,Number.isFinite(after)&&before>0?factorSummary(after/before):"—");
                for(const prefix of ["scaled-","factor-"])values.get(prefix+key).dataset.changed=String(Number.isFinite(after)&&after!==before);
            }
            const candidate=baseScalePreview(controller);
            controller.displayedScaleKey=candidate.key;
            set("candidate",controller.applyingScale?"Applying…":candidate.reason||[candidate.pair?.join(" × "),candidate.note,scaleMode==="manual"?"Factor stays "+factorText:null].filter(Boolean).join(" · "));
            control("autoResizeBtn").disabled=!!candidate.reason||!!controller.applyingScale;
            for(const [key,value,unit] of [["scaleValueArea",p.upscaleValue,"×"],["megapixelsValueArea",p.targetMegapixels," MP"]]){
                control(key).title=(controller.tooltips?.[key]??"")+" Current: "+formatScalingValue(Number(value),unit);
            }
        }
        set("manualWidth",width);set("manualHeight",height);
        for(const key of ["presetDropdown","scaleValueArea","megapixelsValueArea"]){
            const button=control(key);
            button.setAttribute("aria-description",button.textContent+" · "+button.title);
        }
        if(swapBlocked)feedback.details+="\n"+control("swapBtn").title;
        controller.workspaceFeedback=feedback;
        set("workspaceStatusBtn",feedback.contextShort+"  ›");
        const statusButton=control("workspaceStatusBtn");
        statusButton.title=feedback.details;
        statusButton.setAttribute("aria-label","Workspace status details: "+feedback.contextShort);
        statusButton.dataset.warning=String(feedback.warning);
        show(statusButton.parentElement,!manual&&!!feedback.contextShort);
    }
    return {render,cancelGesture:()=>finish(null),clearPreview};
}
