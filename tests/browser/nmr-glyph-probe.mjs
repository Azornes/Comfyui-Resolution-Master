// NMR-M01-T03 — test-only candidate measurement in the real ComfyUI browser.
// A glyph panel is not a screenshot of the node or an alternative renderer.
import assert from "node:assert/strict";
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

// Text presentation selectors are candidates, not promises. Record actual
// Chromium font families (including fallback) and pixel bounds for inspection.
const roles=[
    ["width","↔"],["height","↕"],["ratio","▭"],["size","▧"],["output","⤢"],["batch","⧉"],
    ["swap","⇄"],["lock","🔒︎"],["unlock","🔓︎"],["bolt","⚡︎"],["add","+"],["edit","✎"],
    ["star","★"],["settings","⚙︎"],["import","↓"],["export","↑"],["delete","🗑︎"],
    ["duplicate","⊕"],["custom","✦"],["tip","💡︎"],["info","ⓘ"],["warning","⚠︎"],
    ["success","✓"],["error","×"],["empty","□"],["file","▤"],["menu","⋮"],["close","✕"],["dropdown","▾"]
];
const sizes=[14,15,16,18,20,24];
export async function captureNmrGlyphs({page,surface,dir,theme}){
    const root=await surface.evaluate(el=>{
        const c=getComputedStyle(el),f=getComputedStyle(el.querySelector(".rm-plot"));
        return {font:c.fontFamily,color:c.color,background:f.backgroundColor};
    });
    const panel=page.locator("#nmr-glyph-probe");
    await page.evaluate(({root,roles,sizes})=>{
        const panel=document.createElement("section");panel.id="nmr-glyph-probe";
        Object.assign(panel.style,{position:"fixed",top:"16px",left:"16px",zIndex:"2147483647",
            padding:"12px",background:root.background,color:root.color,fontFamily:root.font,
            display:"grid",gridTemplateColumns:"110px repeat(6,64px)",gap:"4px",fontSize:"12px",
            fontWeight:"400",lineHeight:"1"});
        const add=(text,styles={})=>{const el=document.createElement("span");el.textContent=text;Object.assign(el.style,styles);panel.append(el);return el;};
        add("Candidate");for(const size of sizes)add(size+"px");
        for(const [role,glyph] of roles){
            add(role,{alignSelf:"center"});
            for(const size of sizes){
                const slot=document.createElement("div");
                Object.assign(slot.style,{width:"64px",height:"28px",display:"grid",placeItems:"center",outline:"1px solid currentColor"});
                const text=document.createElement("span");text.dataset.nmrCandidate=role+"-"+size;text.textContent=glyph;
                Object.assign(text.style,{fontFamily:"inherit",fontSize:size+"px",lineHeight:"1",fontVariantEmoji:"text",
                    color:"inherit",display:"inline-block",whiteSpace:"nowrap"});
                slot.append(text);panel.append(slot);
            }
        }
        document.body.append(panel);
    },{root,roles,sizes});
    const cdp=await page.context().newCDPSession(page);
    try{
        await page.evaluate(()=>document.fonts.ready);
        await panel.waitFor({state:"visible"});
        await cdp.send("DOM.enable");await cdp.send("CSS.enable");
        const {root:documentNode}=await cdp.send("DOM.getDocument");
        const {nodeIds}=await cdp.send("DOM.querySelectorAll",{nodeId:documentNode.nodeId,selector:"[data-nmr-candidate]"});
        const measured=await panel.locator("[data-nmr-candidate]").evaluateAll(elements=>elements.map(el=>{
            const b=el.getBoundingClientRect(),p=el.parentElement.getBoundingClientRect(),c=getComputedStyle(el);
            return {key:el.dataset.nmrCandidate,text:el.textContent,color:c.color,fontFamily:c.fontFamily,
                fontSize:c.fontSize,fontVariantEmoji:c.fontVariantEmoji||null,width:b.width,height:b.height,
                box:{x:b.x-p.x,y:b.y-p.y,w:b.width,h:b.height},slot:{width:p.width,height:p.height}};
        }));
        assert.equal(nodeIds.length,roles.length*sizes.length);
        for(let i=0;i<nodeIds.length;i++){
            const result=await cdp.send("CSS.getPlatformFontsForNode",{nodeId:nodeIds[i]});
            measured[i].fonts=result.fonts;
            assert.ok(measured[i].width>0&&measured[i].height>0,"Candidate must have layout: "+measured[i].key);
        }
        await panel.screenshot({path:dir+"/"+theme+"-glyph-candidates.png",animations:"disabled"});
        await writeFile(dir+"/"+theme+"-glyph-candidates.json",JSON.stringify({theme,root,measured},null,2));
    }finally{
        await cdp.detach();await panel.evaluate(el=>el.remove());
    }
}
