import assert from "node:assert/strict";
import { GLYPH_ROLES, SVG_GLYPH_ROLES, glyphMarkup } from "../../js/utils/semantic_glyphs.js";

export async function inspectOwnedRendering(locator){
    return locator.evaluate((root,{roles,vectorRoles})=>{
        const issues=[];
        // JSONEditor owns its actual .jsoneditor tree, not the surrounding mount.
        const vendorRoots=[...root.querySelectorAll(".resolution-master-json-editor-container > .jsoneditor")];
        const nodes=[root,...root.querySelectorAll("*")].filter(el=>!vendorRoots.some(v=>v.contains(el)));
        const emoji=/[\u{1F300}-\u{1FAFF}]|[\u2600-\u27BF]\uFE0F/u;
        const image=/\b(?:url|image-set|image|cross-fade)\s*\(/i;
        const drawable=new Set(["path","circle","ellipse","rect","line","polyline","polygon"]);
        for(const el of nodes){
            const tag=el.localName.toLowerCase(),role=el.getAttribute("data-rm-glyph"),style=getComputedStyle(el);
            const where=tag+(role?"["+role+"]":"");
            const issue=message=>issues.push(where+": "+message);
            if(["canvas","img","image","foreignobject","use","object","embed","iframe"].includes(tag))issue("unexpected rendering element");
            if(tag==="svg"&&!vectorRoles.includes(role))issue("unregistered SVG");
            if(tag==="svg"&&(el.closest(".resolution-master-ratio-silhouette")||(el.closest(".rm-plot")&&!vectorRoles.includes(role))))issue("SVG geometry");
            if(role){
                if(!roles.includes(role))issue("unknown glyph");
                if(tag!==(vectorRoles.includes(role)?"svg":"span"))issue("wrong glyph element");
                if(el.getAttribute("aria-hidden")!=="true")issue("exposed decorative glyph");
                if(el.parentElement&&style.color!==getComputedStyle(el.parentElement).color)issue("non-inherited foreground");
                if(tag==="span"&&emoji.test(el.textContent))issue("emoji glyph");
            }
            // Inspect both the real element and generated CSS content. Gradients
            // and native CSS shapes are allowed; raster/external image sources are not.
            for(const pseudo of [null,"::before","::after"]){
                const s=pseudo?getComputedStyle(el,pseudo):style;
                if(pseudo&&(s.content==="none"||s.content==="normal"))continue;
                if(s.maskImage&&s.maskImage!=="none")issue("mask "+(pseudo||""));
                if([s.backgroundImage,s.borderImageSource,s.listStyleImage,s.content].some(v=>image.test(v||"")))issue("image "+(pseudo||""));
                if(pseudo&&emoji.test(s.content))issue("emoji "+pseudo);
            }
            const svg=tag==="svg"?el:el.ownerSVGElement;
            if(svg&&vectorRoles.includes(svg.getAttribute("data-rm-glyph"))){
                for(const attr of ["fill","stroke"]){
                    const explicit=el.getAttribute(attr);
                    if(explicit!==null&&explicit!=="none"&&explicit!=="currentColor")issue("fixed SVG "+attr);
                    if(drawable.has(tag)&&style[attr]!=="none"&&style[attr]!==getComputedStyle(svg).color)issue("effective SVG "+attr);
                }
            }
        }
        return issues;
    },{roles:GLYPH_ROLES,vectorRoles:SVG_GLYPH_ROLES});
}

export async function assertOwnedRendering(locator,label){
    assert.deepEqual(await inspectOwnedRendering(locator),[],label+" violates native rendering policy");
}

// Exercise the checker itself in a disposable browser DOM. User labels are
// deliberately markup-looking; only rendering constructs are constrained.
export async function exerciseRenderingGuard(page){
    const fixture=page.locator("#nmr-policy-fixture");
    await page.evaluate(markup=>{
        const root=document.createElement("section");root.id="nmr-policy-fixture";root.className="rm-plot";
        root.style.color="rgb(31, 92, 63)";
        root.innerHTML=markup;
        root.querySelector(".label").textContent="<img> 🔒 SVGA";
        document.body.append(root);
    },glyphMarkup("lock")+'<span class="label"></span><span class="shape" style="background-image:linear-gradient(black,white)"></span><div class="resolution-master-json-editor-container"><div class="jsoneditor"><img alt=""></div></div>');
    try{
        await assertOwnedRendering(fixture,"legal native glyph, semantic color, label and vendor");
        await fixture.evaluate(el=>{
            el.querySelector("path").style.stroke="rgb(255, 0, 0)";
            el.querySelector(".resolution-master-json-editor-container").append(document.createElement("img"));
            const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
            el.append(svg);
            el.querySelector(".shape").style.maskImage="linear-gradient(black,white)";
            const css=document.createElement("style");
            css.textContent="#nmr-policy-fixture .label::before { content: ' '; background-image: url(data:image/png;base64,AA==); }";
            el.append(css);
        });
        const errors=await inspectOwnedRendering(fixture);
        for(const expected of ["effective SVG stroke","unexpected rendering element","unregistered SVG","SVG geometry","mask","image ::before"]){
            assert.ok(errors.some(e=>e.includes(expected)),expected+": "+errors.join("; "));
        }
    }finally{await fixture.evaluate(el=>el.remove());}
}
