import assert from "node:assert/strict";
import { mock, test } from "node:test";

mock.module(new URL("../../js/node/workspace_view.js",import.meta.url),{
    namedExports:{createWorkspaceView:()=>({render(){},cancelGesture(){}})}
});
mock.module(new URL("../../js/drawing/canvas_theme.js",import.meta.url),{
    namedExports:{subscribeNativeTheme:()=>()=>{}}
});
const {installWorkspaceWidget}=await import("../../js/node/workspace_widget.js");

function fixture(t){
    const frames=new Map(),links=[];
    let nextFrame=0;
    const doc={head:{append(link){links.push(link);}},createElement(tag){
        if(tag==="link")return Object.assign(new EventTarget(),{remove(){}});
        return {dataset:{},ownerDocument:doc,isConnected:true,clientWidth:600,querySelector:()=>({offsetHeight:450})};
    }};
    for(const [name,value] of Object.entries({document:doc,
        requestAnimationFrame:fn=>{frames.set(++nextFrame,fn);return nextFrame;},
        cancelAnimationFrame:id=>frames.delete(id)})){
        const previous=Object.getOwnPropertyDescriptor(globalThis,name);
        Object.defineProperty(globalThis,name,{value,configurable:true,writable:true});
        t.after(()=>previous?Object.defineProperty(globalThis,name,previous):delete globalThis[name]);
    }
    const calls=[];
    const controller={node:{size:[600,474],addDOMWidget:()=>({}),computeSize:()=>[600,450],setSize:()=>calls.push("size")},
        calculateNeededHeight:()=>474,syncNativeWidgetVisibility:()=>calls.push("visibility"),requestCanvasUpdate:()=>calls.push("draw")};
    const surface=installWorkspaceWidget(controller);
    return {surface,frames,links,calls};
}

test("stylesheet failure while detached survives re-add without touching the removed host",async t=>{
    const {surface,frames,links,calls}=fixture(t);
    surface.dispose();
    assert.equal(frames.size,0);
    links[0].dispatchEvent(new Event("error"));
    await Promise.resolve();
    assert.equal(surface.available,false);
    assert.deepEqual(calls,[]);
    surface.resume();
    assert.equal(surface.available,false);
    surface.dispose();
});

test("stylesheet failure on an attached workspace updates native fallback once",async t=>{
    const {surface,links,calls}=fixture(t);
    links[0].dispatchEvent(new Event("error"));
    await Promise.resolve();
    assert.equal(surface.available,false);
    assert.deepEqual(calls,["visibility","size","draw"]);
    surface.dispose();
});
