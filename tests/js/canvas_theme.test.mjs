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
