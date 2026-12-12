// Pure format and pixel-budget model. No host, DOM, or backend dependencies.
import { isLocked } from "./resolution_math.js";
export const MP_MIN=0.1, MP_MAX=30, MP_STEP=0.1;
export const TABS=Object.freeze(["resolution","scaling","automation"]);
export const TAB_LABELS=Object.freeze({resolution:"Size",scaling:"Scale",automation:"On image change"});
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const finite=(v,f)=>Number.isFinite(Number(v))&&Number(v)>0?Number(v):f;
const pairs=["1:3","9:21","5:12","1:2","9:16","4:7","10:16","2:3","13:19","3:4","7:9","4:5"];
const invert=s=>s.split(":").reverse().join(":");
export const FORMAT_GROUPS=Object.freeze([
    Object.freeze({label:"Landscape",ratios:Object.freeze(pairs.map(invert).reverse())}),
    Object.freeze({label:"Portrait",ratios:Object.freeze(pairs.slice().reverse())})
]);
export const FORMAT_PRESETS=Object.freeze(["1:1",...FORMAT_GROUPS.flatMap(g=>g.ratios)]);
// UI-only decimal grammar. Saved workflow values have a separate contract.
export function parseDecimal(text){
    if(!/^(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(text))return null;
    const value=Number(text.replace(",","."));
    return Number.isFinite(value)&&(value>0||!/[1-9]/.test(text))?value:null;
}
export function parseRatio(value){
    const str=String(value).trim();
    if(str.includes(",")&&str.includes("."))return null;
    const [a,b=1,...extra]=str.split(/[:/]/).map(part=>parseDecimal(part.trim()));
    if(extra.length||!(a>0&&b>0))return null;
    const ratio=a/b;
    return ratio>=1/32&&ratio<=32?ratio:null;
}
export function ratioLabel(ratio){
    const match=FORMAT_PRESETS.find(s=>parseRatio(s)===ratio);
    if(match)return match;
    const n=Number((ratio>=1?ratio:1/ratio).toFixed(3));
    const exact=ratio===(ratio>=1?n:1/n);
    return (exact?"":"≈")+(ratio>=1?n+":1":"1:"+n);
}
export function formatMP(value){
    const rounded=Number(value<.01?value.toPrecision(3):value.toFixed(2));
    return (value===rounded?"":"≈")+rounded+" MP";
}
// Presentation only: canonical intent is read from the native widget;
// the sizing solver never depends on viewport state.
export function formatState(intent,width,height){
    const w=finite(width,512),h=finite(height,512),mode=intent?.lock??"none",a=intent?.action;
    const actualRatio=w/h,actualMP=w*h/1e6;
    const ratio=mode==="ratio"?intent.target:
        a?.kind==="ratio"?a.value:
        a?.kind==="area"&&["width","height"].includes(mode)?actualRatio:
        ["area","area_ratio"].includes(a?.kind)?finite(a.ratio,actualRatio):actualRatio;
    const targetMP=mode==="mp"?intent.target/1e6:
        a?.kind==="area"?finite(a.value/1e6,actualMP):a?.kind==="area_ratio"?finite(a.area/1e6,actualMP):actualMP;
    return {ratio:finite(ratio,actualRatio),actualRatio,targetMP,actualMP,lockMode:mode,
        locked:isLocked(mode,"mp"),ratioLocked:isLocked(mode,"ratio"),widthLocked:isLocked(mode,"width"),
        heightLocked:isLocked(mode,"height"),width:w,height:h};
}
export function formatErrors(width,height,ratio,targetMP){
    return {shape:Math.abs(Math.log(width/height/ratio)),area:Math.abs(Math.log(width*height/(targetMP*1e6)))};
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
