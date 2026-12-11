import test from "node:test";
import assert from "node:assert/strict";
import { glyphMarkup,setGlyphLabel,SVG_GLYPH_ROLES } from "../../js/utils/semantic_glyphs.js";

test("semantic symbols are decorative and vector paint follows the foreground",()=>{
    for(const role of ["swap","lock","unlock",...SVG_GLYPH_ROLES]){
        const html=glyphMarkup(role);
        assert.match(html,new RegExp('data-rm-glyph="'+role+'"'));
        assert.match(html,/aria-hidden="true"/);
        assert.doesNotMatch(html,/<img|base64|data:image/i);
        if(SVG_GLYPH_ROLES.includes(role)){
            const paints=[...html.matchAll(/\b(?:fill|stroke)="([^"]+)"/g)].map(m=>m[1]);
            assert.ok(paints.includes("currentColor"),role);
            assert.ok(paints.every(p=>p==="none"||p==="currentColor"),role);
        }
    }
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
