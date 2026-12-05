import { referenceLayout, PALETTE as C, latentLabel, REFERENCE_FONT } from "./reference_layout.js";
import { referenceStatus, workspaceFeedback } from "./reference_status.js";
import { drawFormatFrame } from "./format_frame.js";
import { formatState,FORMAT_GROUPS,parseRatio,ratioLabel,TABS,MP_MIN,MP_MAX,alignmentFor,mpPosition } from "../canvas/format_model.js";
import { isManualControlDisabled, workspaceStatus } from "./section_layout.js";

const iconPaths={
    crop:"M4 3 V17 H18 M3 7 H21 M17 3 V21 M7 3 V7 M17 17 H21",
    width:"M4 5 H20 V19 H4 Z M1 12 H23 M1 12 L4 9 M1 12 L4 15 M23 12 L20 9 M23 12 L20 15",
    height:"M12 2 V22 M12 2 L8 6 M12 2 L16 6 M12 22 L8 18 M12 22 L16 18",
    ratio:"M3 9 V4 H9 M15 4 H21 V9 M21 15 V20 H15 M9 20 H3 V15",
    image:"M3 4 H21 V20 H3 Z M3 16 L9 10 L14 15 L17 12 L21 16 M16 8 A1 1 0 1 0 18 8 A1 1 0 1 0 16 8",
    resize:"M14 3 H21 V10 M21 3 L13 11 M10 21 H3 V14 M3 21 L11 13",
    layers:"M12 3 L22 8 L12 13 L2 8 Z M2 12 L12 17 L22 12 M2 16 L12 21 L22 16",
    sparkle:"M12 2 Q13.5 10 22 12 Q13.5 13.5 12 22 Q10.5 13.5 2 12 Q10.5 10 12 2 Z",
    bolt:"M14 2 L4 14 H11 L10 22 L20 10 H13 Z",
    swap:"M3 8 H21 L17 4 M21 16 H3 L7 20",
    lock:"M7 10 V7 A5 5 0 0 1 17 7 V10 M5 10 H19 V22 H5 Z M12 14 V18",
    unlock:"M7 10 V7 A5 5 0 0 1 17 7 M5 10 H19 V22 H5 Z M12 14 V18"
};
const iconKeys={"⌑":"ratio","↔":"width","↕":"height","▧":"image","↗":"resize","▱":"layers","✧":"sparkle","ϟ":"bolt","⇄":"swap"};
const paths=new Map();
function iconPath(name) {
    if(!paths.has(name))paths.set(name,new Path2D(iconPaths[name]));
    return paths.get(name);
}

