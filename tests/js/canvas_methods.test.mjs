import assert from "node:assert/strict";
import test from "node:test";
import { canvasMethods } from "../../js/canvas/resolution_master_canvas_methods.js";
test("central dimension commit enforces positive native grid bounds and rejects linked state",()=>{
    const c=Object.assign({},canvasMethods,{
        node:{properties:{canvas_min_x:0,canvas_min_y:0,canvas_max_x:2048,canvas_max_y:2048},intpos:{x:0,y:0}},
        widthWidget:{value:512},heightWidget:{value:512},latentTypeWidget:{value:"latent_128x16"},
        updateRescaleValue(){},requestCanvasUpdate(){}
    });
    assert.equal(c.setDimensions(0,40000),false);
    assert.deepEqual([c.widthWidget.value,c.heightWidget.value],[512,512]);
    assert.equal(c.setDimensions(1,40000),true);
    assert.deepEqual([c.widthWidget.value,c.heightWidget.value],[16,32768]);
    assert.equal(c.setDimensions(Infinity,512),false);
    c.hasLinkedParameter=()=>true;
    assert.equal(c.setDimensions(1024,768),false);
    assert.deepEqual([c.widthWidget.value,c.heightWidget.value],[16,32768]);
});

test("dimension commits invalidate presets and keep original independent axis requests",()=>{
    const c=Object.assign({},canvasMethods,{node:{properties:{valueX:1024,valueY:768,selectedPreset:"old"}},
        widthWidget:{value:1024},heightWidget:{value:768},latentTypeWidget:{value:"latent_auto"},resolutionIntentWidget:{value:""},updateRescaleValue(){},requestCanvasUpdate(){}});
    assert.equal(c.commitResolution({kind:"width",value:1003}),true);
    assert.deepEqual(c.currentResolution(),[1000,768]);
    assert.equal(c.node.properties.selectedPreset,null);
    assert.deepEqual(c.getResolutionIntent().action,{kind:"width",value:1003,other:768});
    assert.equal(c.commitResolution({kind:"height",value:667}),true);
    assert.deepEqual(c.currentResolution(),[1000,664]);
    assert.deepEqual(c.getResolutionIntent().action,{kind:"height",value:667,other:1003});
    assert.equal(c.commitResolution(c.getResolutionIntent().action,{latent:"latent_128x16",divisor:16}),true);
    assert.deepEqual(c.currentResolution(),[1008,672]);
    assert.equal(c.getResolutionIntent().action.other,1003);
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

test("a later free-axis edit retains the other nominal scaled request",()=>{
    const c=Object.assign({},canvasMethods,{
        node:{properties:{valueX:1000,valueY:664}},
        widthWidget:{value:1000},heightWidget:{value:664},latentTypeWidget:{value:"latent_auto"},resolutionIntentWidget:{value:""},
        updateRescaleValue(){},requestCanvasUpdate(){}
    });
    const action={kind:"automation",base:[1000,664],automatic:false,steps:[{kind:"resize",factor:.5,width:500,height:332}]};
    assert.equal(c.commitResolution(action),true);
    assert.deepEqual(c.currentResolution(),[496,328]);
    assert.equal(c.commitResolution({kind:"width",value:803}),true);
    assert.equal(c.getResolutionIntent().action.other,332);
    assert.equal(c.commitResolution(c.getResolutionIntent().action,{latent:"latent_128x16",divisor:16}),true);
    assert.deepEqual(c.currentResolution(),[800,336]);
});
