// The interactive editor preserves the edited axis where possible. Exact integer
// ratios can require huge jumps, so fall back to rounding the companion axis.
// Explicit model/preset/scaling calculations retain their existing semantics.
export function editDimensions({width,height,axis,value,locked=false,ratio}){
    const limit=(v,min,max)=>Math.max(min,Math.min(max,Math.round(v)));
    const minW=64,maxW=32768,minH=64,maxH=32768;
    const w=Number(width),h=Number(height),target=Number(value);
    if(!Number.isFinite(target))return {width:w,height:h};
    if(!locked)return axis==="width"?{width:limit(target,minW,maxW),height:h}:{width:w,height:limit(target,minH,maxH)};
    const aspect=Number.isFinite(ratio)&&ratio>0?ratio:Math.max(1,w)/Math.max(1,h);
    const lo=axis==="width"?Math.max(minW,minH*aspect):Math.max(minH,minW/aspect);
    const hi=axis==="width"?Math.min(maxW,maxH*aspect):Math.min(maxH,maxW/aspect);
    if(Math.ceil(lo)>Math.floor(hi))return {width:limit(w,minW,maxW),height:limit(h,minH,maxH)};
    const a=limit(target,Math.ceil(lo),Math.floor(hi));
    // Preserve simple ratios exactly when the adjustment is at most one pixel.
    const companion=axis==="width"?a/aspect:a*aspect;
    const c=axis==="width"?limit(companion,minH,maxH):limit(companion,minW,maxW);
    for(const delta of [0,-1,1]){
        const v=a+delta;
        if(v<lo||v>hi)continue;
        const other=axis==="width"?v/aspect:v*aspect;
        if(Math.abs(other-Math.round(other))<1e-8)
            return axis==="width"?{width:v,height:Math.round(other)}:{width:Math.round(other),height:v};
    }
    return axis==="width"?{width:a,height:c}:{width:c,height:a};
}
