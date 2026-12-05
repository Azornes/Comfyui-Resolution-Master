import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";

const browser=await chromium.launch({headless:true});
await mkdir("host-artifacts",{recursive:true});
try {
    const page=await browser.newPage({viewport:{width:1600,height:1300},deviceScaleFactor:1});
    const errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    await page.goto("http://127.0.0.1:8188",{waitUntil:"domcontentloaded"});
    await page.waitForFunction(()=>window.app?.graph&&window.LiteGraph?.registered_node_types?.ResolutionMaster,{},{timeout:120000});
    const dismissTemplates=async()=>{
        await page.keyboard.press("Escape");
        const close=page.getByRole("button",{name:/^close$/i});
        if(await close.count()===1&&await close.isVisible())await close.click();
        await page.waitForTimeout(500);
        if(await page.getByText("All Templates",{exact:true}).isVisible().catch(()=>false)) {
            const closeButton=page.locator('button[aria-label*="Close"],button[title*="Close"]').filter({visible:true}).last();
            if(await closeButton.count())await closeButton.click();
        }
        assert.equal(await page.getByText("All Templates",{exact:true}).isVisible().catch(()=>false),false,"Template modal still obscures graph");
    };
    await page.waitForTimeout(1800);
    await dismissTemplates();
    let nodeId=await page.evaluate(()=>{
        const app=window.app,lg=window.LiteGraph;
        app.graph.clear();
        const node=lg.createNode("ResolutionMaster");
        if(!node?.resolutionMaster?.workspaceSurface)throw new Error("Native workspace not registered");
        node.pos=[400,100];app.graph.add(node);
        const c=node.resolutionMaster;
        if(!c.isCompactWorkspace())throw new Error("New nodes must start in Compact mode");
        c.setDimensions(1024,768);
        node.properties.selectedCategory="Standard";
        node.properties.aspectLock=true;
        node.properties.rescaleMode="resolution";
        c.updateRescaleValue();c.syncBackendFallbackWidgets();
        const source=lg.createNode("LoadImage");
        const sink=lg.createNode("EmptyLatentImage");
        const model=lg.createNode("CheckpointLoaderSimple");
        if(!source||!sink||!model)throw new Error("Missing built-in graph fixtures");
        source.pos=[50,150];model.pos=[50,500];sink.pos=[1100,100];
        for(const n of [source,model,sink])app.graph.add(n);
        source.connect(source.outputs.findIndex(x=>x.type==="IMAGE"),node,node.inputs.findIndex(x=>x.name==="input_image"));
        model.connect(model.outputs.findIndex(x=>x.type==="MODEL"),node,node.inputs.findIndex(x=>x.name==="model"));
        node.connect(0,sink,sink.inputs.findIndex(x=>x.name==="width"));
        app.canvas.ds.scale=.85;app.canvas.ds.offset=[0,0];
        c.requestCanvasUpdate(true);app.graph.setDirtyCanvas(true,true);
        return node.id;
    });
    const surface=page.locator('[data-resolution-master-workspace="true"]').filter({visible:true});
    const inspect=()=>page.evaluate(id=>{
        const node=window.app.graph.getNodeById(id),c=node.resolutionMaster;
        return {size:[...node.size],bounds:typeof node.getBounding==="function"?Array.from(node.getBounding()):null,workspace:c.getWorkspaceSize(),outputs:node.outputs.map(s=>s.name),
            image:node.isInputConnected(node.inputs.findIndex(s=>s.name==="input_image")),
            model:node.isInputConnected(node.inputs.findIndex(s=>s.name==="model")),
            downstream:node.isOutputConnected(0),
            controlKeys:Object.keys(c.controls),stableControls:Object.fromEntries(Object.entries(c.controls).filter(([key])=>key.startsWith("format_")||key.startsWith("formatHandle")||["formatCustomBtn","swapBtn","megapixelLockBtn","widthValueArea","heightValueArea","batchSizeValueArea","headerLatValueArea"].includes(key))),dims:[c.widthWidget.value,c.heightWidget.value],
            nativeTitle:node.title,customCount:node.widgets.filter(w=>w.name==="resolution_master_ui").length};
    },nodeId);
    for(const mode of [false,true]){
        await page.evaluate(async enabled=>{
            const app=window.app;
            if(app.extensionManager?.setting?.set)await app.extensionManager.setting.set("Comfy.VueNodes.Enabled",enabled);
            else await app.ui.settings.setSettingValue("Comfy.VueNodes.Enabled",enabled);
        },mode);
        await page.waitForFunction(enabled=>Boolean(window.LiteGraph.vueNodesMode)===enabled,mode,{timeout:30000});
        await surface.waitFor({state:"visible",timeout:30000});
        await page.waitForFunction(id=>window.app.graph.getNodeById(id)?.resolutionMaster?.controls?.menuBtn,nodeId,{timeout:30000});
        await dismissTemplates();
        // Use the real host palette setting, not injected extension colors.
        // Sample an empty part of the metric widget; compare with host's actual
        // CSS/LiteGraph widget fill, and require repaint after each switch.
        const paletteSample=()=>page.evaluate(id=>{
            const c=window.app.graph.getNodeById(id).resolutionMaster;
            const canvas=c.workspaceSurface.root.querySelector("canvas");
            const width=c.getWorkspaceSize()[0], scale=width/600;
            const style=getComputedStyle(canvas), lg=window.LiteGraph;
            const css=(...names)=>names.map(n=>style.getPropertyValue(n).trim()).find(Boolean);
            const expected=lg.vueNodesMode?(css("--input","--component-node-widget-background","--comfy-input-bg")||lg.WIDGET_BGCOLOR):lg.WIDGET_BGCOLOR;
            const sample=document.createElement("canvas");sample.width=sample.height=1;
            const ref=sample.getContext("2d");ref.fillStyle=expected;ref.fillRect(0,0,1,1);
            const wanted=Array.from(ref.getImageData(0,0,1,1).data);
            const x=Math.floor(402*scale*canvas.width/width);
            const y=Math.floor((c.getManualContentStartY()+15*scale)*canvas.height/c.getWorkspaceSize()[1]);
            const actual=Array.from(canvas.getContext("2d").getImageData(x,y,1,1).data);
            return {actual,wanted,match:actual.every((v,i)=>Math.abs(v-wanted[i])<=1)};
        },nodeId);
        const setPalette=async palette=>{
            await page.evaluate(async value=>{
                const app=window.app;
                if(app.extensionManager?.setting?.set)await app.extensionManager.setting.set("Comfy.ColorPalette",value);
                else await app.ui.settings.setSettingValue("Comfy.ColorPalette",value);
            },palette);
        };
        // Poll the sampled paint, not a fixed wait, because host theme application is asynchronous.
        const waitPaint=async previous=>{
            for(let attempt=0;attempt<80;attempt++){
                const sample=await paletteSample();
                if(sample.match&&(!previous||sample.wanted.some((v,i)=>v!==previous[i])))return sample;
                await page.waitForTimeout(100);
            }
            throw Error("Native palette did not repaint the workspace: "+JSON.stringify(await paletteSample()));
        };
        await setPalette("dark");
        const dark=await waitPaint();
        await setPalette("light");
        const light=await waitPaint(dark.wanted);
        assert.notDeepEqual(light.actual,dark.actual);
        await surface.screenshot({path:"host-artifacts/"+(mode?"vue":"classic")+"-light.png"});
        await setPalette("dark");
        await waitPaint(light.wanted);
        // Individually colored node backgrounds are still owned by the host;
        // the extension must never paint its former outer shell over them.
        const transparent=await page.evaluate(id=>{
            const node=window.app.graph.getNodeById(id);
            const c=node.resolutionMaster,canvas=c.workspaceSurface.root.querySelector("canvas");
            const old=node.bgcolor;
            node.bgcolor="#426a54";
            c.requestCanvasUpdate(true);
            const pixel=canvas.getContext("2d").getImageData(1,1,1,1).data[3];
            node.bgcolor=old;
            c.requestCanvasUpdate(true);
            return pixel;
        },nodeId);
        assert.equal(transparent,0,"host node background must remain visible");
        const s=await inspect();
        assert.deepEqual(s.outputs,["width","height","rescale_factor","batch_size","latent"]);
        assert.ok(s.image&&s.model&&s.downstream,"native graph links must survive renderer changes");
        assert.deepEqual(s.dims,[1024,768]);
        assert.equal(s.customCount,1);
        if(!mode){
            assert.ok(s.controlKeys.includes("baseMPSlider")&&!s.controlKeys.includes("tab_resolution"),"New node must render Compact controls");
            await surface.getByRole("button",{name:"Expand workspace",exact:true}).press("Enter");
            await page.waitForFunction(id=>!!window.app.graph.getNodeById(id)?.resolutionMaster?.controls?.tab_resolution,nodeId);
        }
        await surface.getByRole("tab",{name:"Resolution",exact:true}).focus();
        await surface.getByRole("tab",{name:"Resolution",exact:true}).press("Enter");
        await page.waitForFunction(id=>!!window.app.graph.getNodeById(id)?.resolutionMaster?.controls?.baseMPSlider,nodeId);
        const visible=await inspect();
        assert.ok(["categoryDropdown","baseMPSlider","formatHandleX","tab_scaling","tab_automation","menuBtn"].every(k=>visible.controlKeys.includes(k)));
        const activate=async name=>{const button=surface.getByRole(["Resolution","Scaling","Automation"].includes(name)?"tab":"button",{name,exact:true});await button.focus();await button.press("Enter");};
        await activate("Lock megapixels");
        await activate("Set base target 20 megapixels");
        await activate("Aspect ratio 9:16");
        const portrait=await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.getFormatState(),nodeId);
        assert.equal(portrait.targetMP,20);assert.equal(portrait.ratio,9/16);
        await activate("Swap dimensions");
        const landscape=await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.getFormatState(),nodeId);
        assert.equal(landscape.ratio,16/9);assert.equal(landscape.targetMP,20);
        for(const tab of ["Resolution","Scaling","Automation"]){
            await activate(tab);
            const marker={Resolution:"baseMPSlider",Scaling:"scaleSlider",Automation:"autoDetectToggle"}[tab];
            await page.waitForFunction(({id,key})=>!!window.app.graph.getNodeById(id)?.resolutionMaster?.controls?.[key],{id:nodeId,key:marker});
            await surface.screenshot({path:"host-artifacts/"+(mode?"vue":"classic")+"-"+tab.toLowerCase()+".png"});
        }
        // Fresh, matched screenshots from the actual ComfyUI page, not the
        // standalone renderer fixture. Both views use identical node state.
        await activate("Resolution");
        await page.waitForFunction(id=>!!window.app.graph.getNodeById(id)?.resolutionMaster?.controls?.baseMPSlider,nodeId);
        const captureState=()=>page.evaluate(id=>{
            const n=window.app.graph.getNodeById(id),c=n.resolutionMaster;
            return {format:c.getFormatState(),latent:c.latentTypeWidget.value,batch:c.batchSizeWidget.value,
                scale:n.properties.rescaleValue,scaleMode:n.properties.rescaleMode,auto:n.properties.autoDetect,
                zoom:window.app.canvas.ds.scale,position:[...n.pos],id:n.id,outputs:n.outputs.map(o=>o.name)};
        },nodeId);
        const prefix="host-artifacts/fresh-"+(mode?"vue":"classic");
        await page.mouse.move(1500,1250);
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        const beforeCapture=await captureState();
        await page.screenshot({path:prefix+"-expand.png",animations:"disabled"});
        await surface.screenshot({path:prefix+"-expand-workspace.png",animations:"disabled"});
        const full=await inspect();
        const clickControl=async key=>{
            const {rect,workspace}=await page.evaluate(({id,key})=>{const c=window.app.graph.getNodeById(id).resolutionMaster;return {rect:c.controls[key],workspace:c.getWorkspaceSize()};},{id:nodeId,key});
            assert.ok(rect,key);const box=await surface.locator("canvas").boundingBox();
            await page.mouse.click(box.x+(rect.x+rect.w/2)*box.width/workspace[0],box.y+(rect.y+rect.h/2)*box.height/workspace[1]);
        };
        await clickControl("compactToggleBtn");
        await page.waitForFunction(({id,height})=>{const c=window.app.graph.getNodeById(id)?.resolutionMaster;return c?.controls?.baseMPSlider&&!c.controls.tab_resolution&&c.getWorkspaceSize()[1]<height*.65;},{id:nodeId,height:full.workspace[1]});
        await page.waitForFunction(({id,height})=>{const n=window.app.graph.getNodeById(id);return n.getBounding()[3]<height;},{id:nodeId,height:full.bounds[3]});
        const compact=await inspect();
        assert.ok(compact.bounds[3]<full.bounds[3],"rendered bounds must shrink");
        assert.ok(compact.workspace[1]<full.workspace[1]*.65);
        assert.ok(compact.size[1]<full.size[1],"native node height must shrink");
        assert.ok(compact.image&&compact.model&&compact.downstream);
        assert.deepEqual(compact.dims,full.dims);
        assert.deepEqual(compact.stableControls,full.stableControls,"Upper workspace controls must not move across views");
        assert.ok(!full.controlKeys.includes("latValueArea")&&!compact.controlKeys.includes("latValueArea")&&!compact.controlKeys.includes("baseMP_20"));
        await page.mouse.move(1500,1250);
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        const afterCapture=await captureState();
        assert.deepEqual(afterCapture,beforeCapture,"Screenshot pair must preserve identical settings and graph position");
        await page.screenshot({path:prefix+"-compact.png",animations:"disabled"});
        await surface.screenshot({path:prefix+"-compact-workspace.png",animations:"disabled"});
        await writeFile(prefix+"-evidence.json",JSON.stringify({
            capturedAt:new Date().toISOString(),url:page.url(),browser:browser.version(),
            commit:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,renderer:mode?"Vue":"Classic",
            viewport:page.viewportSize(),before:beforeCapture,after:afterCapture,
            expandedGeometry:full,compactGeometry:compact
        },null,2));
        console.log("Matched real Playwright screenshots",prefix,JSON.stringify(beforeCapture));
        await surface.screenshot({path:"host-artifacts/"+(mode?"vue":"classic")+"-compact.png"});
        await page.screenshot({path:"host-artifacts/"+(mode?"vue":"classic")+"-compact-graph.png"});
        await clickControl("format_4:3");
        const pointerRatio=await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.getFormatState().ratio,nodeId);
        assert.equal(pointerRatio,4/3);
        await clickControl("swapBtn");
        assert.equal(await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.getFormatState().ratio,nodeId),3/4);
        await clickControl("megapixelLockBtn");
        await clickControl("megapixelLockBtn");
        await surface.getByRole("slider",{name:"Base target megapixels",exact:true}).press("Home");
        const min=await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.getFormatState(),nodeId);
        assert.equal(min.targetMP,.1);
        await surface.getByRole("slider",{name:"Base target megapixels",exact:true}).press("End");
        await activate("Expand workspace");
        await page.waitForFunction(id=>!!window.app.graph.getNodeById(id)?.resolutionMaster?.controls?.tab_automation,nodeId);
        const expanded=await inspect();
        assert.ok(expanded.workspace[1]>compact.workspace[1]);
        assert.ok(expanded.image&&expanded.model&&expanded.downstream);
        assert.equal(await surface.getByRole("tab",{name:"Resolution",exact:true}).getAttribute("aria-selected"),"true");
        await page.evaluate(id=>{
            const c=window.app.graph.getNodeById(id).resolutionMaster;
            c.node.properties.megapixelLock=false;c.setDimensions(1024,768);c.selectWorkspaceTab("resolution");c.requestCanvasUpdate(true);
        },nodeId);
        await surface.screenshot({path:"host-artifacts/"+(mode?"vue":"classic")+"-workspace.png"});
        await page.screenshot({path:"host-artifacts/"+(mode?"vue":"classic")+"-graph.png"});
        console.log("Native host workspace",mode?"Vue":"classic",JSON.stringify(s));
    }
    // Real workflow serialization/configuration, including independent format intent.
    await page.evaluate(id=>{const c=window.app.graph.getNodeById(id).resolutionMaster;c.node.properties.megapixelLock=true;c.setBaseTargetMP(2);c.selectFormatRatio(13/19);c.setFocusMode(true);},nodeId);
    const saved=await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.getFormatState(),nodeId);
    nodeId=await page.evaluate(id=>{
        const app=window.app;
        const json=JSON.parse(JSON.stringify(app.graph.serialize()));
        app.graph.configure(json);
        const node=app.graph.getNodeById(id);
        if(!node?.resolutionMaster?.workspaceSurface)throw new Error("Workspace lost after workflow reload");
        return node.id;
    },nodeId);
    await surface.waitFor({state:"visible",timeout:30000});
    const restored=await inspect();
    assert.ok(restored.image&&restored.model&&restored.downstream);
    assert.deepEqual(restored.dims,[saved.width,saved.height]);
    const intent=await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.getFormatState(),nodeId);
    assert.deepEqual(intent,saved);
    await page.waitForFunction(id=>{const c=window.app.graph.getNodeById(id)?.resolutionMaster;return c?.isCompactWorkspace()&&c.controls.baseMPSlider&&!c.controls.tab_resolution;},nodeId);
    await surface.getByRole("button",{name:"Expand workspace",exact:true}).press("Enter");
    await page.waitForFunction(id=>!!window.app.graph.getNodeById(id)?.resolutionMaster?.controls?.tab_resolution,nodeId);
    assert.equal(restored.customCount,1);
    // Real user history commands. Establish a normal expanded state, toggle
    // using the public action, then use ComfyUI's own keyboard commands.
    await page.evaluate(id=>{const c=window.app.graph.getNodeById(id).resolutionMaster;c.withWorkspaceChange(()=>{c.node.title="Resolution Master — history baseline";});},nodeId);
    await surface.getByRole("button",{name:"Compact workspace",exact:true}).press("Enter");
    await page.waitForFunction(id=>window.app.graph.getNodeById(id)?.resolutionMaster?.isCompactWorkspace(),nodeId);
    await page.evaluate(()=>document.activeElement?.blur());
    await page.keyboard.press("Control+z");
    await page.waitForFunction(id=>{const c=window.app.graph.getNodeById(id)?.resolutionMaster;return c&&!c.isCompactWorkspace();},nodeId,{timeout:15000});
    await page.waitForFunction(id=>!!window.app.graph.getNodeById(id)?.resolutionMaster?.controls?.tab_resolution,nodeId);
    await page.waitForTimeout(300);
    await page.keyboard.press("Control+y");
    await page.waitForFunction(id=>window.app.graph.getNodeById(id)?.resolutionMaster?.isCompactWorkspace(),nodeId,{timeout:15000});
    await surface.getByRole("button",{name:"Expand workspace",exact:true}).press("Enter");
    await page.waitForFunction(id=>!!window.app.graph.getNodeById(id)?.resolutionMaster?.controls?.tab_resolution,nodeId);
    assert.equal(await page.evaluate(id=>window.app.graph.getNodeById(id).title,nodeId),"Resolution Master — history baseline");
    console.log("Compact regression: native undo/redo passed.");
    // Two independent native nodes; a linked widget parameter must expose
    // the native controls without losing the compact preference.
    const secondId=await page.evaluate(id=>{
        const app=window.app,source=app.graph.getNodeById(id),second=window.LiteGraph.createNode("ResolutionMaster");
        second.pos=[1050,550];app.graph.add(second);
        second.resolutionMaster.setFocusMode(true);
        if(second.inputs.findIndex(s=>s.name==="width")<0)second.addInput("width","INT",{widget:{name:"width"}});
        const slot=second.inputs.findIndex(s=>s.name==="width");
        source.connect(0,second,slot);
        return second.id;
    },nodeId);
    await page.waitForFunction(id=>{const c=window.app.graph.getNodeById(id).resolutionMaster;return c.hasLinkedParameter()&&c.workspaceSurface.widget.hidden;},secondId);
    await page.evaluate(id=>{const n=window.app.graph.getNodeById(id);n.disconnectInput(n.inputs.findIndex(s=>s.name==="width"));},secondId);
    await page.waitForFunction(id=>{const c=window.app.graph.getNodeById(id).resolutionMaster;return c.isCompactWorkspace()&&!c.workspaceSurface.widget.hidden;},secondId);
    assert.equal(await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.isCompactWorkspace(),nodeId),false);
    await page.evaluate(id=>window.app.graph.remove(window.app.graph.getNodeById(id)),secondId);
    // Toggle while detection is enabled, without restarting it as a side effect.
    await page.evaluate(id=>{
        const c=window.app.graph.getNodeById(id).resolutionMaster;
        c.handleToggleClick("autoDetectToggle");const timer=c.dimensionCheckInterval;
        if(!timer)throw Error("auto detection did not start");
        c.setFocusMode(true);if(c.dimensionCheckInterval!==timer)throw Error("compact restarted detection");
        c.setFocusMode(false);if(c.dimensionCheckInterval!==timer)throw Error("expand restarted detection");
        c.handleToggleClick("autoDetectToggle");
    },nodeId);
    console.log("Compact regression: native rendered bounds, pointer actions, independent nodes, linked widget fallback and active auto detection passed.");
    // Real subgraph conversion uses the host's own public graph/canvas API.
    // Use a separate unconnected node so the primary regression graph stays intact.
    const nested=await page.evaluate(()=>{
        const app=window.app,graph=app.graph;
        const n=window.LiteGraph.createNode("ResolutionMaster");n.pos=[300,100];graph.add(n);
        n.resolutionMaster.setBaseTargetMP(2);
        n.resolutionMaster.setFocusMode(true);
        const result=graph.convertToSubgraph(new Set([n]));
        const inner=result.subgraph.nodes.find(x=>x.type==="ResolutionMaster");
        if(!inner)throw Error("Resolution Master missing inside subgraph");
        app.canvas.openSubgraph(result.subgraph,result.node);
        return {id:inner.id,hostId:result.node.id};
    });
    await page.waitForFunction(id=>{
        const c=window.app.canvas.graph?.getNodeById(id)?.resolutionMaster;
        return c?.isCompactWorkspace()&&c.controls?.baseMPSlider&&!c.controls.tab_resolution;
    },nested.id);
    assert.equal(await page.evaluate(id=>window.app.canvas.graph.getNodeById(id).resolutionMaster.getFormatState().targetMP,nested.id),2);
    const nestedSurface=page.locator('[data-resolution-master-workspace="true"]').filter({visible:true});
    await nestedSurface.getByRole("button",{name:"Expand workspace",exact:true}).press("Enter");
    await page.waitForFunction(id=>!!window.app.canvas.graph?.getNodeById(id)?.resolutionMaster?.controls?.tab_resolution,nested.id);
    console.log("Compact regression: native subgraph conversion, persistence and expansion passed.");
    await page.evaluate(()=>window.app.canvas.graph.remove(window.app.canvas.graph.nodes.find(x=>x.type==="ResolutionMaster")));
    await nestedSurface.waitFor({state:"hidden",timeout:30000});
    await page.evaluate(id=>{
        const n=window.app.graph.getNodeById(id);
        window.app.graph.remove(n);
    },nodeId);
    await surface.waitFor({state:"hidden",timeout:30000});
    assert.deepEqual(errors.filter(x=>/resolution_master|reference_workspace|reference_accessibility|workspace_widget|Resolution Master/i.test(x)),[]);
    console.log("Native host: classic/Vue, keyboard, connected graph, workflow roundtrip and removal passed.");
} finally {await browser.close();}
