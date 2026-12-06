import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";

// A matched direct-DOM reference isolates the graph/ancestor transform from
// font, text, contrast, scale, and DPR. Native node screenshots are separate
// host reference evidence; they need not have identical typography.
export async function captureTextProbe({page,label,clip,zoom,prefix,dpr}){
    const style=await label.evaluate(el=>{
        const s=getComputedStyle(el),range=document.createRange();range.selectNodeContents(el);
        const b=range.getBoundingClientRect();
        const ancestors=[];
        for(let a=el;a;a=a.parentElement){
            const cs=getComputedStyle(a);
            ancestors.push({tag:a.localName,classes:String(a.className),transform:cs.transform,
                transformOrigin:cs.transformOrigin,willChange:cs.willChange,contain:cs.contain,
                filter:cs.filter,clipPath:cs.clipPath,isolation:cs.isolation,opacity:cs.opacity,backfaceVisibility:cs.backfaceVisibility,
                animations:a.getAnimations().map(anim=>({playState:anim.playState,currentTime:anim.currentTime,transform:anim.effect?.getKeyframes?.().map(k=>k.transform).filter(Boolean)})),
                zoom:cs.zoom,contentVisibility:cs.contentVisibility});
        }
        return {text:el.textContent,x:b.x,y:b.y,width:b.width,height:b.height,
            fontFamily:s.fontFamily,fontSize:parseFloat(s.fontSize),fontWeight:s.fontWeight,
            fontStyle:s.fontStyle,fontStretch:s.fontStretch,letterSpacing:s.letterSpacing,
            lineHeight:s.lineHeight,fontKerning:s.fontKerning,fontFeatureSettings:s.fontFeatureSettings,
            fontVariationSettings:s.fontVariationSettings,color:s.color,ancestors};
    });
    const owned=await page.screenshot({path:prefix+"-owned-label.png",clip,animations:"disabled"});
    const decode=async png=>page.evaluate(async base64=>{
        const bitmap=await createImageBitmap(new Blob([Uint8Array.from(atob(base64),c=>c.charCodeAt(0))],{type:"image/png"}));
        const canvas=document.createElement("canvas");canvas.width=bitmap.width;canvas.height=bitmap.height;
        const ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.drawImage(bitmap,0,0);
        const rgba=ctx.getImageData(0,0,canvas.width,canvas.height).data;
        const edge=new Map();
        for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++){
            if(x!==0&&y!==0&&x!==canvas.width-1&&y!==canvas.height-1)continue;
            const key=[...rgba.slice(4*(y*canvas.width+x),4*(y*canvas.width+x)+3)].join(",");
            edge.set(key,(edge.get(key)||0)+1);
        }
        const background=[...edge].sort((a,b)=>b[1]-a[1])[0][0].split(",").map(Number);
        return {width:canvas.width,height:canvas.height,background};
    },png.toString("base64"));
    const image=await decode(owned);
    const reference=page.locator("#nmr-direct-text-reference");
    try{
        await page.evaluate(({style,clip,zoom,background})=>{
            const root=document.createElement("div");root.id="nmr-direct-text-reference";
            Object.assign(root.style,{position:"fixed",left:clip.x+"px",top:clip.y+"px",
                width:clip.width+"px",height:clip.height+"px",backgroundColor:"rgb("+background.join(",")+")",
                zIndex:"2147483647",pointerEvents:"none",overflow:"hidden",margin:"0",padding:"0",border:"0"});
            const el=document.createElement("span");el.textContent=style.text;
            Object.assign(el.style,{position:"absolute",whiteSpace:"pre",fontFamily:style.fontFamily,
                fontSize:style.fontSize*zoom+"px",fontWeight:style.fontWeight,fontStyle:style.fontStyle,
                fontStretch:style.fontStretch,fontKerning:style.fontKerning,fontFeatureSettings:style.fontFeatureSettings,
                fontVariationSettings:style.fontVariationSettings,letterSpacing:style.letterSpacing==="normal"?"normal":parseFloat(style.letterSpacing)*zoom+"px",
                lineHeight:style.lineHeight==="normal"?"normal":parseFloat(style.lineHeight)*zoom+"px",color:style.color,
                left:"0px",top:"0px",padding:"0",margin:"0",border:"0"});
            root.append(el);document.body.append(root);
            const range=document.createRange();range.selectNodeContents(el);
            const b=range.getBoundingClientRect();
            el.style.left=style.x-b.x+"px";el.style.top=style.y-b.y+"px";
        },{style,clip,zoom,background:image.background});
        await page.evaluate(()=>document.fonts.ready);
        const direct=await reference.screenshot({path:prefix+"-direct-label.png",animations:"disabled"});
        const measurements=await page.evaluate(async({images,fg,bg})=>{
            const luminance=rgb=>rgb.reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
            const foreground=luminance(fg),background=luminance(bg),contrast=foreground-background;
            return Promise.all(images.map(async encoded=>{
                const bitmap=await createImageBitmap(new Blob([Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))],{type:"image/png"}));
                const c=document.createElement("canvas");c.width=bitmap.width;c.height=bitmap.height;
                const ctx=c.getContext("2d",{willReadFrequently:true});ctx.drawImage(bitmap,0,0);
                const rgba=ctx.getImageData(0,0,c.width,c.height).data;
                const coverage=Array.from({length:c.width*c.height},(_,i)=>Math.max(0,Math.min(1,(luminance([rgba[4*i],rgba[4*i+1],rgba[4*i+2]])-background)/contrast)));
                let ink=0,intermediate=0,gradient=0,energy=0,peak=0;
                for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){
                    const i=y*c.width+x,a=coverage[i];ink+=a;peak=Math.max(peak,a);
                    if(a>.1&&a<.9)intermediate++;
                    for(const b of [x+1<c.width?coverage[i+1]:a,y+1<c.height?coverage[i+c.width]:a]){
                        const d=Math.abs(a-b);gradient+=d;energy+=d*d;
                    }
                }
                return {width:c.width,height:c.height,ink,peak,intermediate,
                    edgeEnergy:gradient?energy/gradient:0,transitionPerInk:ink?intermediate/ink:0};
            }));
        },{images:[owned.toString("base64"),direct.toString("base64")],fg:style.color.match(/[\d.]+/g).slice(0,3).map(Number),bg:image.background});
        assert.ok(measurements.every(m=>m.ink>0&&m.peak>.3),"Both matched text samples must have visible ink");
        const result={zoom,dpr,style,background:image.background,owned:measurements[0],direct:measurements[1],
            edgeEnergyRatio:measurements[0].edgeEnergy/measurements[1].edgeEnergy,
            limitations:"Same glyph/size/foreground/background direct DOM control; actual host native reference is separate. Edge-energy ratio is diagnostic, not a preselected acceptance threshold."};
        await writeFile(prefix+"-text-probe.json",JSON.stringify(result,null,2));
        return result;
    }finally{if(await reference.count())await reference.evaluate(el=>el.remove());}
}


