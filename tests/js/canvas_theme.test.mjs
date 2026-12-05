import assert from "node:assert/strict";
import test from "node:test";
import {resolveCanvasTheme,contrastRatio,visibleColor,subscribeNativeTheme} from "../../js/drawing/canvas_theme.js";

test("Classic uses host widget palette and font; Vue uses scoped CSS tokens",()=>{
    const old=globalThis.LiteGraph;
    const tokens={"--input":"#ededed","--foreground":"#101010","--primary":"#345678","--node-widget-radius":"4px","--node-radius":"0.5rem"};
    const style={fontFamily:"monospace",fontSize:"16px",getPropertyValue:n=>tokens[n]??""};
    const root={isConnected:true,ownerDocument:{defaultView:{getComputedStyle:()=>style}}};
    root.ownerDocument.documentElement=root;
    try{
        globalThis.LiteGraph={vueNodesMode:false,WIDGET_BGCOLOR:"#123456",WIDGET_TEXT_COLOR:"#abcdef",WIDGET_OUTLINE_COLOR:"#555",DEFAULT_FONT:"serif"};
        const classic=resolveCanvasTheme(null,root);
        assert.equal(classic.field,"#123456");
        assert.equal(classic.text,"#abcdef");
        assert.equal(classic.fontFamily,"serif");
        assert.equal(classic.panel,null);
        globalThis.LiteGraph.vueNodesMode=true;
        const vue=resolveCanvasTheme(null,root);
        assert.equal(vue.field,"#ededed");
        assert.equal(vue.text,"#101010");
        assert.equal(vue.accent,"#345678");
        assert.equal(vue.fontFamily,"monospace");
        assert.equal(vue.radius,4);
        assert.equal(vue.nodeRadius,8);
        tokens["--input"]="#d0d0d0";
        assert.equal(resolveCanvasTheme(null,root).field,"#d0d0d0");
        assert.equal(vue.field,"#ededed");
    }finally{if(old===undefined)delete globalThis.LiteGraph;else globalThis.LiteGraph=old;}
});

test("low-contrast primary yields a readable native indicator; foreground controls retain native semantics",()=>{
    const old=globalThis.LiteGraph;
    const tokens={"--input":"#e1e1e1","--foreground":"#171718","--background":"#ffffff","--primary":"#31b9f4","--border":"#b4b4b4","--muted":"#d9d9d9","--node-widget-border-width":"0px","--text-xs":"0.75rem"};
    const style={fontFamily:"Inter",fontSize:"16px",getPropertyValue:n=>tokens[n]??""};
    const root={isConnected:true,ownerDocument:{defaultView:{getComputedStyle:()=>style}}};
    root.ownerDocument.documentElement=root;
    try{
        globalThis.LiteGraph={vueNodesMode:true};
        const t=resolveCanvasTheme(null,root);
        assert.equal(t.switchOn,"#171718");
        assert.equal(t.switchThumbOn,"#ffffff");
        assert.equal(t.switchOff,"#b4b4b4");
        assert.equal(t.indicator,"#171718");
        assert.equal(t.frameAccent,"#171718");
        assert.ok(contrastRatio(t.frameAccent,t.field)>=3);
        assert.ok(contrastRatio(t.selectionText,t.active)>=4.5);
        assert.equal(t.borderWidth,0);
        assert.equal(t.baseFont,12);
        assert.equal(visibleColor("#222",["#aaa","#fff"]),"#aaa");
        assert.equal(visibleColor("#fff",["#eee"]),"#000");
    }finally{if(old===undefined)delete globalThis.LiteGraph;else globalThis.LiteGraph=old;}
});

test("shared theme subscription releases listeners and supports repeated disposal/resume",()=>{
    const old=globalThis.MutationObserver;
    let created=0, disconnected=0, notify;
    const listeners=new Set();
    class Observer {constructor(cb){created++;notify=cb;}observe(){}disconnect(){disconnected++;}}
    const events={addEventListener:(type,cb)=>listeners.add(cb),removeEventListener:(type,cb)=>listeners.delete(cb)};
    const doc={documentElement:{},body:{},fonts:events,defaultView:{matchMedia:()=>events}};
    let a=0,b=0;
    try{
        globalThis.MutationObserver=Observer;
        const stopA=subscribeNativeTheme(doc,()=>a++);
        const stopB=subscribeNativeTheme(doc,()=>b++);
        assert.equal(created,1);
        notify();assert.deepEqual([a,b],[1,1]);
        stopA();stopA();notify();assert.deepEqual([a,b],[1,2]);
        assert.equal(disconnected,0);
        stopB();assert.equal(disconnected,1);assert.equal(listeners.size,0);
        const resume=subscribeNativeTheme(doc,()=>a++);
        stopA();notify();assert.equal(a,2);assert.equal(created,2);
        resume();assert.equal(disconnected,2);
    }finally{if(old===undefined)delete globalThis.MutationObserver;else globalThis.MutationObserver=old;}
});
