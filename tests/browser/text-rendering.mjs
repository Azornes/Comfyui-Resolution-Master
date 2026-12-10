import assert from "node:assert/strict";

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

// Actual text at the real graph zoom must paint visible ink. The separate
// calibrated glyph oracle supplies the strict color and negative controls.
export async function assertTextRendering({page,label,clip}){
    await actualFonts(page,label);
    const fg=await label.evaluate(el=>getComputedStyle(el).color.match(/[\d.]+/g).slice(0,3).map(Number));
    const png=await page.screenshot({clip});
    const result=await page.evaluate(async({png,fg})=>{
        const bitmap=await createImageBitmap(new Blob([Uint8Array.from(atob(png),c=>c.charCodeAt(0))],{type:"image/png"}));
        const canvas=document.createElement("canvas");canvas.width=bitmap.width;canvas.height=bitmap.height;
        const ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.drawImage(bitmap,0,0);bitmap.close();
        const data=ctx.getImageData(0,0,canvas.width,canvas.height).data;
        const edge=new Map();
        for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++){
            if(x!==0&&y!==0&&x!==canvas.width-1&&y!==canvas.height-1)continue;
            const key=[...data.slice(4*(y*canvas.width+x),4*(y*canvas.width+x)+3)].join(",");
            edge.set(key,(edge.get(key)||0)+1);
        }
        const bg=[...edge].sort((a,b)=>b[1]-a[1])[0][0].split(",").map(Number);
        const luminance=rgb=>rgb.reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
        const background=luminance(bg),contrast=luminance(fg)-background;
        let ink=0,peak=0;
        for(let i=0;i<data.length;i+=4){
            const alpha=Math.max(0,Math.min(1,(luminance([data[i],data[i+1],data[i+2]])-background)/contrast));
            ink+=alpha;peak=Math.max(peak,alpha);
        }
        return {ink,peak,contrast};
    },{png:png.toString("base64"),fg});
    assert.ok(Math.abs(result.contrast)>0&&result.ink>0&&result.peak>.3,
        "Actual host text must have visible ink: "+JSON.stringify(result));
}
