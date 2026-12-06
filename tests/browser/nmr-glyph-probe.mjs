// NMR-M01-T03 — test-only candidate measurement in the real ComfyUI browser.
// A glyph panel is not a screenshot of the node or an alternative renderer.
import assert from "node:assert/strict";
import { GLYPH_ROLES, glyphMarkup } from "../../js/utils/semantic_glyphs.js";
import { assertOwnedRendering } from "./nmr-rendering-contract.mjs";
import { writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";

export async function writeNmrInventory(){
    const paths=execFileSync("git",["ls-files","-z"],{encoding:"utf8"}).split("\0").filter(Boolean);
    const vendor=paths.filter(p=>/^js\/lib\/(?:img\/|jsoneditor\.min\.)/.test(p));
    const owned=paths.filter(p=>/\.(?:js|mjs|css|html|py|md|toml|yml)$/.test(p)&&!vendor.includes(p));
    const patterns={
        rendering:/<svg\b|<img\b|new Image\b|data:image\/svg|\b(?:mask|maskImage)\s*[:=]|createElement(?:NS)?\([^\n]*(?:canvas|img|svg)|<canvas\b/i,
        consumer:/icon_utils\.js|\b(?:glyphMarkup|setGlyph|setGlyphLabel|inlineSvgIcons|loadIcons|applyIconMask|getIconHtml|createDefaultPresetItem|createPresetColumn|createPresetCard|createViewModeToggleBar|onModeChange|theme_twilight|theme_native)\b/,
        emoji:/[\u{1f300}-\u{1faff}]|[⚠❌✅➕]\uFE0F?/u,
        styles:/::(?:before|after)|\bcontent\s*:|url\(|\b(?:innerHTML|textContent|createElement)\b|\.css['"]/,
    };
    const entries=[];
    for(const path of owned){
        const source=await readFile(path,"utf8");
        const matches=source.split("\n").flatMap((line,index)=>{
            const kinds=Object.entries(patterns).filter(([,re])=>re.test(line)).map(([key])=>key);
            return kinds.length?[{line:index+1,kinds,text:line.trim()}]:[];
        });
        entries.push({path,lines:source.split("\n").length,matches});
    }
    await writeFile("host-artifacts/nmr-source-inventory.json",JSON.stringify({commit:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,vendor,entries},null,2));
}

// Production glyphs, not hypothetical candidates. Neutral and semantic colors
// isolate font/paint behavior; the actual node remains covered by host captures.
const sizes=[12,14,15,16,18,20,24,48];
export async function captureNmrGlyphs({page,surface,dir,theme}){
    const font=await surface.evaluate(el=>getComputedStyle(el).fontFamily);
    const panel=page.locator("#nmr-glyph-probe"),measured=[];
    const cdp=await page.context().newCDPSession(page);
    const fg=theme==="light"?[25,25,25]:theme==="custom"?[150,220,180]:[230,230,230];
    const bg=theme==="light"?[240,240,240]:[24,24,24];
    const luminance=rgb=>rgb.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
    const contrast=(Math.max(luminance(fg),luminance(bg))+.05)/(Math.min(luminance(fg),luminance(bg))+.05);
    assert.ok(contrast>=4.5,"probe foreground must be legible");
    try{
        await cdp.send("DOM.enable");await cdp.send("CSS.enable");
        for(let start=0;start<GLYPH_ROLES.length;start+=13){
            const entries=GLYPH_ROLES.slice(start,start+13).flatMap(role=>sizes.map(size=>({role,size,html:glyphMarkup(role,{size})})));
            // A same-font missing-codepoint reference is a conservative tofu
            // check, not a universal proof of glyph coverage. Negative controls
            // prove that visible-ink and color assertions are not vacuous.
            entries.push(...sizes.map(size=>({role:"missing",size,html:'<span style="font-size:'+size+'px;line-height:1">\u{10ffff}</span>'})),
                {role:"blank",size:16,html:'<span style="font-size:16px;visibility:hidden">A</span>'},
                {role:"wrong-color",size:16,html:'<span style="font-size:16px;color:rgb(255,0,0)">A</span>'});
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
            await page.evaluate(()=>document.fonts.ready);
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
            const png=await panel.screenshot({path:dir+"/"+theme+"-production-glyphs-"+start+".png",animations:"disabled"});
            const samples=await page.evaluate(async({png,bounds,fg,bg})=>{
                const image=await createImageBitmap(new Blob([Uint8Array.from(atob(png),c=>c.charCodeAt(0))],{type:"image/png"}));
                const c=document.createElement("canvas");c.width=image.width;c.height=image.height;
                const ctx=c.getContext("2d",{willReadFrequently:true});ctx.drawImage(image,0,0);
                const data=ctx.getImageData(0,0,c.width,c.height).data;
                const delta=fg.map((v,i)=>v-bg[i]);
                const sx=c.width/bounds.width,sy=c.height/bounds.height;
                return bounds.slots.map(slot=>{
                    let ink=0,offColor=0,peak=0,signature=2166136261;
                    const sums=[0,0,0];
                    const left=Math.ceil(slot.x*sx),right=Math.floor((slot.x+slot.w)*sx);
                    const coverage=(x,y)=>[0,1,2].map(i=>(data[4*(y*c.width+x)+i]-bg[i])/delta[i]);
                    for(let y=Math.ceil(slot.y*sy);y<Math.floor((slot.y+slot.h)*sy);y++){
                        for(let x=left;x<right;x++){
                            const a=coverage(x,y),alpha=a.reduce((sum,v)=>sum+v,0)/3;
                            a.forEach((v,i)=>sums[i]+=v);
                            signature=Math.imul(signature^(alpha>.18?1:0),16777619)>>>0;
                            if(alpha>.05)ink++;
                            peak=Math.max(peak,alpha);
                            // LCD antialiasing can legitimately offset RGB channel
                            // coverage by a subpixel. Reject out-of-range paint
                            // and persistent hue, not isolated edge differences.
                            if(a.some(v=>v<-.06||v>1.06))offColor++;
                            else if(x>left&&x<right-1){
                                const prev=coverage(x-1,y),next=coverage(x+1,y);
                                const smooth=a.map((v,i)=>(prev[i]+v+next[i])/3);
                                if(Math.max(...smooth)-Math.min(...smooth)>.35)offColor++;
                            }
                        }
                    }
                    const imbalance=Math.max(...sums)-Math.min(...sums);
                    const mean=sums.reduce((sum,v)=>sum+v,0)/3;
                    // Windows ClearType uses unequal integrated RGB coverage even for
                    // ordinary text (+ and arrows). The observed maximum was
                    // 24.31%; retain the stricter bound for vector paint.
                    const integratedLimit=slot.tag==="span"?.30:.12;
                    if(imbalance>Math.max(2*sx*sy,integratedLimit*mean))offColor++;
                    return {key:slot.key,ink,offColor,peak,signature,coverage:sums,imbalance};
                });
            },{png:png.toString("base64"),bounds,fg,bg});
            assert.equal(samples.find(s=>s.key==="blank-16").ink,0,"blank control must be detected");
            assert.ok(samples.find(s=>s.key==="wrong-color-16").offColor>0,"colored control must be detected");
            for(let i=0;i<samples.length;i++){
                const sample=samples[i],entry=entries[i],slot=bounds.slots[i];
                if(GLYPH_ROLES.includes(entry.role)){
                    assert.ok(sample.ink>=3&&sample.peak>.45,sample.key+" blank/weak rendering: "+JSON.stringify(sample));
                    assert.equal(sample.offColor,0,sample.key+" non-monochrome pixel output");
                    if(slot.tag==="span"){
                        const missing=samples.find(s=>s.key==="missing-"+entry.size);
                        if(missing.ink>0)assert.notEqual(sample.signature,missing.signature,sample.key+" matches missing-codepoint shape");
                    }
                }
                measured.push({...slot,...sample,negativeControl:!GLYPH_ROLES.includes(entry.role)});
            }
            await panel.evaluate(el=>el.remove());
        }
        await writeFile(dir+"/"+theme+"-production-glyphs.json",JSON.stringify({theme,font,fg,bg,contrast,dpr:await page.evaluate(()=>devicePixelRatio),measured},null,2));
    }finally{
        await cdp.detach();if(await panel.count())await panel.evaluate(el=>el.remove());
    }
}
