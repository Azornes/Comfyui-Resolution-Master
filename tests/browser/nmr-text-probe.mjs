import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";

// A matched direct-DOM reference isolates the graph/ancestor transform from
// font, text, contrast, scale, and DPR. Native node screenshots are separate
// host reference evidence; they need not have identical typography.
async function actualFonts(page,locator){
    const cdp=await page.context().newCDPSession(page);
    const previous=await locator.evaluate(el=>{
        const old=el.getAttribute("data-nmr-font-probe");el.setAttribute("data-nmr-font-probe","active");return old;
    });
    try{
        await cdp.send("DOM.enable");await cdp.send("CSS.enable");
        const {root}=await cdp.send("DOM.getDocument");
        const {nodeId}=await cdp.send("DOM.querySelector",{nodeId:root.nodeId,selector:'[data-nmr-font-probe="active"]'});
        assert.ok(nodeId,"font probe label must be present");
        const {fonts}=await cdp.send("CSS.getPlatformFontsForNode",{nodeId});
        assert.ok(fonts.some(f=>f.glyphCount>0),"actual rendered font must be identified");
        return fonts;
    }finally{
        await locator.evaluate((el,old)=>old===null?el.removeAttribute("data-nmr-font-probe"):el.setAttribute("data-nmr-font-probe",old),previous);
        await cdp.detach();
    }
}

export async function captureTextProbe({page,label,clip,zoom,prefix,dpr,includeScaled=false}){
    const style=await label.evaluate(el=>{
        const s=getComputedStyle(el),range=document.createRange();range.selectNodeContents(el);
        const b=range.getBoundingClientRect();
        const ancestors=[];
        for(let a=el;a;a=a.parentElement){
            const cs=getComputedStyle(a);
            ancestors.push({tag:a.localName,classes:String(a.className),probeId:a.getAttribute("data-nmr-compositing-probe"),transform:cs.transform,
                transformOrigin:cs.transformOrigin,willChange:cs.willChange,contain:cs.contain,
                filter:cs.filter,clipPath:cs.clipPath,isolation:cs.isolation,opacity:cs.opacity,backfaceVisibility:cs.backfaceVisibility,
                animations:a.getAnimations().map(anim=>({playState:anim.playState,currentTime:anim.currentTime,transform:anim.effect?.getKeyframes?.().map(k=>k.transform).filter(Boolean)})),
                zoom:cs.zoom,contentVisibility:cs.contentVisibility});
        }
        return {text:el.textContent,x:b.x,y:b.y,width:b.width,height:b.height,
            fontFamily:s.fontFamily,fontSize:parseFloat(s.fontSize),fontWeight:s.fontWeight,
            fontStyle:s.fontStyle,fontStretch:s.fontStretch,letterSpacing:s.letterSpacing,
            lineHeight:s.lineHeight,fontKerning:s.fontKerning,fontFeatureSettings:s.fontFeatureSettings,
            fontVariationSettings:s.fontVariationSettings,fontOpticalSizing:s.fontOpticalSizing,fontSynthesis:s.fontSynthesis,
            textTransform:s.textTransform,textRendering:s.textRendering,color:s.color,ancestors};
    });
    // Do not fast-forward the host\'s compositor animations for this diagnostic.
    const fonts=includeScaled?await actualFonts(page,label):null;
    const owned=await page.screenshot({path:prefix+"-owned-label.png",clip});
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
                fontVariationSettings:style.fontVariationSettings,fontOpticalSizing:style.fontOpticalSizing,fontSynthesis:style.fontSynthesis,
                textTransform:style.textTransform,textRendering:style.textRendering,letterSpacing:style.letterSpacing==="normal"?"normal":parseFloat(style.letterSpacing)*zoom+"px",
                lineHeight:style.lineHeight==="normal"?"normal":parseFloat(style.lineHeight)*zoom+"px",color:style.color,
                left:"0px",top:"0px",padding:"0",margin:"0",border:"0"});
            root.append(el);document.body.append(root);
            const range=document.createRange();range.selectNodeContents(el);
            const b=range.getBoundingClientRect();
            el.style.left=style.x-b.x+"px";el.style.top=style.y-b.y+"px";
        },{style,clip,zoom,background:image.background});
        await page.evaluate(()=>document.fonts.ready);
        const direct=await reference.screenshot({path:prefix+"-direct-label.png"});
        const directFonts=includeScaled?await actualFonts(page,reference.locator("span")):null;
        let scaled=null,scaledFonts=null;
        if(includeScaled){
            // Preserve the actual CSS font size and optical sizing, rather
            // than assuming a larger CSS font has identical glyph hinting.
            await reference.locator("span").evaluate((el,{style,zoom})=>{
                Object.assign(el.style,{fontSize:style.fontSize+"px",lineHeight:style.lineHeight,
                    letterSpacing:style.letterSpacing,transformOrigin:"top left",transform:"scale("+zoom+")",left:"0px",top:"0px"});
                const range=document.createRange();range.selectNodeContents(el);
                const b=range.getBoundingClientRect();el.style.left=style.x-b.x+"px";el.style.top=style.y-b.y+"px";
            },{style,zoom});
            await page.evaluate(()=>document.fonts.ready);
            scaled=await reference.screenshot({path:prefix+"-scaled-label.png"});
            scaledFonts=await actualFonts(page,reference.locator("span"));
        }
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
        },{images:[owned,direct,...(scaled?[scaled]:[])].map(png=>png.toString("base64")),fg:style.color.match(/[\d.]+/g).slice(0,3).map(Number),bg:image.background});
        assert.ok(measurements.every(m=>m.ink>0&&m.peak>.3),"All matched text samples must have visible ink");
        const result={zoom,dpr,style,background:image.background,owned:measurements[0],direct:measurements[1],
            edgeEnergyRatio:measurements[0].edgeEnergy/measurements[1].edgeEnergy,
            ...(scaled?{scaled:measurements[2],edgeEnergyScaledRatio:measurements[0].edgeEnergy/measurements[2].edgeEnergy,fonts:{owned:fonts,direct:directFonts,scaled:scaledFonts}}:{}),
            limitations:"Same glyph/size/foreground/background direct DOM control; actual host native reference is separate. Edge-energy ratio is diagnostic, not a preselected acceptance threshold."};
        await writeFile(prefix+"-text-probe.json",JSON.stringify(result,null,2));
        return result;
    }finally{if(await reference.count())await reference.evaluate(el=>el.remove());}
}


