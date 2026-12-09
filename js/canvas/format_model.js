// Pure format and pixel-budget model. No host, DOM, or backend dependencies.
import { gcd } from "./aspect_ratio_math.js";
export const MP_MIN=0.1, MP_MAX=30, MP_STEP=0.1;
export const TABS=Object.freeze(["resolution","scaling","automation"]);
export const TAB_LABELS=Object.freeze({resolution:"Resolution",scaling:"Output Scaling",automation:"Automation"});
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const finite=(v,f)=>Number.isFinite(Number(v))&&Number(v)>0?Number(v):f;
const pairs=["1:3","9:21","5:12","1:2","9:16","4:7","10:16","2:3","13:19","3:4","7:9","4:5"];
const invert=s=>s.split(":").reverse().join(":");
export const FORMAT_GROUPS=Object.freeze([
    Object.freeze({label:"Landscape",ratios:Object.freeze(pairs.map(invert).reverse())}),
    Object.freeze({label:"Portrait",ratios:Object.freeze(pairs.slice().reverse())})
]);
export const FORMAT_PRESETS=Object.freeze(["1:1",...FORMAT_GROUPS.flatMap(g=>g.ratios)]);
export function parseRatio(value){
    const str=String(value).trim();
    if(!/^\d+(?:\.\d+)?(?:\s*[:/]\s*\d+(?:\.\d+)?)?$/.test(str))return null;
    const [a,b=1]=str.split(/[:/]/).map(Number),ratio=a/b;
    return Number.isFinite(ratio)&&ratio>=1/32&&ratio<=32?ratio:null;
}
export function ratioLabel(ratio){
    const match=FORMAT_PRESETS.find(s=>Math.abs(parseRatio(s)/ratio-1)<1e-6);
    if(match)return match;
    return ratio>=1?Number(ratio.toFixed(3))+":1":"1:"+Number((1/ratio).toFixed(3));
}
export function formatState(props,width,height){
    const w=finite(width,512),h=finite(height,512);
    return {ratio:finite(props.formatRatio,w/h),targetMP:finite(props.baseTargetMegapixels,w*h/1e6),actualMP:w*h/1e6,locked:!!props.megapixelLock,width:w,height:h};
}
// Base alignment is independent of the legacy scaling/automation snap step.
// Zero uses the known manual divisor or provisional 8px for Auto; explicit alignment constrains requested pixels.
export function alignmentFor(props,latentType){
    const latent=latentType==="latent_128x16"?16:8;
    const snap=Number(props.baseAlignment??0);
    if(snap===0)return latent;
    if(!Number.isInteger(snap)||snap<1||snap>32768)return null;
    const step=snap/gcd(snap,latent)*latent;
    return step<=32768?step:null;
}
export function formatErrors(width,height,ratio,targetMP){
    return {shape:Math.abs(Math.log(width/height/ratio)),area:Math.abs(Math.log(width*height/(targetMP*1e6)))};
}
export function solveFormat(ratio,targetMP,step){
    if(!Number.isFinite(ratio)||ratio<1/32||ratio>32||!Number.isFinite(targetMP)||targetMP<MP_MIN||targetMP>MP_MAX||!Number.isInteger(step)||step<1||step>32768)return null;
    const limit=Math.floor(32768/step),pixels=targetMP*1e6;
    const areaTolerance=1.10,shapeTolerance=1.05;
    // Search every feasible width; the tolerance bounds dramatically narrow
    // this range. For each width the convex log-cost is minimized at the
    // ratio-optimal height (shape carries twice the area weight).
    const idealW=Math.sqrt(pixels*ratio)/step;
    const minA=Math.max(1,Math.ceil(idealW/Math.sqrt(areaTolerance*shapeTolerance)-1e-10));
    const maxA=Math.min(limit,Math.floor(idealW*Math.sqrt(areaTolerance*shapeTolerance)+1e-10));
    let best=null,score=Infinity;
    for(let a=minA;a<=maxA;a++){
        const minB=Math.max(1,Math.ceil(Math.max(pixels/(step*step*a*areaTolerance),a/(ratio*shapeTolerance))-1e-10));
        const maxB=Math.min(limit,Math.floor(Math.min(pixels*areaTolerance/(step*step*a),a*shapeTolerance/ratio)+1e-10));
        if(minB>maxB)continue;
        for(const b of new Set([clamp(Math.floor(a/ratio),minB,maxB),clamp(Math.ceil(a/ratio),minB,maxB)])){
            const w=a*step,h=b*step,{shape,area}=formatErrors(w,h,ratio,targetMP);
            if(shape>Math.log(shapeTolerance)+1e-10||area>Math.log(areaTolerance)+1e-10)continue;
            const cost=area+2*shape;
            if(cost<score-1e-12||(Math.abs(cost-score)<1e-12&&w*h<(best?.width*best?.height||Infinity))){score=cost;best={width:w,height:h};}
        }
    }
    return best;
}
export function targetForRatio(state,ratio,longEdge=Math.max(state.width,state.height)){
    return state.locked?state.targetMP:clamp(longEdge*longEdge*Math.min(ratio,1/ratio)/1e6,MP_MIN,MP_MAX);
}
export function normalizeTargetMP(value){
    const n=Number(value);
    return Number.isFinite(n)?Math.round(clamp(n,MP_MIN,MP_MAX)*10)/10:null;
}
// Invertible piecewise scale: half the track covers 0.1–4 MP.
export function mpFromPosition(t){
    t=clamp(t,0,1);
    return t<=.5?MP_MIN+t*2*(4-MP_MIN):4+(t-.5)*2*(MP_MAX-4);
}
export function mpPosition(mp){
    mp=clamp(mp,MP_MIN,MP_MAX);
    return mp<=4?(mp-MP_MIN)/(4-MP_MIN)/2:.5+(mp-4)/(MP_MAX-4)/2;
}
export function dimensionIntent(props,width,height,intent=null,forceExact=false){
    const changed=width!==props.valueX||height!==props.valueY;
    if(intent){
        props.formatRatio=intent.ratio;
        props.baseTargetMegapixels=intent.targetMP;
        props.formatLongEdge=intent.longEdge??Math.sqrt(intent.targetMP*1e6*Math.max(intent.ratio,1/intent.ratio));
        props.formatSizing="target";
    }else if(forceExact||changed||!props.formatRatio||!props.baseTargetMegapixels){
        props.formatRatio=width/height;props.baseTargetMegapixels=width*height/1e6;
        props.formatLongEdge=Math.max(width,height);props.formatSizing="exact";
    }
    if(!props.formatLongEdge)props.formatLongEdge=props.formatSizing==="target"?Math.sqrt(props.baseTargetMegapixels*1e6*Math.max(props.formatRatio,1/props.formatRatio)):Math.max(width,height);
    if(changed)props.selectedPreset=null;
}
export function formatFrame(plot,ratio,padding){
    const w=Math.max(1,plot.w-2*padding),h=Math.max(1,plot.h-2*padding);
    const aspect=finite(ratio,1);
    // Smooth fourth-norm fit. Both axes react continuously even when the
    // frame is close to a bounding edge; no MP input is involved.
    const height=1/Math.pow(Math.pow(aspect/w,4)+Math.pow(1/h,4),.25),width=height*aspect;
    return {x:plot.x+(plot.w-width)/2,y:plot.y+(plot.h-height)/2,w:width,h:height};
}
export function ratioFromGesture(ratio,axis,delta,extent,snap=false){
    const raw=clamp(ratio*Math.exp((axis==="x"?1:-1)*delta/Math.max(1,extent)*5),1/32,32);
    if(snap){
        const presets=FORMAT_PRESETS.map(parseRatio);
        return presets.reduce((best,n)=>Math.abs(Math.log(n/raw))<Math.abs(Math.log(best/raw))?n:best,presets[0]);
    }
    return clamp(Math.round(raw*10000)/10000,1/32,32);
}
