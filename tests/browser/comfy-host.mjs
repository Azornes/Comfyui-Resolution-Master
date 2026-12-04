import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const browser=await chromium.launch({headless:true});
await mkdir("host-artifacts",{recursive:true});
try{
    const page=await browser.newPage({viewport:{width:1440,height:1200},deviceScaleFactor:1});
    const errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    await page.goto("http://127.0.0.1:8188",{waitUntil:"domcontentloaded"});
    await page.waitForFunction(()=>window.app?.graph&&window.LiteGraph?.registered_node_types?.ResolutionMaster,{},{timeout:120000});
    // Fresh ComfyUI profiles may open the Templates modal above the graph.
    const dismissTemplates=async()=>{
        await page.keyboard.press("Escape");
        const close=page.getByRole("button",{name:/^close$/i});
        if(await close.count()===1 && await close.isVisible()) await close.click();
        await page.waitForTimeout(500);
        if(await page.getByText("All Templates",{exact:true}).isVisible().catch(()=>false)) {
            await page.mouse.click(1323,157); // close icon on the template dialog at this fixed viewport
            await page.waitForTimeout(500);
        }
        assert.equal(await page.getByText("All Templates",{exact:true}).isVisible().catch(()=>false),false,"Template modal still obscures graph");
    };
    await page.waitForTimeout(1800);
    await dismissTemplates();
    const nodeId=await page.evaluate(()=>{
        const app=window.app;
        app.graph.clear();
        const node=window.LiteGraph.createNode("ResolutionMaster");
        if(!node?.resolutionMaster)throw new Error("Custom node extension was not attached");
        node.pos=[230,100];app.graph.add(node);
        const c=node.resolutionMaster;
        c.setDimensions(1024,768);
        node.properties.selectedCategory="Standard";
        node.properties.aspectLock=true;
        node.properties.rescaleMode="resolution";
        c.updateRescaleValue();
        app.canvas.ds.scale=0.9;
        app.canvas.ds.offset=[0,0];
        c.requestCanvasUpdate(true);
        app.graph.setDirtyCanvas(true,true);
        return node.id;
    });
    const check=async(mode)=>{
        await page.evaluate(async enabled=>{
            const app=window.app;
            if(app.extensionManager?.setting?.set)await app.extensionManager.setting.set("Comfy.VueNodes.Enabled",enabled);
            else await app.ui.settings.setSettingValue("Comfy.VueNodes.Enabled",enabled);
        },mode);
        await page.waitForFunction(enabled=>Boolean(window.LiteGraph.vueNodesMode)===enabled,mode,{timeout:30000});
        await page.waitForFunction(id=>{
            const c=window.app.graph.getNodeById(id)?.resolutionMaster;
            return c?.controls?.menuBtn&&c.controls?.autoResizeCheckbox&&c.controls?.scaleSlider;
        },nodeId,{timeout:30000});
        await page.waitForTimeout(1000);
        await dismissTemplates();
        const state=await page.evaluate(id=>{
            const node=window.app.graph.getNodeById(id);
            return {size:[...node.size],inputs:node.inputs.map(s=>({name:s.name,type:s.type,hidden:s.hidden,link:s.link})),outputs:node.outputs.length,controls:Object.keys(node.resolutionMaster.controls),width:node.resolutionMaster.widthWidget.value,height:node.resolutionMaster.heightWidget.value};
        },nodeId);
        assert.equal(state.outputs,5);
        assert.deepEqual(state.inputs.filter(s=>!s.hidden).map(s=>s.name),["input_image","model"]);
        assert.ok(state.inputs.some(s=>s.name==="input_image"&&s.type==="IMAGE"));
        assert.ok(state.inputs.some(s=>s.name==="model"&&s.type==="MODEL"));
        assert.deepEqual([state.width,state.height],[1024,768]);
        assert.ok(state.size[0]>=560);
        assert.ok(["categoryDropdown","scaleSlider","autoResizeCheckbox","canvas2d","menuBtn"].every(k=>state.controls.includes(k)));
        if(mode){
            const node=page.locator('.lg-node[data-node-id="'+nodeId+'"]');
            await node.waitFor({state:"visible",timeout:30000});
            await node.screenshot({path:"host-artifacts/vue-node.png"});
            const lock=page.getByRole("button",{name:"Lock aspect ratio",exact:true});
            await lock.focus();await lock.press("Enter");
            assert.equal(await page.evaluate(id=>window.app.graph.getNodeById(id).properties.aspectLock,nodeId),false);
            await lock.press("Enter");
        }else await page.screenshot({path:"host-artifacts/classic-graph.png"});
        console.log("Host renderer",mode?"Vue":"classic",JSON.stringify(state));
    };
    await check(false);await check(true);
    assert.deepEqual(errors.filter(x=>/resolution_master|reference_workspace|reference_accessibility|Resolution Master/i.test(x)),[]);
    console.log("Real ComfyUI host: both renderers, native ports, reference controls and Vue keyboard activation passed.");
}finally{await browser.close();}