// Test-only intervention on the disposable pinned host. A failed
// intervention is explicitly invalid evidence, not a failed product test.
// Restoration of the original host and graph geometry remains mandatory.
export async function isolateHostCompositing({page,label,clip,zoom,prefix,dpr,baseline}){
    const chain=await label.evaluateHandle(el=>{
        const entries=[];
        for(let a=el;a;a=a.parentElement){
            const cs=getComputedStyle(a);
            const properties=["filter","clip-path","contain","transform"];
            const id=String(entries.length);
            const previous=a.getAttribute("data-nmr-compositing-probe");
            a.setAttribute("data-nmr-compositing-probe",id);
            entries.push({el:a,id,previous,computed:Object.fromEntries(properties.map(p=>[p,cs.getPropertyValue(p)])),
                animations:a.getAnimations().filter(anim=>anim.effect?.getKeyframes?.().some(k=>k.transform)).map(anim=>({
                    anim,effect:anim.effect,time:anim.currentTime,state:anim.playState
                }))});
        }
        return entries;
    });
    let stylesheet=null;
    const restore=async()=>{
        if(stylesheet){await stylesheet.evaluate(el=>el.remove());await stylesheet.dispose();stylesheet=null;}
        await chain.evaluate(entries=>{
            for(const e of entries)for(const a of e.animations){
                if(a.anim.effect!==a.effect){
                    a.anim.effect=a.effect;
                    if(a.state==="paused")a.anim.pause();
                    else if(a.state==="running")a.anim.play();
                    a.anim.currentTime=a.time;
                    if(a.state==="finished")a.anim.finish();
                }
            }
        });
    };
    const settle=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const variants=[
        ["filter-only",["filter"]],["clip-only",["clip"]],["contain-only",["contain"]],
        ["matrix2d-only",["matrix2d"]],["animation-only",["animation"]],
        ["combined",["filter","clip","contain","matrix2d","animation"]]
    ];
    const results=[];
    const write=()=>writeFile(prefix+"-compositing-ab.json",JSON.stringify({
        zoom,dpr,baseline:baseline.edgeEnergyRatio,results,scope:"isolated test-only interventions"
    },null,2));
    try{
        for(const [name,changes] of variants){
            await restore();await settle();
            const interventions=await chain.evaluate((entries,changes)=>{
                const applied=[];
                for(const e of entries){
                    const record=(property,value)=>applied.push({id:e.id,classes:String(e.el.className),property,value});
                    if(changes.includes("filter")&&e.computed.filter!=="none")record("filter","none");
                    if(changes.includes("clip")&&e.computed["clip-path"]!=="none")record("clip-path","none");
                    if(changes.includes("contain")&&e.computed.contain!=="none")record("contain","none");
                    if(changes.includes("animation")&&e.animations.length){
                        for(const a of e.animations)a.anim.effect=null;
                        record("transform",e.computed.transform);
                        record("animation-detached",String(e.animations.length));
                    }
                    if(changes.includes("matrix2d")&&e.computed.transform.startsWith("matrix3d(")){
                        const m=new DOMMatrix(e.computed.transform);
                        if([m.m13,m.m14,m.m23,m.m24,m.m31,m.m32,m.m34,m.m43].some(x=>Math.abs(x)>1e-8)||Math.abs(m.m44-1)>1e-8)
                            continue;
                        record("transform","matrix("+[m.a,m.b,m.c,m.d,m.e,m.f].join(",")+")");
                    }
                }
                return applied;
            },changes);
            if(!interventions.length){results.push({name,valid:false,reason:"no matching ancestor effect"});await write();continue;}
            const css=interventions.filter(i=>i.property!=="animation-detached").map(i=>'[data-nmr-compositing-probe="'+i.id+'"]{'+i.property+':'+i.value+'!important}').join("\n");
            stylesheet=await page.addStyleTag({content:css});
            await settle();
            const bounds=await label.evaluate(el=>{const r=document.createRange();r.selectNodeContents(el);const b=r.getBoundingClientRect();return {x:b.x,y:b.y,width:b.width,height:b.height};});
            const displacement=Object.fromEntries(Object.keys(bounds).map(k=>[k,bounds[k]-baseline.style[k]]));
            const scale=await page.evaluate(()=>window.app.canvas.ds.scale);
            if(scale!==zoom||Object.values(displacement).some(v=>Math.abs(v)>.75)){
                results.push({name,valid:false,reason:"text geometry or graph zoom changed",interventions,displacement,scale});
                await write();continue;
            }
            const result=await captureTextProbe({page,label,clip,zoom,prefix:prefix+"-"+name,dpr});
            const reasons=[];
            // Verify the actual captured ancestor state, not just the intended
            // intervention. A Vue rerender must never masquerade as an A/B result.
            for(const i of interventions){
                const observed=result.style.ancestors.find(a=>a.probeId===i.id);
                if(!observed){reasons.push("ancestor replaced: "+i.id);continue;}
                if(i.property==="animation-detached"){
                    if(observed.animations.some(a=>a.transform?.length))reasons.push("animation still active: "+i.id);
                }else if(i.property==="transform"){
                    // A later intervention in the combined case supersedes
                    // the earlier transform of the same element.
                    if(interventions.slice(interventions.indexOf(i)+1).some(j=>j.id===i.id&&j.property==="transform"))continue;
                    if(i.value.startsWith("matrix(")&&!observed.transform.startsWith("matrix("))reasons.push("2D transform not applied: "+i.id);
                    else if(observed.transform.replaceAll(" ","")!==i.value.replaceAll(" ","")){
                        const equal=await page.evaluate(({x,y})=>{
                            const a=new DOMMatrix(x),b=new DOMMatrix(y);
                            return [...a.toFloat64Array()].every((v,k)=>Math.abs(v-b.toFloat64Array()[k])<.01);
                        },{x:observed.transform,y:i.value});
                        if(!equal)reasons.push("transform not applied: "+i.id);
                    }
                }else{
                    const key=i.property==="clip-path"?"clipPath":i.property;
                    if(observed[key]!==i.value)reasons.push(i.property+" not applied: "+i.id);
                }
            }
            if(JSON.stringify(result.background)!==JSON.stringify(baseline.background))reasons.push("background changed");
            results.push({name,valid:!reasons.length,reasons,interventions,displacement,edgeEnergyRatio:result.edgeEnergyRatio,
                owned:result.owned,direct:result.direct,ancestors:result.style.ancestors});
            await write();
        }
    }finally{
        await restore();
        await chain.evaluate(entries=>{
            for(const e of entries){
                if(e.previous===null)e.el.removeAttribute("data-nmr-compositing-probe");
                else e.el.setAttribute("data-nmr-compositing-probe",e.previous);
            }
        });
        await settle();await chain.dispose();
    }
    const restored=await captureTextProbe({page,label,clip,zoom,prefix:prefix+"-restored",dpr});
    assert.ok(Math.abs(restored.edgeEnergyRatio-baseline.edgeEnergyRatio)<.08,"diagnostic host rendering must be restored");
    await writeFile(prefix+"-compositing-ab.json",JSON.stringify({
        zoom,dpr,baseline:baseline.edgeEnergyRatio,restored:restored.edgeEnergyRatio,results,
        scope:"isolated test-only interventions; invalid comparisons are not evidence of cause"
    },null,2));
}