// Single reference-based drawing pass. All rects are used for both paint and hit-testing.
// The host still owns its connection slots; never draw fake cable endpoints.
export function drawReferenceWorkspace(controller, ctx, startY, extraHeight = 0, compact = false) {
    const node = controller.node, p = node.properties;
    const L = referenceLayout((controller.getWorkspaceSize?.()??node.size)[0], startY, extraHeight, compact), s = L.scale;
    const { rect } = L;
    const within=L.within;
    const width = Number(controller.widthWidget?.value ?? p.valueX) || 0;
    const height = Number(controller.heightWidget?.value ?? p.valueY) || 0;
    const factor = Number(p.rescaleValue) || 0;
    const batch = controller.batchSizeWidget?.value ?? p.batch_size ?? 1;
    const latent = latentLabel(controller.latentTypeWidget?.value);
    const detected = controller.detectedDimensions;
    const statusInfo=referenceStatus(controller,width,height);
    const live=statusInfo.available;
    const modelConnected=statusInfo.modelConnected;
    const controls = controller.controls;
    const state=controller.getFormatState?.()??formatState(p,width,height);
    const tab=TABS.includes(controller.activeFormatTab)?controller.activeFormatTab:"resolution";
    let panelControl=false;
    const register = (key, r) => { if (key) controls[key] = panelControl?{...r,tab}:r; return r; };
    const hovered = key => controller.hoverElement === key;
    function box(r, fill, border = null, radius = 7, lineWidth = 1) {
        ctx.beginPath(); ctx.roundRect(r.x,r.y,r.w,r.h,Math.min(radius*s,r.h/2,r.w/2));
        if (fill) {ctx.fillStyle=fill;ctx.fill();}
        if (border) {ctx.strokeStyle=border;ctx.lineWidth=lineWidth*s;ctx.stroke();}
    }
    function gradient(r, a, b) { const g=ctx.createLinearGradient(r.x,r.y,r.x,r.y+r.h);g.addColorStop(0,a);g.addColorStop(1,b);return g; }
    function text(t,x,y,size=12,color=C.text,weight=400,align="left",max) {
        ctx.font=weight+" "+size*s+"px "+REFERENCE_FONT;ctx.textAlign=align;ctx.textBaseline="middle";ctx.fillStyle=color;
        if(max==null)ctx.fillText(String(t),x,y);else ctx.fillText(String(t),x,y,Math.max(1,max));
    }
    function line(x1,y1,x2,y2,color=C.divider) {
        ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.strokeStyle=color;ctx.lineWidth=s;ctx.stroke();
    }
    function glyph(t,x,y,size=16,color=C.muted) {
        const name=iconKeys[t]||t;
        if(name==="▦"||name==="⠿"){
            const d=size*s/5;ctx.fillStyle=color;
            for(let i=0;i<3;i++)for(let j=0;j<3;j++)ctx.fillRect(x+(i-1)*d*1.5-d/2,y+(j-1)*d*1.5-d/2,d,d);
            return;
        }
        if(!iconPaths[name]||typeof Path2D==="undefined"){text(t,x,y,size,color,500,"center");return;}
        ctx.save();ctx.translate(x-size*s/2,y-size*s/2);ctx.scale(size*s/24,size*s/24);
        ctx.strokeStyle=color;ctx.lineWidth=1.6;ctx.lineJoin="round";ctx.lineCap="round";
        ctx.stroke(iconPath(name));ctx.restore();
    }
    function field(key,r,label,{arrow=false,color=C.text,disabled=false,selected=false}={}) {
        if(!disabled) register(key,r);
        box(r,gradient(r,selected?C.active:C.field,selected?C.active:C.fieldBottom),hovered(key)?C.lavender:C.border,6);
        text(label,r.x+8*s,r.y+r.h/2,12,disabled?C.disabled:color,400,"left",r.w-(arrow?24:16)*s);
        if(arrow)glyph("▾",r.x+r.w-12*s,r.y+r.h/2,13);
    }
    function button(key,r,label,{active=false,disabled=false}={}) {
        register(key,r);
        box(r,gradient(r,active?C.active:C.field,active?"#31466a":C.fieldBottom),hovered(key)?C.lavender:C.border,6);
        text(label,r.x+r.w/2,r.y+r.h/2,12,disabled?C.disabled:C.text,500,"center",r.w-8*s);
    }
    function chip(key,r,label,green=false) {
        register(key,r);
        box(r,green?"#213b34":"#292e3a",green?"#63a687":C.border,7);
        text(label,r.x+r.w/2,r.y+r.h/2,11,green?C.green:C.muted,550,"center",r.w-10*s);
    }
    function check(key,r,on,disabled=false) {
        register(key,r);
        const d=15*s,x=r.x+(r.w-d)/2,y=r.y+(r.h-d)/2;
        box({x,y,w:d,h:d},on?"#304363":C.fieldBottom,disabled?C.disabled:on?C.blue:C.muted,3,1.3);
        if(on){ctx.beginPath();ctx.moveTo(x+3*s,y+7*s);ctx.lineTo(x+6*s,y+11*s);ctx.lineTo(x+12*s,y+4*s);ctx.strokeStyle=disabled?C.disabled:C.blue;ctx.lineWidth=1.6*s;ctx.stroke();}
    }
    function toggle(key,r,on) {
        register(key,r);box(r,on?"#6e9bf6":C.fieldBottom,C.border,10);
        ctx.beginPath();ctx.arc(r.x+(on?r.w-r.h/2:r.h/2),r.y+r.h/2,r.h/2-2*s,0,Math.PI*2);ctx.fillStyle="#f1f5ff";ctx.fill();
    }
    function radio(key,r,on) {
        register(key,r);
        const d=13*s;ctx.beginPath();ctx.arc(r.x+r.w/2,r.y+r.h/2,d/2,0,Math.PI*2);ctx.strokeStyle=on?C.blue:C.muted;ctx.lineWidth=1.4*s;ctx.stroke();
        if(on){ctx.beginPath();ctx.arc(r.x+r.w/2,r.y+r.h/2,3.2*s,0,Math.PI*2);ctx.fillStyle=C.blue;ctx.fill();}
    }
    function slider(key,r,value,min,max) {
        register(key,r);
        const t=key==="baseMPSlider"?mpPosition(value):max>min?Math.max(0,Math.min(1,(Number(value)-min)/(max-min))):0;
        const track={x:r.x,y:r.y+r.h/2-3*s,w:r.w,h:6*s};box(track,C.inset,null,3);
        if(t>0)box({...track,w:track.w*t},C.blue,null,3);
        const x=r.x+r.w*t,y=r.y+r.h/2;
        ctx.beginPath();ctx.arc(x,y,7*s,0,Math.PI*2);ctx.fillStyle=C.blue;ctx.fill();ctx.strokeStyle=C.inset;ctx.lineWidth=s;ctx.stroke();
        controller.sliderKnobAreas[key]={x:x-9*s,y:y-9*s,w:18*s,h:18*s};
    }
    ctx.save();
    // Shell and top header. The existing graph title bar is deliberately not painted over.
    box(L.shell,gradient(L.shell,C.background,C.backgroundBottom),C.rim,14,1.8);
    const icon=rect(21,21,38,38);box(icon,gradient(icon,C.field,C.fieldBottom),C.border,8);
    glyph("crop",icon.x+icon.w/2,icon.y+icon.h/2,25);
    text("Resolution Master",67*s,startY+30*s,22,C.text,700,"left",239*s);
    text("Control image resolution, aspect ratio, and scaling",67*s,startY+52*s,11,C.muted,400,"left",239*s);
    chip(live?"liveHeaderBtn":null,rect(310,26,108,26),live?statusInfo.label+": "+detected.width+" × "+detected.height:statusInfo.label,statusInfo.live);
    chip("headerLatValueArea",rect(423,26,71,26),latent);
    button("compactToggleBtn",rect(499,23,56,31),compact?"Expand":"Compact",{active:compact});
    button("menuBtn",rect(560,23,23,31),"⋮");

    drawFormatFrame(controller,ctx,L.plot,s);
    box(L.metrics,gradient(L.metrics,"#20242d",C.backgroundBottom),C.border,11,1.3);
    const rows=[
        ["↔","Width",width,C.width,"widthValueArea"],
        ["↕","Height",height,C.height,"heightValueArea"],
        ["⌑","Target ratio",ratioLabel(state.ratio),C.muted,null],
        ["▧","Size",state.actualMP.toFixed(2)+" MP",C.muted,null],
        ["↗","Output",factor.toFixed(2)+"×",C.green,null],
        ["▱","Batch",batch,C.muted,"batchSizeValueArea"],
        ["▦","Latent",latent,C.height,"latValueArea"]
    ];
    rows.filter((_,i)=>!compact||i!==6).forEach(([icon,name,value,color,key],i)=>{
        const x=L.metrics.x+12*s,y=L.metricRows[i].y;
        if(i>0)line(x,y-(compact?14:15)*s,L.metrics.x+L.metrics.w-12*s,y-(compact?14:15)*s);
        glyph(icon,x+10*s,y,14);text(name,x+30*s,y,12,C.muted);
        text(value,L.metrics.x+L.metrics.w-12*s,y,14,color,650,"right",L.metrics.w-92*s);
        if(key)register(key,{x:L.metrics.x+5*s,y:y-13*s,w:L.metrics.w-10*s,h:26*s});
    });
    // The full catalogue is arranged in two matching rows. Square and
    // custom are separate; the arrow swaps width/height exactly.
    const fr=(x,y,w,h)=>within(L.formats,x-13,y,w,h);
    const fy0=L.formats.y;
    box(L.formats,gradient(L.formats,C.panel,C.panelBottom),C.border,8);
    const pill=(key,r,label,selected=false)=>{
        register(key,r);box(r,selected?C.active:C.fieldBottom,selected?C.blue:hovered(key)?C.lavender:C.border,14,selected?1.5:1);
        text(label,r.x+r.w/2,r.y+r.h/2,12,selected?C.text:C.muted,550,"center",r.w-5*s);
    };
    text("Aspect ratio",24*s,fy0+17*s,12,C.text,600);
    pill("format_1:1",fr(146,3,52,27),"1:1",Math.abs(state.ratio-1)<1e-6);
    pill("formatCustomBtn",fr(205,3,66,27),"Custom");
    pill("swapBtn",fr(278,3,75,27),"⇄  Swap");
    function mpLock(lock){
        register("megapixelLockBtn",lock);
        box(lock,state.locked?"#213b34":C.fieldBottom,state.locked?C.green:C.border,14,1.4);
        glyph(state.locked?"lock":"unlock",lock.x+13*s,lock.y+lock.h/2,14,state.locked?C.green:C.muted);
        text(state.locked?"MP locked":"MP unlocked",lock.x+24*s,lock.y+lock.h/2,12,state.locked?C.green:C.text,600,"left",lock.w-27*s);
    }
    if(!compact)mpLock(fr(360,3,112,27));
    text(state.ratio>1?"Landscape":state.ratio<1?"Portrait":"Square",575*s,fy0+17*s,11,C.muted,500,"right");
    FORMAT_GROUPS.forEach((g,i)=>{
        const y=(compact?32:34)+i*(compact?28:36);
        if(compact){
            const rw=i===0?18:12,rh=i===0?12:18;
            box(fr(26+(18-rw)/2,y+(25-rh)/2,rw,rh),null,C.muted,2);
        }else text(g.label,23*s,fy0+(y+15)*s,11,C.muted,500);
        g.ratios.forEach((ratio,j)=>pill("format_"+ratio,fr((compact?51:83)+j*(compact?43.9:41.7),y,compact?41.9:39.7,compact?25:30),ratio,Math.abs(parseRatio(ratio)/state.ratio-1)<1e-6));
    });

    const step=alignmentFor(p,controller.latentTypeWidget?.value);
    const feedback=workspaceFeedback(controller,width,height,state);
    controller.workspaceFeedback=feedback;
    const warning=controller.formatNotice|| (feedback.warning?feedback.details.split("\n").slice(1).join(" · "):null);
    // Shared field and nonlinear slider; compact omits only quick values and advanced options.
    function drawBaseMP(region,short=false){
        const y=region.y;
        const at=(x,dy,w,h)=>within(region,x-13,dy,w,h);
        if(short){
            box(L.mp,gradient(L.mp,C.panel,C.panelBottom),C.border,8);
            text("Target MP",25*s,y+16*s,12,C.muted,600);
            field("baseMPValueArea",at(104,4,94,24),Number(state.targetMP.toFixed(2))+" MP");
            mpLock(at(204,4,112,24));
            slider("baseMPSlider",at(25,32,550,18),state.targetMP,MP_MIN,MP_MAX);
            text("0.1 MP",25*s,y+56*s,10,C.muted);
            text("4 MP",300*s,y+56*s,10,C.muted,400,"center");
            text("30 MP",575*s,y+56*s,10,C.muted,400,"right");
        }else{
            text("Target megapixels",25*s,y+16*s,13,C.muted);
            field("baseMPValueArea",at(25,31,118,30),Number(state.targetMP.toFixed(2))+" MP");
            text(state.locked?"Locked pixel budget · changing format keeps target MP":"Unlocked · changing format keeps long edge",155*s,y+46*s,11,C.muted);
            [0.1,1,2,4,8,16,20,30].forEach((n,i)=>pill("baseMP_"+n,at(25+i*69,72,65,25),n+" MP",Math.abs(state.targetMP-n)<.005));
            slider("baseMPSlider",at(25,105,550,22),state.targetMP,MP_MIN,MP_MAX);
            text("0.1 MP",25*s,y+130*s,10,C.muted);
            text("4 MP",300*s,y+130*s,10,C.muted,400,"center");
            text("30 MP",575*s,y+130*s,10,C.muted,400,"right");
        }
    }
    if(compact){
        drawBaseMP(L.mp,true);
        box(L.footer,gradient(L.footer,C.panel,C.panelBottom),C.border,8);
        const fy=L.footer.y+L.footer.h/2;
        glyph("bolt",27*s,fy,14);
        text("Auto",43*s,fy,11,C.muted,600);
        toggle("autoDetectToggle",within(L.footer,64,5,34,20),p.autoDetect);
        const rules=feedback.auto.split(" · ").slice(1).join(" · ");
        // Keep automation and warnings independently visible. The full message
        // is readable in a details dialog and announced to assistive technology.
        text(rules.length>32?rules.slice(0,29)+"…":rules,125*s,fy,11,p.autoDetect?C.green:C.muted,500,"left",235*s);
        const statusRect=within(L.footer,360,4,204,22);
        register("workspaceStatusBtn",statusRect);
        box(statusRect,feedback.warning?"#362d21":"#213b34",feedback.warning?"#a88a53":"#63a687",7);
        text(feedback.short+" · Details",statusRect.x+statusRect.w/2,statusRect.y+statusRect.h/2,11,feedback.warning?"#f1cf94":C.green,550,"center",statusRect.w-12*s);
        ctx.restore();
        return L;
    }
    box(L.feedback,warning?"#362d21":C.inset,warning?"#a88a53":C.border,7);
    if(warning){register("workspaceStatusBtn",L.feedback);text(feedback.short+" — open details",L.feedback.x+10*s,L.feedback.y+L.feedback.h/2,11,"#f1cf94",500,"left",L.feedback.w-20*s);}
    else text("Drag handles · Shift: snap to preset  |  MP lock applies to format changes",L.feedback.x+10*s,L.feedback.y+L.feedback.h/2,11,C.muted,500,"left",L.feedback.w-20*s);
    box(L.tabs,C.inset,C.border,8);
    TABS.forEach((id,i)=>{
        const r=within(L.tabs,2+i*191,2,189,30);
        register("tab_"+id,r);
        box(r,id===tab?C.active:C.fieldBottom,id===tab?C.blue:C.border,6,id===tab?1.3:1);
        text(id[0].toUpperCase()+id.slice(1),r.x+r.w/2,r.y+r.h/2,13,id===tab?C.text:C.muted,id===tab?650:500,"center");
    });
    box(L.panel,gradient(L.panel,C.panel,C.panelBottom),C.border,8);
    panelControl=true;
    const py=L.panel.y;
    const at=(x,y,w,h)=>within(L.panel,x-13,y,w,h);
    const caption=(t,x,y,size=11)=>text(t,x*s,py+y*s,size,C.muted);
    if(tab==="resolution"){
        drawBaseMP(L.panel);
        caption("Model profile",25,149);caption("Exact size preset",218,149);caption("Base alignment",436,149);
        field("categoryDropdown",at(25,161,185,28),p.selectedCategory||"Choose profile",{arrow:true});
        field("presetDropdown",at(218,161,210,28),p.selectedPreset||"Choose exact size",{arrow:true,disabled:!p.selectedCategory});
        field("baseAlignmentDropdown",at(436,161,139,28),p.baseAlignment? p.baseAlignment+" px":"Auto · "+step+" px",{arrow:true});
        caption("Actual output: "+width+" × "+height+"  ·  "+state.actualMP.toFixed(2)+" MP",25,207,12);
        text("Actual · "+ratioLabel(width/Math.max(1,height)),575*s,py+(207)*s,10,C.muted,500,"right");
        // Preserve the existing direct dimension lock as an explicit optional
        // control; this applies only to numeric dimension editing.
        check("aspectLockBtn",at(25,216,17,17),p.aspectLock);
        caption("Lock ratio for numeric width/height edits",47,224,10);
    }else if(tab==="scaling"){
        caption("Choose output factor independently of the base size",25,16,12);
        const list=[
            {radio:"upscaleRadio",btn:"scaleBtn",slider:"scaleSlider",value:"scaleValueArea",label:"Multiplier",mode:"manual",v:p.upscaleValue,min:p.scaling_slider_min,max:p.scaling_slider_max,display:Number(p.upscaleValue||0).toFixed(2)+"×"},
            {radio:"resolutionRadio",btn:"resolutionBtn",dropdown:"resolutionDropdown",value:"resolutionValueArea",label:"Target resolution (16:9 equivalent)",mode:"resolution",display:"× "+Number(controller.calculateScaleFactor("resolution")).toFixed(2)},
            {radio:"megapixelsRadio",btn:"megapixelsBtn",slider:"megapixelsSlider",value:"megapixelsValueArea",label:"Target megapixels",mode:"megapixels",v:p.targetMegapixels,min:p.megapixels_slider_min,max:p.megapixels_slider_max,display:Number(p.targetMegapixels||0).toFixed(2)+" MP"}
        ];
        list.forEach((r,i)=>{
            const y=34+i*55;
            radio(r.radio,at(24,y,20,22),p.rescaleMode===r.mode);
            caption(r.label,50,y+11,12);
            const d=controller.calculateScalingPreview(r.mode);
            text(d?Math.round(d.width)+" × "+Math.round(d.height):"—",575*s,py+(y+11)*s,12,C.green,550,"right");
            if(r.dropdown)field(r.dropdown,at(50,y+24,350,25),p.targetResolution+"p",{arrow:true});
            else slider(r.slider,at(50,y+24,350,25),r.v,r.min,r.max);
            field(r.value,at(410,y+24,90,25),r.display);
            button(r.btn,at(510,y+24,65,25),"Apply");
        });
        check("preserveScalingRatioCheckbox",at(25,205,20,22),p.preserveScalingRatio);caption("Prioritize ratio",50,216);
        check("preserveScalingSnapCheckbox",at(210,205,20,22),p.preserveScalingSnap);caption("Prioritize alignment",235,216);
        field("snapStepDropdown",at(430,205,145,22),"Snap: "+p.snapValue+" px",{arrow:true});
    }else{
        caption("Detect connected image",25,20,13);
        toggle("autoDetectToggle",at(232,9,38,22),p.autoDetect);
        chip(live?"detectedInfo":null,at(289,7,286,26),live?statusInfo.label+": "+detected.width+" × "+detected.height:statusInfo.label,statusInfo.live);
        caption("Run now",25,46,11);text("Automatic",575*s,py+(46)*s,11,C.muted,500,"right");
        const rules=[
            ["autoFitBtn","autoFitCheckbox","⌑","Fit to preset",p.autoFitOnChange],
            ["autoResizeBtn","autoResizeCheckbox","↗","Resize using scaling",p.autoResizeOnChange],
            ["autoSnapBtn","autoSnapCheckbox","⠿","Snap to alignment",p.autoSnapOnChange],
            ["autoCalcBtn","customCalcCheckbox","▱","Apply model rules",p.useCustomCalc]
        ];
        rules.forEach(([btn,checkKey,icon,name,on],i)=>{
            const r=at(25,57+i*39,550,34),disabled=isManualControlDisabled(btn,p);
            box(r,gradient(r,C.field,C.fieldBottom),hovered(btn)?C.lavender:C.border,6);
            register(btn,{x:r.x,y:r.y,w:r.w-48*s,h:r.h});glyph(icon,r.x+17*s,r.y+r.h/2,15,disabled?C.disabled:C.muted);
            text(name,r.x+34*s,r.y+r.h/2,12,disabled?C.disabled:C.text,500);
            check(checkKey,{x:r.x+r.w-45*s,y:r.y,w:45*s,h:r.h},on,disabled);
        });
        caption("Automation replaces the base dimensions and resets the MP budget.",25,224,10);
    }
    panelControl=false;

    box(L.footer,gradient(L.footer,C.panel,C.panelBottom),C.border,8);
    const fy=L.footer.y+L.footer.h/2;
    glyph("image",27*s,fy,15);text("Output:",43*s,fy,11,C.text,650);text(factor.toFixed(2)+"×",97*s,fy,12,C.green,700,"left",45*s);text("(rescale)",145*s,fy,10,C.muted);
    line(218*s,L.footer.y+8*s,218*s,L.footer.y+L.footer.h-8*s);
    const status=workspaceStatus(p);
    glyph("bolt",236*s,fy,17);text("Automation:",250*s,fy,11,C.text,650);
    text(status.auto,337*s,fy,10,p.autoDetect?C.green:C.muted,500,"left",165*s);
    chip(null,{x:508*s,y:L.footer.y+9*s,w:69*s,h:24*s},statusInfo.footer,statusInfo.green);
    ctx.restore();
    return L;
}
