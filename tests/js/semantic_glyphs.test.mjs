import test from "node:test";
import assert from "node:assert/strict";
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
