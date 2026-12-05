import { parseRatio, TABS, mpPosition } from "../canvas/format_model.js";
import { isManualControlDisabled } from "../drawing/section_layout.js";
import { LABELS, BOOLEAN, RADIO, SLIDER, activateControl } from "../interaction/reference_controls.js";
let sequence=0;
export function removeReferenceAccessibility(c){
    const state=c._referenceAccessibility;if(!state)return;
    state.root.remove();
    if(state.changedPosition&&state.host.style.position==="relative")state.host.style.position=state.oldPosition;
    c._referenceAccessibility=null;
}
export function syncReferenceAccessibility(c,canvas,width,height,translateY=0){
    const host=canvas?.parentElement,doc=canvas?.ownerDocument;
    if(!host?.append||!doc?.createElement||!Object.keys(c.controls??{}).length||c.node.flags?.collapsed){removeReferenceAccessibility(c);return;}
    let state=c._referenceAccessibility;
    if(!state||state.host!==host||state.canvas!==canvas){
        removeReferenceAccessibility(c);
        const root=doc.createElement("div");root.setAttribute("role","group");root.setAttribute("aria-label","Resolution Master controls");
        root.style.cssText="position:absolute;inset:0;pointer-events:none;z-index:3";
        const oldPosition=host.style.position,changedPosition=(doc.defaultView?.getComputedStyle(host).position||oldPosition||"static")==="static";
        if(changedPosition)host.style.position="relative";
        const id="rm-workspace-"+(++sequence);
        const permanent=doc.createElement("div"),tablist=doc.createElement("div"),notice=doc.createElement("div");
        const panels=Object.fromEntries(TABS.map(tab=>[tab,doc.createElement("div")]));
        for(const e of [permanent,tablist,...Object.values(panels)])e.style.cssText="position:absolute;inset:0;pointer-events:none";
        tablist.setAttribute("role","tablist");tablist.setAttribute("aria-label","Workspace sections");
        for(const [tab,panel] of Object.entries(panels)){
            panel.setAttribute("role","tabpanel");panel.id=id+"-panel-"+tab;panel.setAttribute("aria-labelledby",id+"-"+tab);
        }
        notice.setAttribute("role","status");notice.style.cssText="position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)";
        root.append(permanent,tablist,...Object.values(panels),notice);
        host.append(root);state=c._referenceAccessibility={root,host,canvas,oldPosition,changedPosition,items:new Map(),id,permanent,tablist,panels,notice};
    }
    state.width=width;state.height=height;state.translateY=translateY;
    const sx=(canvas.clientWidth||width)/width,sy=(canvas.clientHeight||height)/height;
    for(const [key,element] of state.items)if(!c.controls[key]){element.remove();state.items.delete(key);}
    const active=c.activeFormatTab||"resolution",hasTabs=!!c.controls.tab_resolution;
    state.tablist.hidden=!hasTabs;
    for(const [tab,panel] of Object.entries(state.panels))panel.hidden=!hasTabs||tab!==active;
    const notice=c.workspaceFeedback?.warning?c.workspaceFeedback.details:c.formatNotice||"";if(state.notice.textContent!==notice)state.notice.textContent=notice;
    for(const [key,rect] of Object.entries(c.controls)){
        const label=LABELS[key];if(!label)continue;
        let el=state.items.get(key);
        if(!el){
            el=doc.createElement(SLIDER[key]?"div":"button");
            if(SLIDER[key]){el.setAttribute("role","slider");el.tabIndex=0;}
            else el.type="button";
            el.setAttribute("aria-label",label);el.style.cssText="position:absolute;pointer-events:none;opacity:1;color:transparent;background:transparent;border:0;border-radius:4px;padding:0;outline-offset:1px";
            el.addEventListener("focus",()=>{el.style.outline="2px solid var(--ring, var(--primary, var(--input-text, currentColor)))";});
            el.addEventListener("blur",()=>{el.style.outline="none";});
            el.addEventListener("keydown",event=>{
                event.stopPropagation();
                if(c._disposed||c.hasLinkedParameter?.())return;
                if(key.startsWith("tab_")){
                    const index=TABS.indexOf(key.slice(4));
                    const next=event.key==="Home"?0:event.key==="End"?TABS.length-1:event.key==="ArrowRight"?(index+1)%TABS.length:event.key==="ArrowLeft"?(index+TABS.length-1)%TABS.length:null;
                    if(next!==null){event.preventDefault();c.selectWorkspaceTab(TABS[next]);state.items.get("tab_"+TABS[next])?.focus();}
                    return;
                }
                if(!SLIDER[key])return;
                const p=c.node.properties,[value,min,max,step]=SLIDER[key],lo=Number(p[min]),hi=Number(p[max]),delta=Number(p[step])||1;
                if(!(hi>lo))return;
                const next=event.key==="Home"?lo:event.key==="End"?hi:["ArrowRight","ArrowUp"].includes(event.key)?Number(key==="baseMPSlider"?c.getFormatState().targetMP:p[value])+delta:["ArrowLeft","ArrowDown"].includes(event.key)?Number(key==="baseMPSlider"?c.getFormatState().targetMP:p[value])-delta:null;
                if(next==null)return;event.preventDefault();
                const r=c.controls[key];if(r)c.updateSliderValue(key,(key==="baseMPSlider"?mpPosition(next):Math.max(0,Math.min(1,(next-lo)/(hi-lo))))*r.w,r.w);
            });
            if(!SLIDER[key])el.addEventListener("click",event=>{
                event.stopPropagation();
                const r=c.controls[key];if(!r||c._disposed||c.hasLinkedParameter?.()||isManualControlDisabled(key,c.node.properties))return;
                const box=el.getBoundingClientRect();
                activateControl(c,key,{clientX:box.left+box.width/2,clientY:box.top+box.height/2});
            });
            state.items.set(key,el);
        }
        // Shared controls move between permanent compact content and expanded tabs.
        // Reparent only when necessary so an unchanged toggle keeps keyboard focus.
        const parent=key.startsWith("tab_")?state.tablist:rect.tab?state.panels[rect.tab]:state.permanent;
        if(el.parentElement!==parent)parent.append(el);
        const p=c.node.properties;
        el.style.left=((canvas.offsetLeft||0)+rect.x*sx)+"px";el.style.top=((canvas.offsetTop||0)+(rect.y+translateY)*sy)+"px";
        el.style.width=rect.w*sx+"px";el.style.height=rect.h*sy+"px";
        if(key==="workspaceStatusBtn")el.setAttribute("aria-label","Workspace status details: "+(c.workspaceFeedback?.short||""));
        if(key==="compactToggleBtn"){
            const compact=c.isCompactWorkspace();
            el.setAttribute("aria-label",compact?"Expand workspace":"Compact workspace");
            el.setAttribute("aria-expanded",String(!compact));
        }
        if(BOOLEAN[key])el.setAttribute("aria-pressed",String(Boolean(p[BOOLEAN[key]])));
        if(key.startsWith("tab_")){
            const selected=key.slice(4)===active;el.id=state.id+"-"+key.slice(4);el.setAttribute("role","tab");el.setAttribute("aria-controls",state.panels[key.slice(4)].id);el.setAttribute("aria-selected",String(selected));el.tabIndex=selected?0:-1;
        }
        if(key.startsWith("format_"))el.setAttribute("aria-pressed",String(Math.abs(parseRatio(key.slice(7))/c.getFormatState().ratio-1)<1e-6));
        if(key.startsWith("baseMP_"))el.setAttribute("aria-pressed",String(Math.abs(Number(key.slice(7))-c.getFormatState().targetMP)<.005));
        if(RADIO[key])el.setAttribute("aria-pressed",String(p.rescaleMode===RADIO[key]));
        if(SLIDER[key]){
            const [value,min,max]=SLIDER[key];const raw=key==="baseMPSlider"?c.getFormatState().targetMP:p[value];el.setAttribute("aria-valuenow",String(Math.max(Number(p[min]),Math.min(Number(p[max]),Number(raw)))));if(key==="baseMPSlider")el.setAttribute("aria-valuetext",String(raw)+" MP");el.setAttribute("aria-valuemin",String(p[min]));el.setAttribute("aria-valuemax",String(p[max]));
        }else el.disabled=isManualControlDisabled(key,p);
    }
}
