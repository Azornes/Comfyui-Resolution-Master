import { formatFrame,formatState,ratioLabel } from "../canvas/format_model.js";
import { resolveCanvasTheme } from "./canvas_theme.js";

// All geometry comes from the requested aspect; pixels and MP are not inputs.
export function drawFormatFrame(controller,ctx,plot,scale=1,C=resolveCanvasTheme(ctx)){
    const p=controller.node.properties,s=scale;
    const state=controller.getFormatState?.()??formatState(p,controller.widthWidget?.value??p.valueX,controller.heightWidget?.value??p.valueY);
    const frame=formatFrame(plot,state.ratio,19*s);
    controller.formatGeometry={plot,frame};
    controller.lastCanvasBounds=plot;
    ctx.save();
    ctx.beginPath();ctx.roundRect(plot.x,plot.y,plot.w,plot.h,C.nodeRadius*s);
    ctx.fillStyle=C.inset;ctx.fill();ctx.strokeStyle=C.border;ctx.lineWidth=1.2*s;ctx.stroke();
    ctx.clip();
    if(p.canvas_dots!==false){
        ctx.fillStyle=C.border;
        for(let x=plot.x+9*s;x<plot.x+plot.w;x+=11*s)for(let y=plot.y+9*s;y<plot.y+plot.h;y+=11*s){
            ctx.beginPath();ctx.arc(x,y,.65*s,0,Math.PI*2);ctx.fill();
        }
    }
    ctx.save();ctx.globalAlpha*=.13;ctx.fillStyle=C.frameAccent;ctx.fillRect(frame.x,frame.y,frame.w,frame.h);ctx.restore();
    ctx.strokeStyle=C.frameAccent;ctx.lineWidth=2*s;ctx.strokeRect(frame.x,frame.y,frame.w,frame.h);
    const cx=frame.x+frame.w/2,cy=frame.y+frame.h/2;
    ctx.save();ctx.globalAlpha*=.23;ctx.strokeStyle=C.frameAccent;ctx.lineWidth=s;
    ctx.setLineDash([4*s,5*s]);ctx.beginPath();ctx.moveTo(cx,frame.y);ctx.lineTo(cx,frame.y+frame.h);ctx.moveTo(frame.x,cy);ctx.lineTo(frame.x+frame.w,cy);ctx.stroke();ctx.restore();
    ctx.font="600 "+(22*C.baseFont/12*s)+"px "+C.fontFamily;ctx.textAlign="center";ctx.textBaseline="middle";
    ctx.fillStyle=C.text;ctx.fillText(ratioLabel(state.ratio),cx,cy,Math.max(1,plot.w-20*s));
    const handles=[
        ["formatHandleX",frame.x+frame.w,cy,C.text],
        ["formatHandleLeft",frame.x,cy,C.text],
        ["formatHandleY",cx,frame.y,C.frameAccent],
        ["formatHandleBottom",cx,frame.y+frame.h,C.frameAccent]
    ];
    // Avoid overlapping opposing handles for very narrow formats: the two
    // orthogonal axes remain operable using the non-overlapping handles.
    for(const [key,x,y,color] of handles){
        if(key==="formatHandleLeft"&&frame.w<20*s)continue;
        if(key==="formatHandleBottom"&&frame.h<20*s)continue;
        const radius=5*s;
        ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);ctx.fillStyle=controller.hoverElement===key?C.text:color;ctx.fill();ctx.strokeStyle=C.inset;ctx.lineWidth=1.5*s;ctx.stroke();
        controller.controls[key]={x:x-11*s,y:y-11*s,w:22*s,h:22*s};
    }
    ctx.restore();
    return frame;
}
