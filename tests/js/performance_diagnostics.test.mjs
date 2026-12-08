import assert from "node:assert/strict";
import test from "node:test";

import { performanceDiagnostics as diagnostics } from "../../js/utils/performance_diagnostics.js";

test("diagnostic enable/disable restores owned host methods and leaves external wrappers intact", () => {
    const saved = new Map(["LGraphCanvas","document","requestAnimationFrame","cancelAnimationFrame"].map(key =>
        [key,Object.getOwnPropertyDescriptor(globalThis,key)]));
    let frameId = 0;
    const frames = new Map();
    globalThis.requestAnimationFrame = callback => { frames.set(++frameId,callback); return frameId; };
    globalThis.cancelAnimationFrame = id => frames.delete(id);
    class Base { draw() { return this.value; } }
    class Canvas extends Base { drawBackCanvas(value) { return value+1; } }
    const originalBack = Canvas.prototype.drawBackCanvas;
    const locked = () => 10;
    Object.defineProperty(Canvas.prototype,"processMouseMove",{value:locked,writable:false});
    const node = new Canvas();
    node.value = 17;
    let handler = function(value) { return this.value+value; };
    const originalHandler = handler;
    const canvas = {value:4};
    Object.defineProperty(canvas,"onpointermove",{get:()=>handler,set:value=>{handler=value;}});
    globalThis.LGraphCanvas = Canvas;
    globalThis.document = {getElementById:()=>canvas};

    try {
        diagnostics.reset();
        diagnostics.enable({persist:false});
        const first = Canvas.prototype.draw;
        assert.notEqual(first, Base.prototype.draw);
        assert.equal(node.draw(),17);
        assert.equal(node.drawBackCanvas(2),3);
        assert.equal(node.processMouseMove(),10);
        assert.equal(canvas.onpointermove(3),7);
        assert.equal(diagnostics.snapshot().length,3);
        diagnostics.disable({persist:false,report:false});
        assert.equal(Object.hasOwn(Canvas.prototype,"draw"),false);
        assert.equal(Canvas.prototype.drawBackCanvas,originalBack);
        assert.equal(Canvas.prototype.processMouseMove,locked);
        assert.equal(canvas.onpointermove,originalHandler);
        assert.equal(frames.size,0);

        diagnostics.enable({persist:false});
        const second = Canvas.prototype.draw;
        assert.notEqual(second,first);
        const thirdParty = function() { return second.call(this)+1; };
        Canvas.prototype.draw = thirdParty;
        diagnostics.reset();
        assert.equal(node.draw(),18);
        assert.equal(diagnostics.snapshot().some(entry=>entry.operation==="litegraph.draw"),false);
        assert.equal(diagnostics.report().state.liteGraphProfiledMethods.includes("draw"),false);
        diagnostics.disable({persist:false,report:false});
        assert.equal(Canvas.prototype.draw,thirdParty);
        diagnostics.reset();
        diagnostics.enable({persist:false});
        assert.equal(node.draw(),18);
        assert.equal(diagnostics.snapshot().find(entry=>entry.operation==="litegraph.draw").count,1);
        diagnostics.disable({persist:false,report:false});
        assert.equal(Canvas.prototype.draw,thirdParty);
        diagnostics.reset();
        assert.equal(diagnostics.report().state.liteGraphProfilerActive,false);

        const replacement={onpointermove(){return 9;}};
        const replacementOriginal=replacement.onpointermove;
        let target=canvas;
        globalThis.document={getElementById:()=>target};
        diagnostics.enable({persist:false});
        target=replacement;
        assert.equal(diagnostics.report().state.graphCanvasHandlerProfilerActive,true);
        assert.equal(canvas.onpointermove,originalHandler);
        assert.notEqual(replacement.onpointermove,replacementOriginal);
        diagnostics.reset();
        assert.equal(replacement.onpointermove(),9);
        assert.equal(diagnostics.snapshot().find(e=>e.operation==="dom.graphCanvas.onpointermove").count,1);
        const captured=replacement.onpointermove;
        const delegating=function(){return captured.call(this)+1;};
        replacement.onpointermove=delegating;
        diagnostics.reset();
        assert.equal(replacement.onpointermove(),10);
        assert.equal(diagnostics.snapshot().some(e=>e.operation==="dom.graphCanvas.onpointermove"),false);
        assert.equal(diagnostics.report().state.graphCanvasHandlerProfilerActive,false);
        diagnostics.disable({persist:false,report:false});
        assert.equal(replacement.onpointermove,delegating);
        diagnostics.enable({persist:false});
        diagnostics.reset();
        assert.equal(replacement.onpointermove(),10);
        assert.equal(diagnostics.snapshot().find(e=>e.operation==="dom.graphCanvas.onpointermove").count,1);
        const foreign=()=>12;
        replacement.onpointermove=foreign;
        diagnostics.reset();
        assert.equal(replacement.onpointermove(),12);
        assert.equal(diagnostics.snapshot().some(e=>e.operation==="dom.graphCanvas.onpointermove"),false);
        assert.equal(diagnostics.report().state.graphCanvasHandlerProfilerActive,false);
        diagnostics.disable({persist:false,report:false});
        assert.equal(replacement.onpointermove,foreign);

        globalThis.document = {getElementById:()=>null};
        diagnostics.enable({persist:false});
        assert.equal(frames.size,2); // frame monitor and delayed canvas installation
        diagnostics.disable({persist:false,report:false});
        assert.equal(frames.size,0);
    } finally {
        diagnostics.disable({persist:false,report:false});
        diagnostics.reset();
        for (const [key,descriptor] of saved) {
            if (descriptor) Object.defineProperty(globalThis,key,descriptor);
            else delete globalThis[key];
        }
    }
});
