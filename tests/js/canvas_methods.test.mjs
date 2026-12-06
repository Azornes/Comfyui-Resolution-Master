import assert from "node:assert/strict";
import test from "node:test";
import { canvasMethods } from "../../js/canvas/resolution_master_canvas_methods.js";
test("central dimension commit enforces integer latent-safe bounds and rejects linked state",()=>{
    const c=Object.assign({},canvasMethods,{
        node:{properties:{canvas_min_x:0,canvas_min_y:0,canvas_max_x:2048,canvas_max_y:2048},intpos:{x:0,y:0}},
        widthWidget:{value:512},heightWidget:{value:512},latentTypeWidget:{value:"latent_128x16"},
        updateRescaleValue(){},requestCanvasUpdate(){}
    });
    assert.equal(c.setDimensions(0,40000),true);
    assert.deepEqual([c.widthWidget.value,c.heightWidget.value],[16,32768]);
    assert.equal(c.setDimensions(Infinity,512),false);
    c.hasLinkedParameter=()=>true;
    assert.equal(c.setDimensions(1024,768),false);
    assert.deepEqual([c.widthWidget.value,c.heightWidget.value],[16,32768]);
});

test("dimension commits invalidate exact presets and preserve explicit format intent",()=>{
    const c=Object.assign({},canvasMethods,{node:{properties:{valueX:1024,valueY:768,selectedPreset:"old"}},widthWidget:{value:1024},heightWidget:{value:768},updateRescaleValue(){},requestCanvasUpdate(){}});
    c.setDimensions(1000,752,{formatIntent:{ratio:4/3,targetMP:.75,longEdge:1000}});
    assert.equal(c.node.properties.selectedPreset,null);
    assert.equal(c.node.properties.baseTargetMegapixels,.75);
    c.setDimensions(512,512);
    assert.equal(c.node.properties.formatSizing,"exact");
    assert.equal(c.node.properties.baseTargetMegapixels,.262144);
});
