// URC pure sizing contract. Python mirrors the sizing operations needed at execution.
// Pixel area (not megapixels) and width/height ratio are the target units.
const MAX=32768,EPS=1e-10,AREA=1.1,SHAPE=1.05;
const LOCKS=["none","width","height","ratio","mp","all"];
function positive(v){return typeof v==="number"&&Number.isFinite(v)&&v>0}

function validGrid(d){return Number.isSafeInteger(d)&&d>=1&&d<=MAX}

function validDimension(v){return Number.isSafeInteger(v)&&v>=1&&v<=MAX}

function aligned(v,d){return validDimension(v)&&v%d===0}

function nearestGrid(v,d){
    if(!positive(v)||!validGrid(d))return null;
    const value=Math.max(d,Math.min(Math.floor(MAX/d)*d,v));
    const lo=Math.floor(value/d)*d,hi=lo+d;
    return value-lo<=hi-value?lo:hi;
}

function within(value,target,tolerance){
    return positive(value)&&positive(target)&&Math.max(value/target,target/value)<=tolerance+EPS;
}

function ratioFits(w,h,r,d){
    return within(w/h,r,SHAPE)&&(Math.abs(h-w/r)<=d/2+EPS||Math.abs(w-h*r)<=d/2+EPS);
}

function closestPair(area,ratio,d,fw=null,fh=null){
    if(!positive(area)||!positive(ratio)||!validGrid(d))return null;
    const maxRatio=MAX/d*SHAPE;
    if(area<d*d/AREA||area>MAX*MAX*AREA||ratio<1/maxRatio||ratio>maxRatio)return null;
    const iw=Math.sqrt(area*ratio),ih=Math.sqrt(area/ratio);
    if(!positive(iw)||!positive(ih))return null;
    const range=Math.sqrt(AREA*SHAPE);
    let best=null;
    // Area and ratio tolerances bound both ideal-axis intervals. Enumerate
    // both anchors so a valid nearest companion is never missed.
    for(const flip of [false,true]){
        const ideal=flip?ih:iw,fixed=flip?fh:fw,otherFixed=flip?fw:fh;
        const lo=Math.max(d,Math.ceil((ideal/range-EPS)/d)*d),hi=Math.min(MAX,Math.floor((ideal*range+EPS)/d)*d);
        if(fixed!==null&&(fixed<lo||fixed>hi))continue;
        for(let a=fixed??lo;a<=(fixed??hi);a+=d){
            const bIdeal=flip?a*ratio:a/ratio;
            if(!positive(bIdeal))continue;
            const floor=Math.floor(bIdeal/d)*d;
            for(const b of [floor,floor+d]){
                if(otherFixed!==null&&b!==otherFixed||Math.abs(b-bIdeal)>d/2+EPS)continue;
                const w=flip?b:a,h=flip?a:b;
                if(!aligned(w,d)||!aligned(h,d)||!within(w*h,area,AREA)||!ratioFits(w,h,ratio,d))continue;
                const score=(w-iw)**2+(h-ih)**2,exact=Math.abs(w/h/ratio-1)<=EPS,pixels=w*h;
                // Exact aspect wins only at equal distance; smaller area,
                // then width, makes remaining ties stable across runtimes.
                if(!best||score<best.score-1e-8||Math.abs(score-best.score)<=1e-8&&
                    (exact&&!best.exact||exact===best.exact&&(pixels<best.pixels||pixels===best.pixels&&w<best.pair[0])))
                    best={pair:[w,h],score,exact,pixels};
            }
        }
    }
    return best?.pair??null;
}

function nextLock(mode,click){
    if(!LOCKS.includes(mode)||!LOCKS.includes(click))return null;
    return mode===click&&click!=="all"?"none":click;
}

function captureLock(mode,current,d,previous="none",requestedRatio=null,requestedArea=null){
    if(!LOCKS.includes(mode)||!Array.isArray(current)||current.length!==2||!current.every(validDimension)||!validGrid(d))return null;
    const [w,h]=current;
    if(mode==="width")return w;
    if(mode==="height")return h;
    if(mode==="all")return [w,h];
    if(mode==="ratio")return previous!=="all"&&positive(requestedRatio)&&ratioFits(w,h,requestedRatio,d)?requestedRatio:w/h;
    if(mode==="mp")return previous!=="all"&&within(w*h,requestedArea,AREA)?requestedArea:w*h;
    return null;
}

function legacyLockMode(old){
    return old?.megapixelLock===true?"mp":old?.aspectLock===true?"ratio":"none";
}

