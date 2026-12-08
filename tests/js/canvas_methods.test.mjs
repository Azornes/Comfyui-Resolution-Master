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

test("redraw coalesces by frame handle including zero and uses the node's owning graph",t=>{
    const frames=new Map(),calls=[];
    let next=0;
    for(const [name,value] of Object.entries({
        requestAnimationFrame:fn=>{const id=next++;frames.set(id,fn);return id;},
        cancelAnimationFrame:id=>frames.delete(id)
    })){
        const previous=Object.getOwnPropertyDescriptor(globalThis,name);
        Object.defineProperty(globalThis,name,{value,configurable:true,writable:true});
        t.after(()=>previous?Object.defineProperty(globalThis,name,previous):delete globalThis[name]);
    }
    const c=Object.assign({},canvasMethods,{
        node:{graph:{setDirtyCanvas(){calls.push("owner");}}},
        app:{graph:{setDirtyCanvas(){calls.push("app");}}},
        workspaceSurface:{requestDraw(){calls.push("draw");}}
    });
    c.requestCanvasUpdate();c.requestCanvasUpdate(true);
    assert.equal(frames.size,1);
    assert.equal(c._canvasUpdateFrame,0);
    assert.equal(Object.hasOwn(c,"_canvasUpdateScheduled"),false);
    const callback=frames.get(0);frames.delete(0);callback();
    assert.deepEqual(calls,["draw","owner"]);
    assert.equal(c._canvasUpdateFrame,null);
    c.requestCanvasUpdate();
    c._disposed=true;
    const pending=frames.get(1);frames.delete(1);pending();
    assert.deepEqual(calls,["draw","owner"]);
    assert.equal(c._canvasUpdateFrame,null);
});
