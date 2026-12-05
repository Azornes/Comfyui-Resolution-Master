import assert from "node:assert/strict";
import {test} from "node:test";
import {FORMAT_GROUPS,FORMAT_PRESETS,parseRatio,ratioLabel,formatState,alignmentFor,solveFormat,targetForRatio,normalizeTargetMP,formatFrame,ratioFromDrag} from "../../js/canvas/format_model.js";
import {presetCategories} from "../../js/presets/preset_categories.js";
test("format catalogue covers all Standard named ratios and their inverse",()=>{
    for(const name of Object.keys(presetCategories.Standard)){
        const ratio=parseRatio(name.split(" ")[0]);
        assert.ok(FORMAT_PRESETS.some(s=>Math.abs(parseRatio(s)-ratio)<1e-9),name);
        assert.ok(FORMAT_PRESETS.some(s=>Math.abs(parseRatio(s)-1/ratio)<1e-9),name);
    }
    assert.ok(FORMAT_GROUPS[0].ratios.every(s=>parseRatio(s)>1));
    assert.ok(FORMAT_GROUPS[1].ratios.every(s=>parseRatio(s)<1));
});
test("migration derives intent from dimensions without changing them",()=>{
    assert.deepEqual(formatState({},1024,768),{ratio:4/3,targetMP:.786432,actualMP:.786432,locked:false,width:1024,height:768});
    assert.equal(ratioLabel(4/3),"4:3");
    assert.equal(parseRatio("0:0"),null);assert.equal(parseRatio("1e8"),null);
});
test("pixel budget and shape are independent, including 30 MP and latent alignment",()=>{
    for(const ratio of [1,4/3,9/16,1/3,3])for(const mp of [.1,1,2,20,30]){
        const d=solveFormat(ratio,mp,8);
        assert.equal(d.width%8,0);assert.equal(d.height%8,0);
        assert.ok(Math.abs(d.width/d.height/ratio-1)<.05);
        assert.ok(Math.abs(d.width*d.height/1e6/mp-1)<.05);
    }
    assert.equal(alignmentFor({snapValue:24},"latent_128x16"),48);
    assert.deepEqual(formatFrame({x:0,y:0,w:240,h:240},4/3,10),{x:10,y:37.5,w:220,h:165});
    const p={x:0,y:0,w:240,h:240},f=formatFrame(p,4/3,10);
    assert.ok(Math.abs(ratioFromDrag("x",f,p,230,120)-4/3)<.001);
});
test("MP lock retains requested area; unlocked keeps long edge; manual limits apply",()=>{
    const s=formatState({formatRatio:4/3,baseTargetMegapixels:2,megapixelLock:true},1632,1224);
    assert.equal(targetForRatio(s,9/16),2);
    assert.equal(targetForRatio({...s,locked:false},1),1632**2/1e6);
    assert.equal(normalizeTargetMP(60),30);assert.equal(normalizeTargetMP(0),.1);assert.equal(normalizeTargetMP(NaN),null);
    const d=solveFormat(32,30,64);assert.ok(d.width<=32768&&d.height>0);
});