function resolveSize({current,lock="none",target=null,divisor:d,action,linked={},skipped}={}){
    linked??={};
    if(!Array.isArray(current)||current.length!==2||!current.every(validDimension)||!validGrid(d)||
        !LOCKS.includes(lock)||!action||!linked||typeof linked!=="object"||Array.isArray(linked)||
        (["ratio","mp"].includes(lock)&&!positive(target)))return null;
    const [W,H]=current;
    const lockW=lock==="width"||lock==="all"?W:null,lockH=lock==="height"||lock==="all"?H:null;
    const fw=Object.hasOwn(linked,"width")?linked.width:lockW,fh=Object.hasOwn(linked,"height")?linked.height:lockH;
    if((fw!==null&&!aligned(fw,d))||(fh!==null&&!aligned(fh,d))||
        (lockW!==null&&fw!==lockW)||(lockH!==null&&fh!==lockH)||
        (Object.hasOwn(linked,"width")&&fw===null)||(Object.hasOwn(linked,"height")&&fh===null))return null;
    if(action.kind==="automation"){
        // Replay one committed automatic/manual operation, not a history.
        const {base,steps,automatic}=action,order=["detect","preset","resize"];
        if(!Array.isArray(base)||base.length!==2||!base.every(positive)||!Array.isArray(steps)||steps.length>3||typeof automatic!=="boolean")return null;
        const kinds=steps.map(s=>s?.kind);
        if(kinds.some((k,i)=>!order.includes(k)||(i>0&&order.indexOf(k)<=order.indexOf(kinds[i-1]))))return null;
        let pair=resolveSize({current,divisor:d,lock,target,linked,action:pairAction(...base)});
        if(lock==="all")return pair;
        let fitRejected=false,nominal=base;
        for(const step of steps){
            let candidate=step;
            if(step.kind==="resize"&&fitRejected){
                // Only Fit is optional before Resize. Fall back to the
                // nominal image (or saved base for older Fit-only records).
                if(!pair)return null;
                const [nw,nh]=[fw??nominal[0],fh??nominal[1]];
                const scale=Object.hasOwn(step,"area")?(positive(step.area)?Math.sqrt(step.area/(nw*nh)):null):step.factor;
                if(!positive(scale)){skipped?.push("Resize");continue;}
                candidate={kind:"resize",width:nw*scale,height:nh*scale};
            }
            const resolved=resolveSize({current:pair??current,divisor:d,lock,target,linked,action:candidate});
            if(!resolved){
                if(!automatic)return null;
                skipped?.push({detect:"Detect",preset:"Fit",resize:"Resize"}[step.kind]);
                if(step.kind==="detect")return pair;
                fitRejected=step.kind==="preset";
                continue;
            }
            pair=resolved;
            if(step.kind==="detect")nominal=[step.width,step.height];
        }
        return pair;
    }
    const snap=v=>nearestGrid(v,d);
    let w=snap(W),h=snap(H),wantRatio=null,wantArea=null,axis=null;
    const shape=ratio=>fw!==null?[fw,fh??snap(fw/ratio)]:fh!==null?[snap(fh*ratio),fh]:null;
    const budget=area=>fw!==null?[fw,fh??snap(area/fw)]:fh!==null?[snap(area/fh),fh]:null;
    const fit=(area,ratio)=>closestPair(area,ratio,d,fw,fh);
    const kind=action.kind;
    if(kind==="width"||kind==="height"){
        axis=kind;
        if(!positive(action.value)||(kind==="width"?fw!==null:fh!==null))return null;
        if(kind==="width"){
            w=snap(action.value);
            h=fh??(lock==="ratio"?snap(w/target):lock==="mp"?snap(target/w):snap(action.other??H));
        }else{
            h=snap(action.value);
            w=fw??(lock==="ratio"?snap(h*target):lock==="mp"?snap(target/h):snap(action.other??W));
        }
    }else if(kind==="swap"){
        if(lock==="ratio"&&W!==H)return null;
        [w,h]=[H,W];
    }else if(kind==="ratio"){
        if(!positive(action.value)||lock==="ratio"||lock==="all")return null;
        wantRatio=action.value;
        if(lock==="mp"){
            const p=fit(target,wantRatio);if(!p)return null;[w,h]=p;
        }else if(fw!==null||fh!==null){
            [w,h]=shape(wantRatio);
        }else{
            const edge=snap(action.edge??Math.max(W,H));if(edge===null)return null;
            [w,h]=wantRatio>=1?[edge,snap(edge/wantRatio)]:[snap(edge*wantRatio),edge];
        }
    }else if(kind==="area"||kind==="area_ratio"){
        if(lock==="mp"||lock==="all")return null;
        wantArea=kind==="area"?action.value:action.area;
        wantRatio=lock==="ratio"?target:(action.ratio??W/H);
        if(!positive(wantArea)||!positive(wantRatio))return null;
        if((fw!==null||fh!==null)&&lock!=="ratio"&&kind==="area"){
            [w,h]=budget(wantArea);wantRatio=null;
        }else{
            const p=fit(wantArea,wantRatio);if(!p)return null;[w,h]=p;
        }
    }else if(["preset","pair","detect","resize"].includes(kind)){
        if(!positive(action.width)||!positive(action.height))return null;
        if(kind==="preset"){
            if(action.width>MAX||action.height>MAX)return null;
            [w,h]=[snap(action.width),snap(action.height)];
        }else if(fw!==null&&fh!==null){
            [w,h]=[fw,fh];
        }else if(kind==="pair"&&fw===null&&fh===null&&
            ((lock==="ratio"&&ratioFits(snap(action.width),snap(action.height),target,d))||
             (lock==="mp"&&within(snap(action.width)*snap(action.height),target,AREA)))){
            // Lock transitions freeze the displayed pair; reproject the
            // original request only if the new grid requires it.
            [w,h]=[snap(action.width),snap(action.height)];
        }else if(lock==="ratio"||lock==="mp"){
            if(fw!==null||fh!==null){
                [w,h]=lock==="ratio"?shape(target):budget(target);
            }else{
                const p=fit(lock==="mp"?target:action.width*action.height,lock==="ratio"?target:action.width/action.height);
                if(!p)return null;[w,h]=p;
            }
        }else{
            [w,h]=[fw??snap(action.width),fh??snap(action.height)];
        }
    }else return null;
    if(!aligned(w,d)||!aligned(h,d)||(fw!==null&&w!==fw)||(fh!==null&&h!==fh))return null;
    if(lock==="ratio"&&(!ratioFits(w,h,target,d)||
        (axis==="width"&&Math.abs(h-w/target)>d/2+EPS)||(axis==="height"&&Math.abs(w-h*target)>d/2+EPS)))return null;
    if(lock==="mp"&&!within(w*h,target,AREA))return null;
    if(wantRatio!==null&&!ratioFits(w,h,wantRatio,d)||wantArea!==null&&!within(w*h,wantArea,AREA))return null;
    return [w,h];
}

