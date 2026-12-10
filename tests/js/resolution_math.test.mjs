import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { nearestGrid, resolveSize, nextLock, captureLock, legacyLockMode } from "../../js/canvas/resolution_math.js";
const fixture=JSON.parse(readFileSync(new URL("../fixtures/urc_resolution_contract.json",import.meta.url),"utf8"));
for(const c of fixture.transitions)test("lock "+c.mode+" / "+c.click,()=>assert.equal(nextLock(c.mode,c.click),c.expected));
for(const c of fixture.rounding)test("grid "+c.raw+" / "+c.divisor,()=>assert.equal(nearestGrid(c.raw,c.divisor),c.expected));
for(const c of fixture.cases)test(c.name,()=>assert.deepEqual(resolveSize(c),c.expected));
for(const c of fixture.migration)test("migration "+JSON.stringify(c.old),()=>assert.equal(legacyLockMode(c.old),c.expected));
test("lock capture uses meaningful targets but leaves all with actual values",()=>{
    assert.equal(captureLock("ratio",[1000,1008],8,"none",125/126),125/126);
    assert.equal(captureLock("mp",[1000,1008],8,"none",null,1000000),1000000);
    assert.equal(captureLock("mp",[1000,1008],8,"all",null,1000000),1008000);
    assert.equal(captureLock("ratio",[1000,1008],8,"all",1),1000/1008);
});
test("reject malformed inputs and inconsistent linked/locked axes",()=>{
    const base={current:[1024,768],divisor:8,action:{kind:"pair",width:1024,height:768}};
    for(const bad of [{divisor:0},{divisor:NaN},{current:[true,768]},{action:{kind:"width",value:"1000"}},{lock:"width",linked:{width:1000}},{linked:{height:null}}])
        assert.equal(resolveSize({...base,...bad}),null);
});
