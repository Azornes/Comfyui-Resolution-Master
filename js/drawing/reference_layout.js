import { formatFrame } from "../canvas/format_model.js";

// Initial host width only; workspace layout is intrinsic CSS grid/flex geometry.
export const REFERENCE_WIDTH = 600;
export const REFERENCE_MIN_WIDTH = 560;
export function latentLabel(value) {
    return value === "latent_auto" ? "LAT Auto" : value === "latent_128x16" ? "LAT 128×16" : "LAT 4×8";
}

// All measurements and positions are unscaled CSS pixels. Leave clearance
// for the 22px format handles and their native focus outlines.
export function workspaceLayout(plot,ratio,measure){
    const edge=8,gap=16,padding=18;
    let region={x:plot.x,y:plot.y,w:Math.max(1,plot.w-measure.height.w-edge),
        h:Math.max(1,plot.h-Math.max(measure.width.h,measure.scale.h,measure.batch.h)-edge)};
    let frame=formatFrame(region,ratio,padding);
    const cx=()=>frame.x+frame.w/2,cy=()=>frame.y+frame.h/2;
    const {w,h}=measure.center;
    let center={x:cx(),y:cy(),placement:"inside"};
    if(frame.w<w+2*gap||frame.h<h+2*gap){
        if(frame.w<w+2*gap&&frame.x-gap-w>=plot.x+edge){
            center={x:frame.x-gap-w/2,y:cy(),placement:"left"};
        }else if(frame.y-gap-h>=plot.y+edge){
            center={x:cx(),y:frame.y-gap-h/2,placement:"above"};
        }else{
            // Reserve a real label band rather than distorting a thin frame.
            const reserve=h+gap+edge;
            region={...region,y:region.y+reserve,h:Math.max(1,region.h-reserve)};
            frame=formatFrame(region,ratio,padding);
            center={x:cx(),y:plot.y+edge+h/2,placement:"above"};
        }
    }
    return {plot:region,frame,center,width:{x:cx(),y:frame.y+frame.h+gap},height:{x:frame.x+frame.w+gap+measure.height.w/2,y:cy()}};
}
