// A glyph panel is not a screenshot of the node or an alternative renderer.
import assert from "node:assert/strict";
import { GLYPH_ROLES, SVG_GLYPH_ROLES, glyphMarkup } from "../../js/utils/semantic_glyphs.js";
import { assertOwnedRendering } from "./nmr-rendering-contract.mjs";
import { writeFile } from "node:fs/promises";

// Production glyphs, not hypothetical candidates. Neutral and semantic colors
// isolate font/paint behavior; the actual node remains covered by host captures.
// Text can select a different font face or rasterization at each size.
// Static SVG paths share one viewBox-to-slot transform; test the demanding
// small raster and a large raster, while real hosts check glyph slot geometry.
const textSizes=[12,15,24,48],vectorSizes=[12,48];
export async function assertGlyphRendering({page,font,dir,theme,textOnly=false}){
    const roles=textOnly?GLYPH_ROLES.filter(role=>!SVG_GLYPH_ROLES.includes(role)):GLYPH_ROLES;
    const panel=page.locator("#nmr-glyph-probe"),measured=[];
    const cdp=await page.context().newCDPSession(page);
    const fg=theme==="light"?[25,25,25]:theme==="custom"?[150,220,180]:[230,230,230];
    const bg=theme==="light"?[240,240,240]:[24,24,24];
    const luminance=rgb=>rgb.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
    const contrast=(Math.max(luminance(fg),luminance(bg))+.05)/(Math.min(luminance(fg),luminance(bg))+.05);
    assert.ok(contrast>=4.5,"probe foreground must be legible");
    try{
        await cdp.send("DOM.enable");await cdp.send("CSS.enable");
        for(let start=0;start<roles.length;start+=13){
            const entries=roles.slice(start,start+13).flatMap(role=>(SVG_GLYPH_ROLES.includes(role)?vectorSizes:textSizes).map(size=>({role,size,html:glyphMarkup(role,{size})})));
            // A same-font missing-codepoint reference is a conservative tofu
            // check, not a universal proof of glyph coverage. Negative controls
            // prove that visible-ink and color assertions are not vacuous.
            const missingSizes=[...new Set(entries.filter(entry=>!SVG_GLYPH_ROLES.includes(entry.role)).map(entry=>entry.size))];
            entries.push(...missingSizes.map(size=>({role:"missing",size,html:'<span style="font-size:'+size+'px;line-height:1">\u{10ffff}</span>'})),
                {role:"blank",size:16,html:'<span style="font-size:16px;visibility:hidden">A</span>'},
                {role:"wrong-color",size:16,html:'<span style="font-size:16px;color:rgb(255,0,0)">A</span>'},
                {role:"calibration",size:24,html:'<span style="font-size:24px">Aa ↑</span>'},
                {role:"in-range-color",size:24,html:'<span style="font-size:24px;color:rgb('+fg.map((v,i)=>Math.round(bg[i]+(v-bg[i])*[.8,.35,.65][i])).join(",")+')">A</span>'});
            await page.evaluate(({font,entries,fg,bg})=>{
                const panel=document.createElement("section");panel.id="nmr-glyph-probe";
                Object.assign(panel.style,{position:"fixed",top:"16px",left:"16px",zIndex:"2147483647",
                    padding:"8px",background:"rgb("+bg.join(",")+")",color:"rgb("+fg.join(",")+")",
                    fontFamily:font,display:"grid",gridTemplateColumns:"repeat(8,64px)",gap:"4px",fontSize:"12px",fontWeight:"400",lineHeight:"1"});
                for(const entry of entries){
                    const slot=document.createElement("div");slot.dataset.probe=entry.role+"-"+entry.size;
                    Object.assign(slot.style,{width:"64px",height:"56px",display:"grid",placeItems:"center",overflow:"hidden"});
                    slot.innerHTML=entry.html;panel.append(slot);
                }
                document.body.append(panel);
            },{font,entries,fg,bg});
            await page.evaluate(async font=>{
                await document.fonts.load("400 15px "+font,"+↓↑");
                await document.fonts.ready;
            },font);
            await assertOwnedRendering(panel,"production glyph probe "+theme);
            const bounds=await panel.evaluate(el=>{
                const base=el.getBoundingClientRect();
                return {width:base.width,height:base.height,slots:[...el.children].map(slot=>{
                    const g=slot.firstElementChild,b=slot.getBoundingClientRect(),r=g.getBoundingClientRect();
                    return {key:slot.dataset.probe,role:g.dataset.rmGlyph,tag:g.localName,text:g.textContent,
                        x:b.x-base.x,y:b.y-base.y,w:b.width,h:b.height,glyphWidth:r.width,glyphHeight:r.height};
                })};
            });
            const {root:documentNode}=await cdp.send("DOM.getDocument");
            const {nodeIds}=await cdp.send("DOM.querySelectorAll",{nodeId:documentNode.nodeId,selector:"#nmr-glyph-probe [data-probe] > :first-child"});
            assert.equal(nodeIds.length,entries.length);
            for(let i=0;i<nodeIds.length;i++){
                const row=bounds.slots[i],entry=entries[i];
                if(!GLYPH_ROLES.includes(entry.role))continue;
                assert.ok(Math.abs(row.glyphWidth-entry.size)<.1&&Math.abs(row.glyphHeight-entry.size)<.1,row.key+" slot dimensions");
                if(row.tag==="span"){
                    row.fonts=(await cdp.send("CSS.getPlatformFontsForNode",{nodeId:nodeIds[i]})).fonts;
                    assert.ok(row.fonts.some(font=>font.glyphCount>0),row.key+" has no rendered font glyph");
                    assert.ok(!row.fonts.some(font=>/lastresort|notdef/i.test(font.familyName)),row.key+" missing glyph font");
                }
            }
            const png=await panel.screenshot({animations:"disabled"});
            const samples=await page.evaluate(async({png,bounds,fg,bg})=>{
                const image=await createImageBitmap(new Blob([Uint8Array.from(atob(png),c=>c.charCodeAt(0))],{type:"image/png"}));
                const c=document.createElement("canvas");c.width=image.width;c.height=image.height;
                const ctx=c.getContext("2d",{willReadFrequently:true});ctx.drawImage(image,0,0);
                const data=ctx.getImageData(0,0,c.width,c.height).data;
                const delta=fg.map((v,i)=>v-bg[i]);
                // Grayscale coverage has quantization in the source alpha and
                // channel compositing/readback. Bound pairwise differences
                // conservatively by three 8-bit steps; never model LCD edges
                // by enlarging this grayscale tolerance.
                const tolerance=3/Math.min(...delta.map(Math.abs));
                const sx=c.width/bounds.width,sy=c.height/bounds.height;
                return bounds.slots.map(slot=>{
                    let ink=0,outside=0,hue=0,peak=0,signature=2166136261,maxSpread=0;
                    const sums=[0,0,0];
                    for(let y=Math.ceil(slot.y*sy);y<Math.floor((slot.y+slot.h)*sy);y++){
                        for(let x=Math.ceil(slot.x*sx);x<Math.floor((slot.x+slot.w)*sx);x++){
                            const a=[0,1,2].map(i=>(data[4*(y*c.width+x)+i]-bg[i])/delta[i]);
                            const alpha=a.reduce((sum,v)=>sum+v,0)/3;
                            a.forEach((v,i)=>sums[i]+=v);
                            signature=Math.imul(signature^(alpha>.18?1:0),16777619)>>>0;
                            if(alpha>.05)ink++;
                            peak=Math.max(peak,alpha);
                            if(a.some(v=>v < -tolerance || v > 1+tolerance))outside++;
                            const spread=Math.max(...a)-Math.min(...a);
                            maxSpread=Math.max(maxSpread,spread);
                            if(spread>tolerance)hue++;
                        }
                    }
                    // Calibration below proves that strict grayscale
                    // coverage is valid for this focused browser process.
                    return {key:slot.key,ink,peak,signature,outside,hue,maxSpread,tolerance,
                        offColor:outside+hue,coverage:sums};
                });
            },{png:png.toString("base64"),bounds,fg,bg});
            const batch=bounds.slots.map((slot,i)=>({...slot,...samples[i],negativeControl:!GLYPH_ROLES.includes(entries[i].role)}));
            measured.push(...batch);
            // Keep one accumulating result per theme, including the failing batch.
            await writeFile(dir+"/"+theme+"-production-glyphs.json",JSON.stringify({
                theme,font,fg,bg,contrast,dpr:await page.evaluate(()=>devicePixelRatio),measured
            },null,2));
            const calibration=samples.find(s=>s.key==="calibration-24");
            assert.ok(calibration.ink>=3&&calibration.peak>.45,"calibration text must be visible");
            assert.equal(calibration.offColor,0,"Grayscale mode not effective: "+JSON.stringify(calibration));
            assert.equal(samples.find(s=>s.key==="blank-16").ink,0,"blank control must be detected");
            assert.ok(samples.find(s=>s.key==="wrong-color-16").offColor>0,"out-of-range color control must be detected");
            assert.ok(samples.find(s=>s.key==="in-range-color-24").offColor>0,"in-range color control must be detected");
            for(let i=0;i<samples.length;i++){
                const sample=samples[i],entry=entries[i],slot=bounds.slots[i];
                if(GLYPH_ROLES.includes(entry.role)){
                    assert.ok(sample.ink>=3&&sample.peak>.45,sample.key+" blank/weak rendering: "+JSON.stringify(sample));
                    assert.equal(sample.offColor,0,sample.key+" unexpected paint: "+JSON.stringify(sample));
                    if(slot.tag==="span"){
                        const missing=samples.find(s=>s.key==="missing-"+entry.size);
                        if(missing.ink>0)assert.notEqual(sample.signature,missing.signature,sample.key+" matches missing-codepoint shape");
                    }
                }
            }
            await panel.evaluate(el=>el.remove());
        }
        return measured;
    }finally{
        await cdp.detach();if(await panel.count())await panel.evaluate(el=>el.remove());
    }
}