// Test-only intervention on the disposable pinned host. Never write these
// styles or touch host animations from production extension code.
export async function isolateHostCompositing({page,label,clip,zoom,prefix,dpr,baseline}){
    const chain=await label.evaluateHandle(el=>{
        const entries=[];
        for(let a=el;a;a=a.parentElement){
            const cs=getComputedStyle(a);
            const properties=["filter","clip-path","contain","transform"];
            entries.push({el,computed:Object.fromEntries(properties.map(p=>[p,cs.getPropertyValue(p)])),
                original:Object.fromEntries(properties.map(p=>[p,[a.style.getPropertyValue(p),a.style.getPropertyPriority(p)]])),
                animations:a.getAnimations().filter(anim=>anim.effect?.getKeyframes?.().some(k=>k.transform)).map(anim=>({
                    anim,effect:anim.effect,time:anim.currentTime,state:anim.playState
                }))});
        }
        return entries;
    });
    const restore=()=>chain.evaluate(entries=>{
        for(const entry of entries){
            for(const [name,[value,priority]] of Object.entries(entry.original)){
                if(value)entry.el.style.setProperty(name,value,priority);else entry.el.style.removeProperty(name);
            }
            for(const a of entry.animations){
                if(a.anim.effect!==a.effect){
                    a.anim.effect=a.effect;
                    if(a.state==="paused")a.anim.pause();
                    else if(a.state==="running")a.anim.play();
                    a.anim.currentTime=a.time;
                }
            }
        }
    });
    const settle=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const variants=[
        ["filter-only",["filter"]],
        ["clip-only",["clip"]],
        ["contain-only",["contain"]],
        ["matrix2d-only",["matrix2d"]],
        ["animation-only",["animation"]],
        ["combined",["filter","clip","contain","matrix2d","animation"]]
    ];
    const results=[];
    try{
        for(const [name,changes] of variants){
            await restore();
            const interventions=await chain.evaluate((entries,changes)=>{
                const applied=[];
                for(const e of entries){
                    const record=(name,value)=>{e.el.style.setProperty(name,value,"important");applied.push({classes:String(e.el.className),name,value});};
                    if(changes.includes("filter")&&e.computed.filter!=="none")record("filter","none");
                    if(changes.includes("clip")&&e.computed["clip-path"]!=="none")record("clip-path","none");
                    if(changes.includes("contain")&&e.computed.contain!=="none")record("contain","none");
                    if(changes.includes("animation")&&e.animations.length){
                        for(const a of e.animations)a.anim.effect=null;
                        record("transform",e.computed.transform);
                        applied.push({classes:String(e.el.className),name:"detached transform animation",count:e.animations.length});
                    }
                    if(changes.includes("matrix2d")&&e.computed.transform.startsWith("matrix3d(")){
                        const m=new DOMMatrix(e.computed.transform);
                        // Preserve the XY plane exactly; reject perspective
                        // or rotations into Z rather than changing geometry.
                        if([m.m13,m.m14,m.m23,m.m24,m.m31,m.m32,m.m34,m.m43].some(x=>Math.abs(x)>1e-8)||Math.abs(m.m44-1)>1e-8)
                            throw Error("non-planar host transform");
                        record("transform","matrix("+[m.a,m.b,m.c,m.d,m.e,m.f].join(",")+")");
                    }
                }
                return applied;
            },changes);
            if(!interventions.length){results.push({name,skipped:"no matching ancestor effect"});continue;}
            await settle();
            const bounds=await label.evaluate(el=>{const r=document.createRange();r.selectNodeContents(el);const b=r.getBoundingClientRect();return {x:b.x,y:b.y,width:b.width,height:b.height};});
            for(const key of ["x","y","width","height"])assert.ok(Math.abs(bounds[key]-baseline.style[key])<.75,name+" changed text geometry "+key);
            assert.equal(await page.evaluate(()=>window.app.canvas.ds.scale),zoom);
            const result=await captureTextProbe({page,label,clip,zoom,prefix:prefix+"-"+name,dpr});
            results.push({name,interventions,edgeEnergyRatio:result.edgeEnergyRatio,owned:result.owned,direct:result.direct,ancestors:result.style.ancestors});
        }
    }finally{
        await restore();await settle();await chain.dispose();
    }
    const restored=await captureTextProbe({page,label,clip,zoom,prefix:prefix+"-restored",dpr});
    assert.ok(Math.abs(restored.edgeEnergyRatio-baseline.edgeEnergyRatio)<.08,"diagnostic host rendering must be restored");
    await writeFile(prefix+"-compositing-ab.json",JSON.stringify({
        zoom,dpr,baseline:baseline.edgeEnergyRatio,restored:restored.edgeEnergyRatio,results,
        scope:"isolated test-only interventions; no production host style or animation override"
    },null,2));
}
