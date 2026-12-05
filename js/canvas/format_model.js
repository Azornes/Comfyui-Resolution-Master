// Pure format and pixel-budget model. No host, DOM, or backend dependencies.
export const MP_MIN=0.1, MP_MAX=30, MP_STEP=0.1;
export const TABS=Object.freeze(["resolution","scaling","automation"]);
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const finite=(v,f)=>Number.isFinite(Number(v))&&Number(v)>0?Number(v):f;
const gcd=(a,b)=>{while(b){[a,b]=[b,a%b]}return a;};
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
export function alignmentFor(props,latentType){
    const latent=latentType==="latent_128x16"?16:8;
    const snap=clamp(Math.round(finite(props.snapValue,latent)),1,32768);
    const step=snap/gcd(snap,latent)*latent;
    // Incompatible alignment cannot yield a valid positive dimension.
    return step<=32768?step:latent;
}
export function solveFormat(ratio,targetMP,step){
    ratio=finite(ratio,1);targetMP=finite(targetMP,1);
    step=clamp(Math.round(finite(step,8)),1,32768);
    const limit=Math.floor(32768/step),pixels=targetMP*1e6;
    const idealW=Math.sqrt(pixels*ratio)/step,idealH=Math.sqrt(pixels/ratio)/step;
    const nearby=n=>[...new Set(Array.from({length:7},(_,i)=>clamp(Math.round(n)+i-3,1,limit)))];
    let best=null,score=Infinity;
    const consider=(a,b)=>{
        const w=a*step,h=b*step;
        const areaError=Math.abs(Math.log(w*h/pixels)),shapeError=Math.abs(Math.log(w/h/ratio));
        // Shape is the editor's primary intent; area remains the secondary target.
        // Penalize both, without jumping to distant exact multiples.
        const cost=areaError+2*shapeError;
        if(cost<score-1e-12||(Math.abs(cost-score)<1e-12&&w*h<(best?.width*best?.height||Infinity))){score=cost;best={width:w,height:h};}
    };
    for(const a of nearby(idealW))for(const b of new Set([...nearby(idealH),...nearby(a/ratio),...nearby(pixels/(step*step*a))]))consider(a,b);
    for(const b of nearby(idealH))for(const a of new Set([...nearby(idealW),...nearby(b*ratio),...nearby(pixels/(step*step*b))]))consider(a,b);
    return best;
}
export function targetForRatio(state,ratio){
    if(state.locked)return state.targetMP;
    const edge=Math.max(state.width,state.height);
    return clamp(edge*edge*Math.min(ratio,1/ratio)/1e6,MP_MIN,MP_MAX);
}
export function normalizeTargetMP(value){
    const n=Number(value);
    return Number.isFinite(n)?Math.round(clamp(n,MP_MIN,MP_MAX)*10)/10:null;
}
export function formatFrame(plot,ratio,padding){
    const w=Math.max(1,plot.w-2*padding),h=Math.max(1,plot.h-2*padding);
    const aspect=finite(ratio,1),width=Math.min(w,h*aspect),height=width/aspect;
    return {x:plot.x+(plot.w-width)/2,y:plot.y+(plot.h-height)/2,w:width,h:height};
}
export function ratioFromDrag(axis,frame,plot,x,y){
    const cx=plot.x+plot.w/2,cy=plot.y+plot.h/2;
    const raw=axis==="x"?2*Math.abs(x-cx)/Math.max(1,frame.h):frame.w/Math.max(1,2*Math.abs(y-cy));
    return clamp(Math.round(clamp(raw,1/32,32)*10000)/10000,1/32,32);
}
