import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync,readFileSync,existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { glyphMarkup,setGlyph,setGlyphLabel,GLYPH_ROLES,SVG_GLYPH_ROLES } from "../../js/utils/semantic_glyphs.js";
test("closed registry renders one decorative synchronous glyph per role",()=>{
    assert.equal(new Set(GLYPH_ROLES).size,GLYPH_ROLES.length);
    for(const role of GLYPH_ROLES){
        const html=glyphMarkup(role);
        assert.match(html,new RegExp('data-rm-glyph="'+role+'"'));
        assert.match(html,/aria-hidden="true"/);
        assert.doesNotMatch(html,/<img|base64|mask:|data:image|onload=/i);
        if(SVG_GLYPH_ROLES.includes(role)){
            assert.match(html,/^<svg/);
            assert.match(html,/currentColor/);
        }else assert.match(html,/^<span/);
    }
    assert.throws(()=>glyphMarkup('"><img>'),RangeError);
    assert.throws(()=>glyphMarkup("swap",{size:"14;evil"}),RangeError);
});
test("stateful glyph updates only when the semantic role changes",()=>{
    let writes=0,html="";
    const element={
        firstElementChild:{getAttribute:()=> "lock"},
        set innerHTML(value){writes++;html=value;}
    };
    setGlyph(element,"lock",{size:15,workspace:true});
    assert.equal(writes,0);
    setGlyph(element,"unlock",{size:15,workspace:true});
    assert.equal(writes,1);
    assert.match(html,/data-rm-glyph="unlock"/);
});

test("glyph labels remain text, including markup-looking user values",()=>{
    const original=globalThis.document;
    try{
        globalThis.document={createTextNode:text=>({nodeType:3,text})};
        const element={innerHTML:"",children:[],appendChild(node){this.children.push(node);}};
        setGlyphLabel(element,"add","<img src=x onerror=alert(1)>",{size:18});
        assert.doesNotMatch(element.innerHTML,/<img/);
        assert.deepEqual(element.children,[{nodeType:3,text:"<img src=x onerror=alert(1)>"}]);
    }finally{
        if(original===undefined)delete globalThis.document;else globalThis.document=original;
    }
});
test("owned production and tests have no dependency on the deleted image pipeline",()=>{
    const root=fileURLToPath(new URL("../../",import.meta.url));
    assert.equal(existsSync(join(root,"js/utils/icon_utils.js")),false);
    const walk=dir=>readdirSync(dir,{withFileTypes:true}).flatMap(entry=>{
        const path=join(dir,entry.name);
        return entry.isDirectory()?(entry.name==="lib"?[]:walk(path)):[path];
    });
    const files=[...walk(join(root,"js")),...walk(join(root,"tests"))]
        .filter(path=>/\.(?:js|mjs)$/.test(path)&&!path.endsWith("semantic_glyphs.test.mjs")&&!path.endsWith("nmr-glyph-probe.mjs"));
    for(const path of files){
        const source=readFileSync(path,"utf8");
        assert.doesNotMatch(source,/icon_utils\.js|\b(?:loadIcons|applyIconMask|getIconHtml|inlineSvgIcons)\b/,path);
        if(path.startsWith(join(root,"js")+ "/"))assert.doesNotMatch(source,/\bnew\s+Image\s*\(|data:image\/svg|\bmask(?:Image)?\s*[:=]\s*["'`].*url\(/i,path);
    }
});
