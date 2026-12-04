import { referenceLayout, PALETTE as C, latentLabel, REFERENCE_FONT } from "./reference_layout.js";
import { referenceStatus } from "./reference_status.js";
import { aspectRatioString } from "../canvas/aspect_ratio_math.js";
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
export function drawReferenceWorkspace(controller, ctx, startY, extraHeight = 0) {
    const node = controller.node, p = node.properties;
    const L = referenceLayout((controller.getWorkspaceSize?.()??node.size)[0], startY, extraHeight), s = L.scale;
    const { rect } = L;
    const extra = Math.max(0,extraHeight) / s;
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
    const register = (key, r) => { if (key) controls[key] = r; return r; };
    const hovered = key => controller.hoverElement === key;
    function box(r, fill, border = null, radius = 7, lineWidth = 1) {
        ctx.beginPath(); ctx.roundRect(r.x,r.y,r.w,r.h,radius*s);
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
        const t=max>min?Math.max(0,Math.min(1,(Number(value)-min)/(max-min))):0;
        const track={x:r.x,y:r.y+r.h/2-3*s,w:r.w,h:6*s};box(track,C.inset,null,3);
        if(t>0)box({...track,w:track.w*t},C.blue,null,3);
        const x=r.x+r.w*t,y=r.y+r.h/2;
        ctx.beginPath();ctx.arc(x,y,7*s,0,Math.PI*2);ctx.fillStyle=C.blue;ctx.fill();ctx.strokeStyle=C.inset;ctx.lineWidth=s;ctx.stroke();
        controller.sliderKnobAreas[key]={x:x-9*s,y:y-9*s,w:18*s,h:18*s};
    }
    const label=(t,x,y,size=11)=>text(t,x*s,startY+(y+extra)*s,size,C.muted);
    function cardHeading(r,title,icon,lines) {
        glyph(icon,r.x+20*s,r.y+18*s,16);
        text(title,r.x+34*s,r.y+18*s,15,C.text,650,"left",r.w-42*s);
        lines.forEach((t,i)=>text(t,r.x+10*s,r.y+(38+i*12)*s,10,C.muted,400,"left",r.w-20*s));
        line(r.x+10*s,r.y+62*s,r.x+r.w-10*s,r.y+62*s);
    }

    ctx.save();
    // Shell and top header. The existing graph title bar is deliberately not painted over.
    box(L.shell,gradient(L.shell,C.background,C.backgroundBottom),C.rim,14,1.8);
    const icon=rect(21,21,38,38);box(icon,gradient(icon,C.field,C.fieldBottom),C.border,8);
    glyph("crop",icon.x+icon.w/2,icon.y+icon.h/2,25);
    text("Resolution Master",67*s,startY+30*s,22,C.text,700,"left",285*s);
    text("Control image resolution, aspect ratio, and scaling",67*s,startY+52*s,11,C.muted,400,"left",280*s);
    chip(live?"liveHeaderBtn":null,rect(353,26,118,26),live?statusInfo.label+": "+detected.width+" × "+detected.height:statusInfo.label,statusInfo.live);
    chip("headerLatValueArea",rect(482,26,67,26),latent);
    button("menuBtn",rect(560,23,23,31),"⋮");

    // Resolution frame: use the existing mathematical canvas drawing and real drag controls.
    box(L.plot,C.inset,C.border,11,1.3);
    const plotPadding=14*s;
    controller.draw2DCanvas(ctx,L.plot.x+plotPadding/2,L.plot.y+plotPadding/2,L.plot.w-plotPadding,L.plot.h-plotPadding,0,true);
    box(L.metrics,gradient(L.metrics,"#20242d",C.backgroundBottom),C.border,11,1.3);
    const rows=[
        ["↔","Width",width,C.width,"widthValueArea"],
        ["↕","Height",height,C.height,"heightValueArea"],
        ["⌑","Ratio",aspectRatioString(width||1,height||1),C.muted,null],
        ["▧","Size",(width*height/1e6).toFixed(2)+" MP",C.muted,null],
        ["↗","Output",factor.toFixed(2)+"×",C.green,null],
        ["▱","Batch",batch,C.muted,"batchSizeValueArea"],
        ["▦","Latent",latent,C.height,"latValueArea"]
    ];
    rows.forEach(([icon,name,value,color,key],i)=>{
        const x=L.metrics.x+16*s,y=L.metricRows[i].y;
        if(i>0)line(x,y-19*s,L.metrics.x+L.metrics.w-16*s,y-19*s);
        glyph(icon,x+10*s,y,15);
        text(name,x+36*s,y,13,C.muted);
        text(value,L.metrics.x+L.metrics.w-16*s,y,16,color,650,"right",L.metrics.w-100*s);
        if(key)register(key,{x:L.metrics.x+8*s,y:y-15*s,w:L.metrics.w-16*s,h:30*s});
    });
    if(modelConnected)text("Model: checked on execution",L.metrics.x+16*s,L.metrics.y+L.metrics.h-12*s,9,C.muted);

    // Canvas limits are display limits, not the valid image-size contract.
    if(width>p.canvas_max_x||height>p.canvas_max_y||width<p.canvas_min_x||height<p.canvas_min_y){
        text("Size outside canvas range",L.plot.x+L.plot.w/2,L.plot.y+13*s,10,C.muted,550,"center",L.plot.w-14*s);
    }

    // All three panels are visible at the same time: no tabs or accordion behavior.
    L.cards.forEach(r=>box(r,gradient(r,C.panel,C.panelBottom),C.border,9));
    const [base,scale,auto]=L.cards;
    cardHeading(base,"Base Size","⌑",["Set the base resolution and ratio"]);
    cardHeading(scale,"Scaling","↗",["Scale by multiplier, target res, or","megapixels"]);
    cardHeading(auto,"Automation","✧",["Automate using the connected","image and rules"]);
    label("Model Profile",24,491);
    field("categoryDropdown",rect(24,502+extra,168,28),p.selectedCategory||"Choose profile",{arrow:true});
    label("Resolution Preset",24,544);
    field("presetDropdown",rect(24,555+extra,168,28),p.selectedPreset||"Choose preset",{arrow:true,disabled:!p.selectedCategory});
    label("Width",24,606);label("Height",130,606);
    function dimension(axis,x,value) {
        const key=axis==="Width"?"baseWidth":"baseHeight";
        const r=rect(x,618+extra,64,28);
        field(key+"ValueArea",r,value);
        const main={x:r.x,y:r.y,w:r.w-17*s,h:r.h};
        register(key+"ValueArea",main);
        const up={x:r.x+r.w-17*s,y:r.y,w:17*s,h:14*s};
        const down={...up,y:up.y+up.h};
        register(key+"UpBtn",up);register(key+"DownBtn",down);
        glyph("▴",up.x+up.w/2,up.y+up.h/2,10);glyph("▾",down.x+down.w/2,down.y+down.h/2,10);
    }
    dimension("Width",24,width);dimension("Height",130,height);
    const lock=rect(98,620+extra,23,24);
    button("aspectLockBtn",lock,"",{active:!!p.aspectLock});
    glyph(p.aspectLock?"lock":"unlock",lock.x+lock.w/2,lock.y+lock.h/2,14,p.aspectLock?C.blue:C.muted);
    const swap=rect(24,663+extra,82,30);
    button("swapBtn",swap,"");
    glyph("swap",swap.x+17*s,swap.y+swap.h/2,15);
    text("Swap",swap.x+31*s,swap.y+swap.h/2,12,C.text,500);
    label("Snap Step",130,656);
    field("snapStepDropdown",rect(130,665+extra,64,28),p.snapValue,{arrow:true});

    const rowsScale=[
        {radio:"upscaleRadio",btn:"scaleBtn",slider:"scaleSlider",value:"scaleValueArea",label:"Multiplier",mode:"manual",v:p.upscaleValue,min:p.scaling_slider_min,max:p.scaling_slider_max,display:Number(p.upscaleValue||0).toFixed(2)+"×"},
        {radio:"resolutionRadio",btn:"resolutionBtn",dropdown:"resolutionDropdown",value:"resolutionValueArea",label:"Target Resolution (16:9)",mode:"resolution",display:"× "+Number(controller.calculateScaleFactor("resolution")).toFixed(2)},
        {radio:"megapixelsRadio",btn:"megapixelsBtn",slider:"megapixelsSlider",value:"megapixelsValueArea",label:"Megapixels",mode:"megapixels",v:p.targetMegapixels,min:p.megapixels_slider_min,max:p.megapixels_slider_max,display:Number(p.targetMegapixels||0).toFixed(2)+" MP"}
    ];
    rowsScale.forEach((r,i)=>{
        const y=482+i*63+extra;
        radio(r.radio,rect(217,y,17,20),p.rescaleMode===r.mode);
        text(r.label,239*s,startY+(y+10)*s,11,C.text,550,"left",(i===1?158:77)*s);
        const d=controller.calculateScalingPreview(r.mode);
        // Preview is the explicit one-shot apply action; radio affects only factor output.
        const preview=rect(i===1?294:316,y+(i===1?19:0),i===1?102:80,18);
        text(d?Math.round(d.width)+" × "+Math.round(d.height):"—",preview.x+preview.w,preview.y+preview.h/2,10,C.muted,400,"right",preview.w);
        // Explicit apply affordance, separate from the preview and output radio.
        const applyRect=rect(370,y+27+(i===1?7:0),26,24);
        button(r.btn,applyRect,"Set");
        const controlY=y+(i===1?34:27);
        if(r.dropdown)field(r.dropdown,rect(222,controlY,97,24),p.targetResolution+"p",{arrow:true});
        else slider(r.slider,rect(222,controlY,108,24),r.v,r.min,r.max);
        field(r.value,rect(326,controlY,40,24),r.display);
        if(i<2)line(220*s,startY+(y+60)*s,396*s,startY+(y+60)*s);
    });
    const checkY=690+extra;
    check("preserveScalingRatioCheckbox",rect(219,checkY,17,18),p.preserveScalingRatio);
    text("Prioritize ratio",239*s,startY+(checkY+9)*s,9,C.muted);
    check("preserveScalingSnapCheckbox",rect(311,checkY,17,18),p.preserveScalingSnap);
    text("Prioritize snap",331*s,startY+(checkY+9)*s,9,C.muted,400,"left",65*s);

    text("Detect connected image",425*s,startY+(497+extra)*s,10,C.muted,400,"left",116*s);
    toggle("autoDetectToggle",rect(546,486+extra,33,18),p.autoDetect);
    chip(live?"detectedInfo":null,rect(423,517+extra,156,25),live?statusInfo.label+": "+detected.width+" × "+detected.height:statusInfo.label,statusInfo.live);
    const rules=[
        ["autoFitBtn","autoFitCheckbox","⌑","Fit to preset",p.autoFitOnChange],
        ["autoResizeBtn","autoResizeCheckbox","↗","Resize",p.autoResizeOnChange],
        ["autoSnapBtn","autoSnapCheckbox","⠿","Snap to step",p.autoSnapOnChange],
        ["autoCalcBtn","customCalcCheckbox","▱","Model rules",p.useCustomCalc]
    ];
    rules.forEach(([btn,checkKey,icon,name,on],i)=>{
        const y=554+i*35+extra,r=rect(423,y,156,30),disabled=isManualControlDisabled(btn,p);
        box(r,gradient(r,C.field,C.fieldBottom),hovered(btn)?C.lavender:C.border,6);
        register(btn,{x:r.x,y:r.y,w:r.w-30*s,h:r.h});
        glyph(icon,r.x+15*s,r.y+r.h/2,15,disabled?C.disabled:C.muted);
        text(name,r.x+28*s,r.y+r.h/2,12,disabled?C.disabled:C.text,500,"left",r.w-64*s);
        check(checkKey,{x:r.x+r.w-29*s,y:r.y,w:29*s,h:r.h},on,disabled);
    });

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