// The native STRING widget is the only serialized owner of sizing intent.
// Width/height are separate native input values, not duplicated model data.
function pairAction(width,height){return {kind:"pair",width,height};}
function readResolutionIntent(value,current){
    if(!value)return {v:1,lock:"none",target:null,action:pairAction(...current)};
    try{
        const intent=JSON.parse(value);
        if(intent?.v!==1||!LOCKS.includes(intent.lock)||!intent.action||typeof intent.action!=="object"||Array.isArray(intent.action))return null;
        const t=intent.target;
        if(["ratio","mp"].includes(intent.lock)&&!positive(t)||
           ["width","height"].includes(intent.lock)&&!validDimension(t)||
           intent.lock==="all"&&(!Array.isArray(t)||t.length!==2||!t.every(validDimension)))return null;
        return intent;
    }catch{return null;}
}
function requestedPair(intent,current){
    const pair=nominalPair(intent,current);
    // A scaled step records the unconstrained calculation for native replay.
    // The editor and subsequent edits must respect the actual fixed axes.
    return pair.map((value,i)=>isLocked(intent?.lock,i?"height":"width")?current[i]:value);
}
function nominalPair(intent,current){
    const a=intent?.action;
    if(!a)return current;
    if(a.kind==="automation"&&Array.isArray(a.steps)){
        const last=a.steps[a.steps.length-1];
        if(["preset","detect","resize"].includes(last?.kind))return nominalPair({action:last},current);
    }
    if(["pair","preset","detect","resize"].includes(a.kind)&&positive(a.width)&&positive(a.height))return [a.width,a.height];
    if(a.kind==="width"&&positive(a.value))return [a.value,positive(a.other)?a.other:current[1]];
    if(a.kind==="height"&&positive(a.value))return [positive(a.other)?a.other:current[0],a.value];
    return current;
}
function isLocked(mode,axis){return mode==="all"||mode===axis;}
export {nearestGrid,resolveSize,nextLock,captureLock,legacyLockMode,readResolutionIntent,pairAction,requestedPair,isLocked};
