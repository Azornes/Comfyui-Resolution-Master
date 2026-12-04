import { isManualControlDisabled } from "../drawing/section_layout.js";
const LABELS=Object.freeze({
    liveHeaderBtn:"Use detected image size",headerLatValueArea:"Select latent format",menuBtn:"Resolution Master options",
    widthValueArea:"Edit output width",heightValueArea:"Edit output height",batchSizeValueArea:"Edit batch size",latValueArea:"Select output latent format",
    categoryDropdown:"Select model profile",presetDropdown:"Select resolution preset",
    baseWidthValueArea:"Edit base width",baseHeightValueArea:"Edit base height",baseWidthUpBtn:"Increase width",baseWidthDownBtn:"Decrease width",baseHeightUpBtn:"Increase height",baseHeightDownBtn:"Decrease height",
    aspectLockBtn:"Lock aspect ratio",swapBtn:"Swap dimensions",snapStepDropdown:"Select snap step or apply snap",
    upscaleRadio:"Use multiplier for output factor",resolutionRadio:"Use target resolution for output factor",megapixelsRadio:"Use megapixels for output factor",
    scaleSlider:"Multiplier",megapixelsSlider:"Target megapixels",resolutionDropdown:"Target resolution",scaleValueArea:"Edit multiplier",resolutionValueArea:"Edit resolution factor",megapixelsValueArea:"Edit target megapixels",
    scaleBtn:"Apply multiplier",resolutionBtn:"Apply target resolution",megapixelsBtn:"Apply target megapixels",
    preserveScalingRatioCheckbox:"Prioritize ratio during scaling",preserveScalingSnapCheckbox:"Prioritize snap during scaling",
    autoDetectToggle:"Detect connected image",detectedInfo:"Apply detected dimensions",
    autoFitBtn:"Fit to preset now",autoFitCheckbox:"Automatically fit to preset",autoResizeBtn:"Resize now",autoResizeCheckbox:"Automatically resize",autoSnapBtn:"Snap now",autoSnapCheckbox:"Automatically snap",autoCalcBtn:"Apply model rules now",customCalcCheckbox:"Automatically apply model rules"
});
const BOOLEAN={aspectLockBtn:"aspectLock",preserveScalingRatioCheckbox:"preserveScalingRatio",preserveScalingSnapCheckbox:"preserveScalingSnap",autoDetectToggle:"autoDetect",autoFitCheckbox:"autoFitOnChange",autoResizeCheckbox:"autoResizeOnChange",autoSnapCheckbox:"autoSnapOnChange",customCalcCheckbox:"useCustomCalc"};
const RADIO={upscaleRadio:"manual",resolutionRadio:"resolution",megapixelsRadio:"megapixels"};
const SLIDER={scaleSlider:["upscaleValue","scaling_slider_min","scaling_slider_max","scaling_slider_step"],megapixelsSlider:["targetMegapixels","megapixels_slider_min","megapixels_slider_max","megapixels_slider_step"]};
export function removeReferenceAccessibility(c){
    const state=c._referenceAccessibility;if(!state)return;
    state.root.remove();
    if(state.changedPosition&&state.host.style.position==="relative")state.host.style.position=state.oldPosition;
    c._referenceAccessibility=null;
}
export function syncReferenceAccessibility(c,canvas,width,height,translateY=0){
    const host=canvas?.parentElement,doc=canvas?.ownerDocument;
    if(!host?.append||!doc?.createElement||!c.controls?.menuBtn||c.node.flags?.collapsed){removeReferenceAccessibility(c);return;}
    let state=c._referenceAccessibility;
    if(!state||state.host!==host||state.canvas!==canvas){
        removeReferenceAccessibility(c);
        const root=doc.createElement("div");root.setAttribute("role","group");root.setAttribute("aria-label","Resolution Master controls");
        root.style.cssText="position:absolute;inset:0;pointer-events:none;z-index:3";
        const oldPosition=host.style.position,changedPosition=(doc.defaultView?.getComputedStyle(host).position||oldPosition||"static")==="static";
        if(changedPosition)host.style.position="relative";
        host.append(root);state=c._referenceAccessibility={root,host,canvas,oldPosition,changedPosition,items:new Map()};
    }
    state.width=width;state.height=height;state.translateY=translateY;
    const sx=(canvas.clientWidth||width)/width,sy=(canvas.clientHeight||height)/height;
    for(const [key,element] of state.items)if(!c.controls[key]){element.remove();state.items.delete(key);}
    for(const [key,label] of Object.entries(LABELS)){
        const rect=c.controls[key];if(!rect)continue;
        let el=state.items.get(key);
        if(!el){
            el=doc.createElement(SLIDER[key]?"div":"button");
            if(SLIDER[key]){el.setAttribute("role","slider");el.tabIndex=0;}
            else el.type="button";
            el.setAttribute("aria-label",label);el.style.cssText="position:absolute;pointer-events:none;opacity:1;color:transparent;background:transparent;border:0;border-radius:4px;padding:0;outline-offset:1px";
            el.addEventListener("focus",()=>{el.style.outline="2px solid #a299ff";});
            el.addEventListener("blur",()=>{el.style.outline="none";});
            el.addEventListener("keydown",event=>{
                event.stopPropagation();
                if(!SLIDER[key])return;
                const p=c.node.properties,[value,min,max,step]=SLIDER[key],lo=Number(p[min]),hi=Number(p[max]),delta=Number(p[step])||1;
                if(!(hi>lo))return;
                const next=event.key==="Home"?lo:event.key==="End"?hi:["ArrowRight","ArrowUp"].includes(event.key)?Number(p[value])+delta:["ArrowLeft","ArrowDown"].includes(event.key)?Number(p[value])-delta:null;
                if(next==null)return;event.preventDefault();
                const r=c.controls[key];if(r)c.updateSliderValue(key,Math.max(0,Math.min(1,(next-lo)/(hi-lo)))*r.w,r.w);
            });
            if(!SLIDER[key])el.addEventListener("click",event=>{
                event.stopPropagation();
                const r=c.controls[key];if(!r||isManualControlDisabled(key,c.node.properties))return;
                const box=canvas.getBoundingClientRect();
                const clientX=box.left+(r.x+r.w/2)*box.width/state.width;
                const clientY=box.top+(r.y+r.h/2+state.translateY)*box.height/state.height;
                c.handleMouseDown({canvasX:c.node.pos[0]+r.x+r.w/2,canvasY:c.node.pos[1]+r.y+r.h/2,clientX,clientY,preventDefault(){},stopPropagation(){}},null,c.app?.canvas);
            });
            state.root.append(el);state.items.set(key,el);
        }
        const p=c.node.properties;
        el.style.left=((canvas.offsetLeft||0)+rect.x*sx)+"px";el.style.top=((canvas.offsetTop||0)+(rect.y+translateY)*sy)+"px";
        el.style.width=rect.w*sx+"px";el.style.height=rect.h*sy+"px";
        if(BOOLEAN[key])el.setAttribute("aria-pressed",String(Boolean(p[BOOLEAN[key]])));
        if(RADIO[key])el.setAttribute("aria-pressed",String(p.rescaleMode===RADIO[key]));
        if(SLIDER[key]){
            const [value,min,max]=SLIDER[key];el.setAttribute("aria-valuenow",String(p[value]));el.setAttribute("aria-valuemin",String(p[min]));el.setAttribute("aria-valuemax",String(p[max]));
        }else el.disabled=isManualControlDisabled(key,p);
    }
}
