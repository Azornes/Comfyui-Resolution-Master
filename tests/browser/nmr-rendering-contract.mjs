import assert from "node:assert/strict";
import { GLYPH_ROLES, SVG_GLYPH_ROLES } from "../../js/utils/semantic_glyphs.js";

// The caller supplies an actual owned root, never the entire host document.
// The JSONEditor mount is the sole external rendering subtree within that root.
export async function assertOwnedRendering(locator, label){
    const findings=await locator.evaluate((root,{roles,vectorRoles})=>{
        const issues=[];
        const vendor=root.querySelector(".resolution-master-json-editor-container");
        const nodes=[root,...root.querySelectorAll("*")].filter(el=>!vendor||el===vendor||!vendor.contains(el));
        for(const el of nodes){
            const tag=el.localName,role=el.getAttribute("data-rm-glyph"),style=getComputedStyle(el);
            if(["canvas","img","image","foreignobject"].includes(tag.toLowerCase()))issues.push("unexpected "+tag);
            if(tag==="svg"&&!vectorRoles.includes(role))issues.push("unregistered SVG: "+role);
            if(role){
                if(!roles.includes(role))issues.push("unknown glyph "+role);
                if(tag!==(vectorRoles.includes(role)?"svg":"span"))issues.push("wrong glyph element "+role);
                if(el.getAttribute("aria-hidden")!=="true")issues.push("exposed decorative glyph "+role);
                if(el.parentElement&&style.color!==getComputedStyle(el.parentElement).color)issues.push("non-inherited foreground "+role);
            }
            if(style.maskImage!=="none")issues.push("mask on "+tag+" "+(role||""));
            if(/url\\s*\\(/i.test(style.backgroundImage))issues.push("image background on "+tag);
            if(el.closest(".rm-plot,.resolution-master-ratio-silhouette")&&tag==="svg")issues.push("SVG geometry");
            if(tag==="svg"&&vectorRoles.includes(role)){
                for(const child of el.querySelectorAll("[fill],[stroke]")){
                    for(const attr of ["fill","stroke"]){
                        const paint=child.getAttribute(attr);
                        if(paint!==null&&paint!=="none"&&paint!=="currentColor")issues.push("fixed SVG paint "+role);
                    }
                }
            }
        }
        return issues;
    },{roles:GLYPH_ROLES,vectorRoles:SVG_GLYPH_ROLES});
    assert.deepEqual(findings,[],label+" violates native rendering policy");
}
