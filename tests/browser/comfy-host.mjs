import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { assertHostRendering } from "./host-rendering.mjs";
import { assertTextRendering } from "./text-rendering.mjs";
import { assertGlyphRendering } from "./glyph-probe.mjs";
import { assertWorkspaceGeometry, assertScalingMethodGeometry } from "./workspace-geometry.mjs";
import { probeNativeFeedback } from "./native-feedback.mjs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

// ComfyUI serves the symlinked extension under this path in the pinned host.
function isOwnedPageError(error){
    return /\/extensions\/ResolutionMaster\//.test(error.stack??"") ||
        /resolution_master|reference_workspace|reference_accessibility|workspace_widget|Resolution Master/i.test(error.message);
}

// A generic TypeError from an owned module must fail even without its name in
// the message. An unrelated host frame is not extension evidence.
const genericMessage="Cannot read properties of null (reading 'focus')";
assert.equal(isOwnedPageError({message:genericMessage,stack:genericMessage+"\n    at http://127.0.0.1:8188/extensions/ResolutionMaster/js/components/searchable_dropdown.js:137:43"}),true);
assert.equal(isOwnedPageError({message:genericMessage,stack:genericMessage+"\n    at http://127.0.0.1:8188/assets/index.js:12:34"}),false);
assert.equal(isOwnedPageError({message:"Resolution Master: example failure"}),true);
assert.equal(isOwnedPageError({message:genericMessage,stack:"at http://127.0.0.1:8188/extensions/ResolutionMaster-other/foo.js:1:1"}),false);

const fontReferences=new Map();
const browser=await chromium.launch({headless:true});
await mkdir("regression-artifacts/host",{recursive:true});
try {
    const dpr=1;
    // Native numeric parsing uses navigator.languages and Intl.NumberFormat.
    // Pin the browser locale via Playwright's supported context option, not a
    // host/parser override. The previous diagnostic failed before widget commit.
    const page=await browser.newPage({viewport:{width:1600,height:1300},deviceScaleFactor:dpr,locale:"en-US"});
    const errors=[];
    page.on("pageerror",error=>errors.push({message:error.message,stack:error.stack}));
    await page.goto("http://127.0.0.1:8188",{waitUntil:"domcontentloaded"});
    await page.waitForFunction(()=>window.app?.graph&&window.LiteGraph?.registered_node_types?.ResolutionMaster,{},{timeout:120000});
    assert.equal(await page.evaluate(()=>devicePixelRatio),dpr);
    const backendCommit=execFileSync("git",["-C","/opt/ComfyUI","rev-parse","HEAD"],{encoding:"utf8"}).trim();
    assert.equal(backendCommit,process.env.COMFYUI_COMMIT,"backend checkout must match the image source pin");
    const frontendDigest=createHash("sha256").update(await readFile("/opt/ci/frontend.zip")).digest("hex");
    assert.equal(frontendDigest,process.env.FRONTEND_SHA256);
    const index=await page.request.get("http://127.0.0.1:8188/");
    assert.ok(index.ok());
    assert.equal(createHash("sha256").update(await index.body()).digest("hex"),
        createHash("sha256").update(await readFile("/opt/ci/frontend/index.html")).digest("hex"),"served frontend must be pinned artifact");
    const system=await page.request.get("http://127.0.0.1:8188/system_stats");
    assert.ok(system.ok());
    const observed=await system.json();
    assert.equal(observed.system.comfyui_version,"0.47.0");
    const numericLocale=await page.evaluate(()=>{
        const languages=[...navigator.languages];
        const formats=languages.map(locale=>{
            try{return {locale,resolved:new Intl.NumberFormat(locale).resolvedOptions().locale};}
            catch(error){return {locale,error:String(error)};}
        });
        return {language:navigator.language,languages,formats};
    });
    console.log("NATIVE_NUMERIC_LOCALE",JSON.stringify(numericLocale));
    await writeFile("regression-artifacts/host/host-environment.json",JSON.stringify({backendCommit,backendVersion:observed.system.comfyui_version,numericLocale,
        frontendRelease:process.env.FRONTEND_VERSION,frontendDigest,browser:browser.version(),dpr,platform:process.platform,
        checkout:execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),prHead:process.env.PR_HEAD_SHA||null,runId:process.env.GITHUB_RUN_ID},null,2));
    assert.equal(numericLocale.language,"en-US","deterministic native numeric input locale");
    assert.ok(numericLocale.languages.length>0&&numericLocale.formats.every(f=>!f.error),"each browser locale must be accepted by native Intl.NumberFormat");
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
    await probeNativeFeedback(page,dpr,dismissTemplates);
    let nodeId=await page.evaluate(()=>{
        const app=window.app,lg=window.LiteGraph;
        app.graph.clear();
        const node=lg.createNode("ResolutionMaster");
        if(!node?.resolutionMaster?.workspaceSurface)throw new Error("Native workspace not registered");
        node.pos=[400,100];app.graph.add(node);
        const c=node.resolutionMaster;
        if(!c.isCompactWorkspace())throw new Error("New nodes must start in Compact mode");
        c.setDimensions(1024,768);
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
        const root=c.workspaceSurface.root,box=root.getBoundingClientRect();const controls=Object.fromEntries([...root.querySelectorAll('[data-control],[data-handle]')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden').map(e=>{const b=e.getBoundingClientRect();return [e.dataset.control||e.dataset.handle,[b.x-box.x,b.y-box.y,b.width,b.height].map(v=>Math.round(v*10)/10)];}));
        return {size:[...node.size],bounds:typeof node.getBounding==="function"?Array.from(node.getBounding()):null,workspace:c.getWorkspaceSize(),outputs:node.outputs.map(s=>s.name),
            image:node.isInputConnected(node.inputs.findIndex(s=>s.name==="input_image")),
            model:node.isInputConnected(node.inputs.findIndex(s=>s.name==="model")),
            downstream:node.isOutputConnected(0),
            controlKeys:Object.keys(controls),stableControls:Object.fromEntries(Object.entries(controls).filter(([key])=>key.startsWith("format_")||key.startsWith("formatHandle")||["formatCustomBtn","swapBtn","megapixelLockBtn","aspectLockBtn","widthLockBtn","heightLockBtn","widthValueArea","heightValueArea","batchSizeValueArea","headerLatValueArea"].includes(key))),dims:[c.widthWidget.value,c.heightWidget.value],
            nativeTitle:node.title,customCount:node.widgets.filter(w=>w.name==="resolution_master_ui").length};
    },nodeId);
    const checkMetricActions=async()=>{
        const swap=surface.getByRole("button",{name:"Swap dimensions",exact:true});
        for(const key of ["widthLockBtn","heightLockBtn","aspectLockBtn","megapixelLockBtn"]){
            const lock=surface.locator(`[data-control="${key}"]`);
            assert.equal(await lock.count(),1);assert.ok(await lock.isVisible());
            assert.ok(["true","false"].includes(await lock.getAttribute("aria-pressed")));
        }
        assert.equal(await swap.count(),1);
        assert.equal(await swap.textContent(),"⇄");
        assert.equal(await swap.locator('[data-rm-glyph="swap"]').getAttribute("aria-hidden"),"true");
        assert.equal(await surface.locator(".rm-format-heading [data-control=swapBtn]").count(),0);
        await assertWorkspaceGeometry(surface);
    };
    for(const mode of [false,true]){
        await page.evaluate(async enabled=>{
            const app=window.app;
            if(app.extensionManager?.setting?.set)await app.extensionManager.setting.set("Comfy.VueNodes.Enabled",enabled);
            else await app.ui.settings.setSettingValue("Comfy.VueNodes.Enabled",enabled);
        },mode);
        await page.waitForFunction(enabled=>Boolean(window.LiteGraph.vueNodesMode)===enabled,mode,{timeout:30000});
        await surface.waitFor({state:"visible",timeout:30000});
        await page.waitForFunction(id=>window.app.graph.getNodeById(id)?.resolutionMaster?.workspaceSurface?.root?.querySelector('[data-control="menuBtn"]')?.getClientRects().length,nodeId,{timeout:30000});
        await dismissTemplates();
        // The real selector, historical default and native node serialization
        // must agree in both host renderers. Restore the original mode before
        // the unchanged layout/automation regression checks.
        assert.equal(await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.latentTypeWidget.value,nodeId),"latent_4x8");
        const chooseLatent=async text=>{
            await surface.getByRole("button",{name:"Select latent format",exact:true}).click();
            await page.locator(".resolution-master-searchable-dropdown-item").filter({hasText:text}).click();
        };
        await chooseLatent("Auto (MODEL at execution)");
        assert.equal(await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.latentTypeWidget.value,nodeId),"latent_auto");
        await page.waitForFunction(id=>window.app.graph.getNodeById(id).resolutionMaster.workspaceSurface.root.querySelector('[data-control="headerLatValueArea"]').textContent.includes("LAT Auto"),nodeId);
        const autoRestored=await page.evaluate(id=>{
            const n=window.app.graph.getNodeById(id);
            const saved=JSON.parse(JSON.stringify(n.serialize()));
            n.configure(saved);
            return {latent:n.resolutionMaster.latentTypeWidget.value,model:n.isInputConnected(n.inputs.findIndex(s=>s.name==="model"))};
        },nodeId);
        assert.deepEqual(autoRestored,{latent:"latent_auto",model:true});
        const autoClone=await page.evaluate(id=>{
            const graph=window.app.graph,original=graph.getNodeById(id),copy=original.clone();
            if(!copy||copy===original)throw Error("Native Auto clone failed");
            graph.add(copy);
            try{
                return {latent:copy.resolutionMaster.latentTypeWidget.value,
                        original:original.resolutionMaster.latentTypeWidget.value};
            }finally{graph.remove(copy);}
        },nodeId);
        assert.deepEqual(autoClone,{latent:"latent_auto",original:"latent_auto"});
        await chooseLatent("128x16 (Flux.2)");
        const legacyRestored=await page.evaluate(id=>{
            const n=window.app.graph.getNodeById(id);
            n.configure(JSON.parse(JSON.stringify(n.serialize())));
            return n.resolutionMaster.latentTypeWidget.value;
        },nodeId);
        assert.equal(legacyRestored,"latent_128x16");
        await chooseLatent("4x8 (Standard SD/SDXL)");
        assert.equal(await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.latentTypeWidget.value,nodeId),"latent_4x8");
        // Use the real host palette setting, not injected extension colors.
        // Sample an empty part of the metric widget; compare with host's actual
        // CSS/LiteGraph widget fill, and require repaint after each switch.
        const paletteSample=()=>page.evaluate(id=>{
            const root=window.app.graph.getNodeById(id).resolutionMaster.workspaceSurface.root;
            const field=root.querySelector(".rm-plot"),style=getComputedStyle(root),lg=window.LiteGraph;
            const css=(...names)=>names.map(n=>style.getPropertyValue(n).trim()).find(Boolean);
            const expected=lg.vueNodesMode?(css("--input","--component-node-widget-background","--comfy-input-bg")||lg.WIDGET_BGCOLOR):lg.WIDGET_BGCOLOR;
            const sample=document.createElement("span");sample.style.backgroundColor=expected;root.append(sample);
            const wanted=getComputedStyle(sample).backgroundColor;sample.remove();
            const actual=getComputedStyle(field).backgroundColor;
            return {actual:[actual],wanted:[wanted],match:actual===wanted};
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
        await checkMetricActions();
        const toggleView=async()=>{
            const expected=await surface.getAttribute("data-compact")==="false";
            await surface.locator('[data-control="compactToggleBtn"]').click();
            // The product measures content after rendering; the host then
            // applies the new DOM-widget bounds. Wait for both, not elapsed time.
            await page.waitForFunction(({id,expected})=>{
                const c=window.app.graph.getNodeById(id)?.resolutionMaster;
                const root=c?.workspaceSurface?.root;
                if(!root?.isConnected||root.dataset.compact!==String(expected))return false;
                const bounds=root.getBoundingClientRect(),size=c.getWorkspaceSize(),zoom=window.app.canvas.ds.scale;
                return c.isCompactWorkspace()===expected&&size[1]===root.querySelector(".rm-content").offsetHeight&&
                    Math.abs(bounds.width-size[0]*zoom)<1.5&&Math.abs(bounds.height-size[1]*zoom)<1.5;
            },{id:nodeId,expected},{timeout:300});
        };
        await toggleView();
        await checkMetricActions();
        await toggleView();
        await setPalette("dark");
        await waitPaint(light.wanted);
        // Individually colored node backgrounds are still owned by the host;
        // the extension must never paint its former outer shell over them.
        const transparent=await surface.evaluate(root=>getComputedStyle(root).backgroundColor);
        assert.equal(transparent,"rgba(0, 0, 0, 0)","host node background must remain visible");
        assert.equal(await surface.locator("canvas").count(),0);
        assert.equal(await surface.locator("div.rm-frame").count(),1);
         assert.equal(await surface.locator(".rm-plot svg:not([data-rm-glyph])").count(),0);
        const s=await inspect();
        assert.deepEqual(s.outputs,["width","height","rescale_factor","batch_size","latent"]);
        assert.ok(s.image&&s.model&&s.downstream,"native graph links must survive renderer changes");
        assert.deepEqual(s.dims,[1024,768]);
        assert.equal(s.customCount,1);
        if(!mode){
            assert.ok(s.controlKeys.includes("baseMPSlider")&&!s.controlKeys.includes("tab_resolution"),"New node must render Compact controls");
            await surface.getByRole("button",{name:"Expand workspace",exact:true}).press("Enter");
            await page.waitForFunction(id=>!!window.app.graph.getNodeById(id)?.resolutionMaster?.workspaceSurface?.root?.querySelector('[data-control="tab_resolution"]')?.getClientRects().length,nodeId);
        }
        await surface.getByRole("tab",{name:"Resolution",exact:true}).focus();
        await surface.getByRole("tab",{name:"Resolution",exact:true}).press("Enter");
        await page.waitForFunction(id=>!!window.app.graph.getNodeById(id)?.resolutionMaster?.workspaceSurface?.root?.querySelector('[data-control="baseMPSlider"]')?.getClientRects().length,nodeId);
        const visible=await inspect();
        assert.ok(["presetDropdown","baseMPSlider","formatHandleX","tab_scaling","tab_automation","menuBtn","widthLockBtn","heightLockBtn","aspectLockBtn"].every(k=>visible.controlKeys.includes(k)));
        const activate=async name=>{const radio=["Factor","Megapixels","Preset"].includes(name);const control=surface.getByRole(radio?"radio":["Resolution","Output Scaling","Automation"].includes(name)?"tab":"button",{name,exact:true});await control.focus();await control.press(radio?"Space":"Enter");};
        await activate("Set base target 20 megapixels");
        await activate("Lock megapixels");
        const waitLock=async(mode,disabled,enabled=[])=>page.waitForFunction(({id,mode,disabled,enabled})=>{
            const c=window.app.graph.getNodeById(id)?.resolutionMaster,root=c?.workspaceSurface?.root;
            return c?.getFormatState().lockMode===mode&&disabled.every(key=>root.querySelector('[data-control="'+key+'"]')?.disabled===true)&&
                enabled.every(key=>root.querySelector('[data-control="'+key+'"]')?.disabled===false);
        },{id:nodeId,mode,disabled,enabled});
        await waitLock("mp",["baseMP_20","baseMPSlider"],["widthValueArea","heightValueArea"]);
        assert.ok(await surface.locator('[data-control="baseMP_20"]').isDisabled(),"MP lock disables pixel-budget editing");
        await activate("Aspect ratio 9:16");
        const portrait=await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.getFormatState(),nodeId);
        assert.equal(portrait.targetMP,20);assert.equal(portrait.ratio,9/16);
        await activate("Swap dimensions");
        const landscape=await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.getFormatState(),nodeId);
        assert.deepEqual([landscape.width,landscape.height],[portrait.height,portrait.width]);
        assert.equal(landscape.targetMP,20);assert.equal(landscape.lockMode,"mp");
        await activate("Unlock megapixels");
        await activate("Lock width");await activate("Lock height");
        await waitLock("all",["widthValueArea","heightValueArea","swapBtn","baseMPSlider"],["batchSizeValueArea","widthLockBtn","heightLockBtn","aspectLockBtn","megapixelLockBtn"]);
        const frozen=await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.getFormatState(),nodeId);
        assert.equal(frozen.lockMode,"all");
        assert.ok(await surface.locator('[data-control="widthValueArea"]').isDisabled());
        assert.ok(await surface.locator('[data-control="heightValueArea"]').isDisabled());
        assert.ok(await surface.locator('[data-control="swapBtn"]').isDisabled());
        assert.ok(await surface.locator('[data-control="baseMPSlider"]').isDisabled());
        assert.ok(!(await surface.locator('[data-control="batchSizeValueArea"]').isDisabled()));
        await activate("Unlock width");
        assert.equal(await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.getFormatState().lockMode,nodeId),"height");
        await activate("Unlock height");
        await waitLock("none",[],["widthValueArea","heightValueArea","baseMPSlider"]);
        for(const tab of ["Resolution","Output Scaling","Automation"]){
            await activate(tab);
            const marker={Resolution:"baseMPSlider","Output Scaling":"upscaleRadio",Automation:"autoDetectToggle"}[tab];
            await page.waitForFunction(({id,key})=>!!window.app.graph.getNodeById(id)?.resolutionMaster?.workspaceSurface?.root?.querySelector('[data-control="'+key+'"]')?.getClientRects().length,{id:nodeId,key:marker});
                if(tab==="Output Scaling"){
                const snapshot=()=>page.evaluate(id=>{
                    const c=window.app.graph.getNodeById(id).resolutionMaster,p=c.node.properties;
                    return {width:c.widthWidget.value,height:c.heightWidget.value,manual:p.upscaleValue,mp:p.targetMegapixels,preset:p.targetResolution,
                        mode:p.rescaleMode,nativeMode:c.rescaleModeWidget.value,factor:c.rescaleValueWidget.value};
                },nodeId);
                const before=await snapshot();
                const settings=s=>[s.width,s.height,s.manual,s.mp,s.preset];
                const panelHeights=[];
                const modeGroup=surface.getByRole("radiogroup",{name:"Scaling method",exact:true});
                assert.equal(await modeGroup.getByRole("radio").count(),3);
                await assertScalingMethodGeometry(modeGroup);
                await activate("Factor");
                await modeGroup.getByRole("radio",{name:"Factor",exact:true}).press("ArrowRight");
                await surface.locator('[data-control="megapixelsSlider"]').waitFor({state:"visible"});
                assert.ok(await modeGroup.getByRole("radio",{name:"Megapixels",exact:true}).isChecked());
                assert.ok(await modeGroup.getByRole("radio",{name:"Megapixels",exact:true}).evaluate(el=>el===el.ownerDocument.activeElement));
                assert.equal((await snapshot()).nativeMode,"megapixels");
                assert.deepEqual(settings(await snapshot()),settings(before));
                const roundEven=v=>Math.floor(v)+(v-Math.floor(v)===.5?Math.floor(v)%2:v-Math.floor(v)>.5?1:0);
                for(const [name,key,internal] of [["Factor","scaleSlider","manual"],["Megapixels","megapixelsSlider","megapixels"],["Preset","resolutionDropdown","resolution"]]){
                    await activate(name);
                    await surface.locator('[data-control="'+key+'"]').waitFor({state:"visible"});
                    assert.ok(await surface.locator('[data-control="'+key+'"]').isVisible());
                    panelHeights.push(await surface.locator('[data-panel="scaling"]').evaluate(el=>el.offsetHeight));
                    assert.equal(await surface.locator("[data-scale-mode]:visible").count(),1);
                    assert.ok(await modeGroup.getByRole("radio",{name,exact:true}).isChecked());
                    assert.equal(await modeGroup.locator('input[type="radio"]:checked').count(),1);
                    const current=await snapshot();
                    assert.deepEqual(settings(current),settings(before),"Mode selection must not resize or overwrite other settings");
                    assert.equal(current.mode,internal);
                    assert.equal(current.nativeMode,internal);
                    const expected=internal==="manual"?current.manual:Math.sqrt((internal==="megapixels"?current.mp*1e6:current.preset*(16/9)*current.preset)/(current.width*current.height));
                    assert.ok(Math.abs(current.factor-expected)<1e-9);
                    const displayed=internal==="manual"&&Number(expected.toFixed(2))!==expected?String(expected):
                        internal!=="manual"&&expected>0&&expected<.1?expected.toPrecision(3):expected.toFixed(2);
                    const viewportScale=(internal==="megapixels"?"MP":name)+" · "+displayed+"×";
                    assert.equal(await surface.locator('[data-value="outputFactor"]').textContent(),displayed+"×");
                    assert.equal(await surface.locator('[data-value="output"]').textContent(),viewportScale);
                    assert.equal(await surface.locator('[data-value="outputFactor"]').getAttribute("title"),"Editor factor: "+String(current.factor));
                    assert.equal(await surface.locator('[data-value="outputResolution"]').textContent(),roundEven(current.width*expected)+" × "+roundEven(current.height*expected));
                    // Compact is only a view change; it must retain mode, target settings and factor.
                    await activate("Compact workspace");
                    await surface.getByRole("button",{name:"Expand workspace",exact:true}).waitFor({state:"visible"});
                    assert.equal(await surface.locator('[data-value="output"]').textContent(),viewportScale);
                    assert.equal(await surface.locator('[data-control="tab_scaling"]').isVisible(),false);
                    assert.deepEqual(await snapshot(),current);
                    await activate("Expand workspace");
                    await surface.getByRole("tab",{name:"Output Scaling",exact:true}).waitFor({state:"visible"});
                    await activate("Output Scaling");
                    await surface.locator('[data-control="'+key+'"]').waitFor({state:"visible"});
                    assert.equal(await surface.locator('[data-value="output"]').textContent(),viewportScale);
                    assert.equal(await surface.locator('[data-value="outputFactor"]').textContent(),displayed+"×");
                    assert.equal(await modeGroup.locator('input[type="radio"]:checked').count(),1);
                    assert.ok(await modeGroup.getByRole("radio",{name,exact:true}).isChecked());
                    assert.deepEqual(await snapshot(),current);
                }
                assert.ok(Math.max(...panelHeights)-Math.min(...panelHeights)<=1,"Scaling mode changes must preserve panel height");
                await activate({manual:"Factor",megapixels:"Megapixels",resolution:"Preset"}[before.mode]||"Preset");
            }else{
            }
        }
        // Representative matched screenshots from the actual ComfyUI page, not the
        // standalone renderer fixture. Both views use identical node state.
        await activate("Resolution");
        await page.waitForFunction(id=>!!window.app.graph.getNodeById(id)?.resolutionMaster?.workspaceSurface?.root?.querySelector('[data-control="baseMPSlider"]')?.getClientRects().length,nodeId);
        const captureState=()=>page.evaluate(id=>{
            const n=window.app.graph.getNodeById(id),c=n.resolutionMaster;
            return {format:c.getFormatState(),latent:c.latentTypeWidget.value,batch:c.batchSizeWidget.value,
                scale:n.properties.rescaleValue,scaleMode:n.properties.rescaleMode,auto:n.properties.autoDetect,
                zoom:window.app.canvas.ds.scale,position:[...n.pos],id:n.id,outputs:n.outputs.map(o=>o.name)};
        },nodeId);
        const prefix="regression-artifacts/host/fresh-"+(mode?"vue":"classic");
        await page.mouse.move(1500,1250);
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        const beforeCapture=await captureState();
        await page.screenshot({path:prefix+"-expand.png",animations:"disabled"});
        await checkMetricActions();
        const full=await inspect();
        const clickControl=async key=>surface.locator('[data-control="'+key+'"]').click();
        await clickControl("compactToggleBtn");
        await page.waitForFunction(({id,height})=>{const c=window.app.graph.getNodeById(id)?.resolutionMaster;return c?.isCompactWorkspace()&&c.getWorkspaceSize()[1]<height;},{id:nodeId,height:full.workspace[1]});
        await page.waitForFunction(({id,height})=>{const n=window.app.graph.getNodeById(id);return n.getBounding()[3]<height;},{id:nodeId,height:full.bounds[3]});
        const compact=await inspect();
        assert.ok(compact.bounds[3]<full.bounds[3],"rendered bounds must shrink");
        assert.ok(compact.workspace[1]<full.workspace[1]);
        assert.ok(compact.size[1]<full.size[1],"native node height must shrink");
        assert.ok(compact.image&&compact.model&&compact.downstream);
        assert.deepEqual(compact.dims,full.dims);
        assert.deepEqual(compact.stableControls,full.stableControls,"Upper workspace controls must not move across views");
        assert.ok(!full.controlKeys.includes("latValueArea")&&!compact.controlKeys.includes("latValueArea")&&!compact.controlKeys.includes("baseMP_20"));
        await page.mouse.move(1500,1250);
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        const afterCapture=await captureState();
        assert.deepEqual(afterCapture,beforeCapture,"Changing workspace view must preserve identical settings and graph position");
        await page.screenshot({path:prefix+"-compact.png",animations:"disabled"});
        await checkMetricActions();
        await writeFile(prefix+"-evidence.json",JSON.stringify({
            capturedAt:new Date().toISOString(),url:page.url(),browser:browser.version(),
            commit:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,renderer:mode?"Vue":"Classic",
            viewport:page.viewportSize(),devicePixelRatio:dpr,before:beforeCapture,after:afterCapture,
            expandedGeometry:full,compactGeometry:compact
        },null,2));
        console.log("Matched real Playwright screenshots",prefix,JSON.stringify(beforeCapture));
        await clickControl("format_4:3");
        const pointerRatio=await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.getFormatState().ratio,nodeId);
        assert.equal(pointerRatio,4/3);
        await clickControl("swapBtn");
        assert.ok(Math.abs(await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.getFormatState().actualRatio,nodeId)/(3/4)-1)<.05);
        // A stateful decorative glyph must never replace its owning button.
        const lock=surface.locator('[data-control="megapixelLockBtn"]');
        const lockElement=await lock.elementHandle();
        const initialPressed=await lock.getAttribute("aria-pressed");
        assert.ok(["true","false"].includes(initialPressed));
        await lock.focus();await lock.press("Space");
        const changed=initialPressed==="true"?"false":"true";
        // The controller changes synchronously, but workspace rendering is scheduled.
        // Verify both the actual model and its eventual DOM representation.
        assert.equal(await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.getFormatState().locked,nodeId),changed==="true","Space must toggle the real MP lock");
        await page.waitForFunction(({id,pressed})=>{
            const button=window.app.graph.getNodeById(id)?.resolutionMaster?.workspaceSurface?.root?.querySelector('[data-control="megapixelLockBtn"]');
            return button?.getAttribute("aria-pressed")===pressed && !!button.querySelector('[data-rm-glyph="'+(pressed==="true"?"lock":"unlock")+'"]');
        },{id:nodeId,pressed:changed});
        assert.equal(await lock.getAttribute("aria-pressed"),changed);
        assert.equal(await lock.locator('[data-rm-glyph="'+(changed==="true"?"lock":"unlock")+'"]').count(),1);
        assert.ok(await lockElement.evaluate(el=>el.isConnected&&el===el.ownerDocument.activeElement));
        await lock.press("Enter");
        assert.equal(await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.getFormatState().locked,nodeId),initialPressed==="true","Enter must restore the real MP lock");
        await page.waitForFunction(({id,pressed})=>{
            const button=window.app.graph.getNodeById(id)?.resolutionMaster?.workspaceSurface?.root?.querySelector('[data-control="megapixelLockBtn"]');
            return button?.getAttribute("aria-pressed")===pressed && !!button.querySelector('[data-rm-glyph="'+(pressed==="true"?"lock":"unlock")+'"]');
        },{id:nodeId,pressed:initialPressed});
        assert.equal(await lock.getAttribute("aria-pressed"),initialPressed);
        assert.equal(await lock.locator('[data-rm-glyph="'+(initialPressed==="true"?"lock":"unlock")+'"]').count(),1);
        assert.ok(await lockElement.evaluate(el=>el.isConnected&&el===el.ownerDocument.activeElement));
        await lockElement.dispose();
        await clickControl("megapixelLockBtn");
        await waitLock("mp",["baseMPSlider"]);
        await clickControl("megapixelLockBtn");
        await waitLock("none",[],["baseMPSlider"]);
        await surface.getByRole("slider",{name:"Base target megapixels",exact:true}).press("Home");
        const min=await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.getFormatState(),nodeId);
        assert.equal(min.targetMP,.1);
        await surface.getByRole("slider",{name:"Base target megapixels",exact:true}).press("End");
        await activate("Expand workspace");
        await page.waitForFunction(id=>!!window.app.graph.getNodeById(id)?.resolutionMaster?.workspaceSurface?.root?.querySelector('[data-control="tab_automation"]')?.getClientRects().length,nodeId);
        const expanded=await inspect();
        assert.ok(expanded.workspace[1]>compact.workspace[1]);
        assert.ok(expanded.image&&expanded.model&&expanded.downstream);
        assert.equal(await surface.getByRole("tab",{name:"Resolution",exact:true}).getAttribute("aria-selected"),"true");
        await page.evaluate(id=>{
            const c=window.app.graph.getNodeById(id).resolutionMaster;
            if(c.getFormatState().locked)c.toggleMegapixelLock();c.setDimensions(1024,768);c.selectWorkspaceTab("resolution");c.requestCanvasUpdate(true);
        },nodeId);
        for(const zoom of [.5,1,2,4]){
            await page.evaluate(({id,zoom})=>{const app=window.app,n=app.graph.getNodeById(id);app.canvas.ds.scale=zoom;app.canvas.ds.offset=[-n.pos[0]+50/zoom,-n.pos[1]+80/zoom];app.graph.setDirtyCanvas(true,true);},{id:nodeId,zoom});
            await page.waitForFunction(({id,zoom})=>{
                const root=window.app.graph.getNodeById(id)?.resolutionMaster?.workspaceSurface?.root;
                return root?.isConnected&&root.offsetWidth>0&&Math.abs(root.getBoundingClientRect().width/root.offsetWidth-zoom)<.06;
            },{id:nodeId,zoom},{timeout:400});
            await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
            const actual=await surface.evaluate(el=>el.getBoundingClientRect().width/el.offsetWidth);
            assert.ok(Math.abs(actual-zoom)<.06,"Graph zoom must actually transform the DOM: "+actual+" vs "+zoom);
            await assertWorkspaceGeometry(surface);
            const glyphs=await surface.evaluate(root=>[...root.querySelectorAll(".rm-icon[data-rm-glyph]")].filter(el=>el.getClientRects().length).map(el=>{
                const rect=el.getBoundingClientRect(),style=getComputedStyle(el);
                return {role:el.dataset.rmGlyph,w:rect.width,h:rect.height,color:style.color,parentColor:getComputedStyle(el.parentElement).color,mask:style.maskImage};
            }));
            assert.ok(glyphs.length>=8,"Visible workspace glyphs must be measured");
            for(const glyph of glyphs){
                assert.ok(Math.abs(glyph.w-15*actual)<1&&Math.abs(glyph.h-15*actual)<1,"Glyph slot must scale with the real host: "+JSON.stringify(glyph));
                assert.equal(glyph.mask,"none");
                assert.equal(glyph.color,glyph.parentColor,"Glyph must inherit its owning foreground");
            }
            // Actual host reference under the same graph zoom, not a synthetic
            // render or a pixel-equality assertion across different font sizes.
            const label=surface.locator(".rm-metric-label").first();
            const labelBounds=()=>label.evaluate(el=>{
                const range=document.createRange();range.selectNodeContents(el);
                const r=range.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};
            });
            const originalLabel=await labelBounds();
            // Pan instead of clipping the actual text at 400% graph zoom.
            await page.evaluate(({x,y,zoom})=>{
                const app=window.app,offset=app.canvas.ds.offset;
                app.canvas.ds.offset=[offset[0]+(200-x)/zoom,offset[1]+(250-y)/zoom];
                app.graph.setDirtyCanvas(true,true);
            },{x:originalLabel.x,y:originalLabel.y,zoom});
            await page.waitForFunction(id=>{
                const root=window.app.graph.getNodeById(id)?.resolutionMaster?.workspaceSurface?.root;
                const el=root?.querySelector(".rm-metric-label");if(!el)return false;
                const r=document.createRange();r.selectNodeContents(el);const b=r.getBoundingClientRect();
                return Math.abs(b.x-200)<3&&Math.abs(b.y-250)<3;
            },nodeId);
            const viewport=page.viewportSize(),b=await labelBounds();
            const clipped={x:Math.floor(b.x)-2,y:Math.floor(b.y)-2,width:Math.ceil(b.width)+5,height:Math.ceil(b.height)+5};
            assert.ok(clipped.x>=0&&clipped.y>=0&&clipped.x+clipped.width<=viewport.width&&clipped.y+clipped.height<=viewport.height,"full label must be visible at zoom "+zoom);
            assert.ok(Math.abs(await surface.evaluate(el=>el.getBoundingClientRect().width/el.offsetWidth)-zoom)<.06);
            await assertTextRendering({page,label,clip:clipped});
            const cropText=async loc=>{
                const b=await loc.evaluate(el=>{const r=document.createRange();r.selectNodeContents(el);const b=r.getBoundingClientRect();return {x:b.x,y:b.y,width:b.width,height:b.height};});
                const crop={x:Math.floor(b.x)-2,y:Math.floor(b.y)-2,width:Math.ceil(b.width)+5,height:Math.ceil(b.height)+5};
                assert.ok(crop.x>=0&&crop.y>=0&&crop.x+crop.width<=viewport.width&&crop.y+crop.height<=viewport.height,"full reference label crop must fit viewport");
                return crop;
            };
            if(mode&&zoom===4){
                const heightLabel=surface.locator(".rm-metric-label").filter({hasText:/^Height$/}).first();
                // The two labels are now separated by the actual format frame.
                // Pan the height text independently; do not clip it at 400%.
                const h=await heightLabel.evaluate(el=>{
                    const range=document.createRange();range.selectNodeContents(el);
                    const b=range.getBoundingClientRect();return {x:b.x,y:b.y};
                });
                await page.evaluate(({x,y,zoom})=>{
                    const app=window.app,offset=app.canvas.ds.offset;
                    app.canvas.ds.offset=[offset[0]+(200-x)/zoom,offset[1]+(250-y)/zoom];
                    app.graph.setDirtyCanvas(true,true);
                },{...h,zoom});
                await page.waitForFunction(id=>{
                    const root=window.app.graph.getNodeById(id)?.resolutionMaster?.workspaceSurface?.root;
                    const el=[...(root?.querySelectorAll(".rm-metric-label")??[])].find(el=>el.textContent==="Height");
                    if(!el)return false;
                    const range=document.createRange();range.selectNodeContents(el);const b=range.getBoundingClientRect();
                    return Math.abs(b.x-200)<3&&Math.abs(b.y-250)<3;
                },nodeId);
                await assertTextRendering({page,label:heightLabel,clip:await cropText(heightLabel)});
            }
        }
        await page.evaluate(()=>{window.app.canvas.ds.scale=.85;window.app.canvas.ds.offset=[0,0];window.app.graph.setDirtyCanvas(true,true);});
        // Stylesheet readiness is document-scoped. Exercise a cold failure once
        // before NMR opens the editor; both renderer baselines then use the
        // successfully loaded vendor CSS.
        if(!mode){
            // ComfyUI mounts WEB_DIRECTORY ("./js") at the extension root.
            const vendorCss=new URL("/extensions/ResolutionMaster/lib/jsoneditor.min.css",page.url()).href;
            const vendorLinks=()=>page.evaluate(()=>[...document.head.querySelectorAll('link[rel="stylesheet"]')]
                .filter(l=>/jsoneditor\.(min|theme_native)\.css$/.test(l.href))
                .map(l=>({file:l.href.split("/").at(-1),loaded:!!l.sheet})));
            assert.deepEqual(await vendorLinks(),[],"CSS fault test must start cold");
            await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog.show(),nodeId);
            const parent=page.locator(".resolution-master-preset-manager-dialog");
            const editor=page.locator(".resolution-master-json-editor-dialog");
            const intercepted=[];
            const intercept=route=>{
                const request=route.request();
                const action=intercepted.length===0?"abort":"continue";
                const evidence={url:request.url(),resourceType:request.resourceType(),action};
                intercepted.push(evidence);
                console.log("M08 CSS interception",JSON.stringify(evidence));
                return action==="abort"?route.abort():route.continue();
            };
            await page.route(vendorCss,intercept);
            try {
                const [failedRequest]=await Promise.all([
                    page.waitForEvent("requestfailed",{predicate:request=>request.url()===vendorCss}),
                    page.waitForEvent("dialog").then(async dialog=>{
                        const message=dialog.message();await dialog.accept();
                        assert.match(message,/Could not open JSON editor/);
                    }),
                    parent.locator("#edit-json-btn").click()
                ]);
                assert.deepEqual(intercepted,[{url:vendorCss,resourceType:"stylesheet",action:"abort"}]);
                assert.ok(failedRequest.failure()?.errorText,"aborted stylesheet must fail in the browser");
                await editor.waitFor({state:"hidden"});
                assert.deepEqual(await vendorLinks(),[{file:"jsoneditor.theme_native.css",loaded:true}]);
                await parent.locator("#edit-json-btn").click();
                await page.waitForFunction(id=>!!window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog.jsonEditor.editor,nodeId);
                assert.deepEqual(intercepted,[
                    {url:vendorCss,resourceType:"stylesheet",action:"abort"},
                    {url:vendorCss,resourceType:"stylesheet",action:"continue"}
                ]);
                const loaded=await vendorLinks();
                assert.deepEqual(loaded,[{file:"jsoneditor.min.css",loaded:true},{file:"jsoneditor.theme_native.css",loaded:true}]);
                await editor.locator("#json-editor-cancel-btn").click();
                await parent.locator("#edit-json-btn").click();
                await page.waitForFunction(id=>!!window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog.jsonEditor.editor,nodeId);
                assert.equal(intercepted.length,2,"successful readiness must be reused");
                assert.deepEqual(await vendorLinks(),loaded);
                await writeFile("regression-artifacts/host/editor-css-retry.json",JSON.stringify({dpr,renderer:"classic",scope:"one cold document; subsequent classic and Vue NMR baselines reuse CSS",requests:intercepted.length,intercepted,failedRequest:{url:failedRequest.url(),errorText:failedRequest.failure().errorText},loaded,failedThenReopened:true},null,2));
            } finally {
                await page.unroute(vendorCss,intercept);
                await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog.hide(),nodeId);
            }
        }
        const reference=await assertHostRendering({page,nodeId,surface,renderer:mode?"vue":"classic",setPalette,waitPaint});
        assert.ok(reference?.font,"Native renderer font reference is required");
        const previous=fontReferences.get(reference.font)??[];
        fontReferences.set(reference.font,[...new Set([...previous,...reference.loadedFaces])]);
        console.log("Native host workspace",mode?"Vue":"classic",JSON.stringify(s));
        // Exercise the actual DOM and native graph callbacks in both renderers.
        // Mark only the test-owned clone root to distinguish it from the original.
        const originalState=await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.getFormatState(),nodeId);
        const clone=await page.evaluateHandle(id=>{
            const app=window.app,original=app.graph.getNodeById(id),copy=original.clone();
            if(!copy||copy===original)throw Error("Native Resolution Master clone failed");
            copy.pos=[1800,100];app.graph.add(copy);
            const c=copy.resolutionMaster;
            if(!c||c===original.resolutionMaster)throw Error("Clone must own its controller");
            c.workspaceSurface.root.dataset.rcrLifecycleClone="true";
            c.setWorkspaceMode("Manual");c.setFocusMode(true);
            if(copy.properties.autoDetect)c.handleToggleClick("autoDetectToggle");
            app.canvas.ds.scale=.85;app.canvas.ds.offset=[-copy.pos[0]+100,0];
            app.graph.setDirtyCanvas(true,true);
            return copy;
        },nodeId);
        const cloneRoot=page.locator('[data-rcr-lifecycle-clone="true"]');
        const cloneHandle=cloneRoot.locator('[data-handle="formatHandleX"]');
        const waitVisible=async()=>{
            await cloneRoot.waitFor({state:"visible",timeout:30000});
            await cloneHandle.waitFor({state:"visible",timeout:30000});
            assert.equal(await cloneRoot.count(),1);
            assert.equal(await clone.evaluate(n=>n.widgets.filter(w=>w.name==="resolution_master_ui").length),1);
        };
        let held=false;
        const beginPointer=async()=>{
            const el=await cloneHandle.elementHandle();
            assert.ok(el);
            await el.evaluate(node=>node.addEventListener("pointerdown",e=>{
                node.dataset.rcrPointerId=String(e.pointerId);
            },{once:true,capture:true}));
            const b=await el.boundingBox();
            assert.ok(b&&b.width>0&&b.height>0);
            await page.mouse.move(b.x+b.width/2,b.y+b.height/2);
            await page.mouse.down();held=true;
            await page.mouse.move(b.x+b.width/2+12,b.y+b.height/2,{steps:2});
            assert.ok(await clone.evaluate(n=>Boolean(n.resolutionMaster.formatDrag)));
            assert.equal(await el.evaluate(node=>node.hasPointerCapture(Number(node.dataset.rcrPointerId))),true);
            return {el,x:b.x+b.width/2,y:b.y+b.height/2};
        };
        const releaseInterrupted=async({el,x,y})=>{
            assert.equal(await clone.evaluate(n=>Boolean(n.resolutionMaster.formatDrag)),false);
            assert.equal(await el.evaluate(node=>node.hasPointerCapture(Number(node.dataset.rcrPointerId))),false);
            const before=await clone.evaluate(n=>n.resolutionMaster.getFormatState());
            await page.mouse.move(x+35,y,{steps:2});await page.mouse.up();held=false;
            assert.deepEqual(await clone.evaluate(n=>n.resolutionMaster.getFormatState()),before);
            await el.dispose();
        };
        try{
            await waitVisible();
            const saved=await clone.evaluate(n=>JSON.parse(JSON.stringify(n.serialize())));
            const savedState=await clone.evaluate(n=>n.resolutionMaster.getFormatState());
            let gesture=await beginPointer();
            await clone.evaluate(n=>n.resolutionMaster.handleToggleClick("autoDetectToggle"));
            assert.ok(await clone.evaluate(n=>n.resolutionMaster.dimensionCheckInterval!=null));
            await clone.evaluate((n,data)=>n.configure(data),saved);
            await releaseInterrupted(gesture);
            assert.deepEqual(await clone.evaluate(n=>n.resolutionMaster.getFormatState()),savedState);
            assert.equal(await clone.evaluate(n=>!n.properties.autoDetect&&n.resolutionMaster.dimensionCheckInterval==null),true);
            await waitVisible();

            // Native property assignment is performed before the notification.
            gesture=await beginPointer();
            await clone.evaluate(n=>{n.properties.mode="Manual Sliders";n.onPropertyChanged("mode");});
            await releaseInterrupted(gesture);
            await clone.evaluate(n=>n.resolutionMaster.setWorkspaceMode("Manual"));
            await waitVisible();

            // A linked width must expose native controls and release capture.
            gesture=await beginPointer();
            await clone.evaluate((n,id)=>{
                const source=window.app.graph.getNodeById(id);
                if(n.inputs.findIndex(s=>s.name==="width")<0)n.addInput("width","INT",{widget:{name:"width"}});
                source.connect(0,n,n.inputs.findIndex(s=>s.name==="width"));
            },nodeId);
            await releaseInterrupted(gesture);
            assert.equal(await clone.evaluate(n=>n.resolutionMaster.hasLinkedParameter()&&n.resolutionMaster.workspaceSurface.widget.hidden),true);
            await clone.evaluate(n=>n.disconnectInput(n.inputs.findIndex(s=>s.name==="width")));
            await waitVisible();

            gesture=await beginPointer();
            await clone.evaluate(n=>window.app.graph.remove(n));
            await releaseInterrupted(gesture);
            await cloneRoot.waitFor({state:"hidden",timeout:30000});
            assert.equal(await clone.evaluate(n=>{
                const c=n.resolutionMaster;
                return c._disposed&&c.dimensionCheckInterval==null&&c._canvasUpdateFrame==null;
            }),true);
            await clone.evaluate(n=>{window.app.graph.add(n);window.app.graph.setDirtyCanvas(true,true);});
            await waitVisible();
            assert.equal(await clone.evaluate(n=>!n.resolutionMaster._disposed),true);
            // Real post-readd pointer gesture must actually change dimensions/intent.
            const before=await clone.evaluate(n=>n.resolutionMaster.getFormatState().ratio);
            gesture=await beginPointer();
            await page.mouse.move(gesture.x+35,gesture.y,{steps:3});await page.mouse.up();held=false;
            assert.equal(await gesture.el.evaluate(node=>node.hasPointerCapture(Number(node.dataset.rcrPointerId))),false);
            await gesture.el.dispose();
            assert.equal(await clone.evaluate(n=>Boolean(n.resolutionMaster.formatDrag)),false);
            assert.notEqual(await clone.evaluate(n=>n.resolutionMaster.getFormatState().ratio),before);
            assert.deepEqual(await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.getFormatState(),nodeId),originalState);
            await writeFile("regression-artifacts/host/lifecycle-"+(mode?"vue":"classic")+".json",JSON.stringify({
                dpr,renderer:mode?"Vue":"Classic",cloneVisible:true,configure:true,nativeMode:true,linkedFallback:true,
                removal:true,readdedVisible:true,pointerCapture:true,originalIsolated:true
            },null,2));
        }finally{
            if(held)await page.mouse.up();
            await clone.evaluate(n=>{
                const app=window.app;
                if(n.graph===app.graph)app.graph.remove(n);
                app.canvas.ds.scale=.85;app.canvas.ds.offset=[0,0];app.graph.setDirtyCanvas(true,true);
            });
            await clone.dispose();
            await cloneRoot.waitFor({state:"hidden",timeout:30000});
        }
        // A genuine committed automatic source survives native same-value and
        // canceled edits, but a changed native dimension ends its provenance.
        // A non-dimension link exposes the existing native fallback.
        {
            const nativeCommitProbe=await page.evaluateHandle(id=>{
                const app=window.app,n=window.LiteGraph.createNode("ResolutionMaster"),image=window.LiteGraph.createNode("EmptyImage");
                n.pos=[1800,100];image.pos=[1300,100];app.graph.add(image);app.graph.add(n);
                const c=n.resolutionMaster;
                if(c.node.properties.autoDetect)c.handleToggleClick("autoDetectToggle");
                for(const name of ["width","height"]){
                    const w=image.widgets.find(w=>w.name===name);w.value=128;w.callback?.(128);
                }
                if(!c.changeLatentFormat("latent_auto"))throw Error("Native commit probe Auto selection failed");
                c.handleRadioClick("upscaleRadio");
                c.setBackendFallbackWidgetValue("autoResizeOnChange",true);
                if(!c.commitScalingSetting("upscaleValue",.5))throw Error("Native commit probe scale failed");
                image.connect(0,n,n.inputs.findIndex(s=>s.name==="input_image"));
                c.handleToggleClick("autoDetectToggle");
                if(n.inputs.findIndex(s=>s.name==="batch_size")<0)n.addInput("batch_size","INT",{widget:{name:"batch_size"}});
                const source=app.graph.getNodeById(id);
                const output=source.outputs.findIndex(s=>s.name==="batch_size");
                if(output<0)throw Error("Missing native batch output");
                const events=[];
                const widget=c.widthWidget,callback=widget.callback,hook=n.onWidgetChanged;
                widget.callback=function(...args){
                    events.push({kind:"callback",value:args[0]});
                    return callback?.apply(this,args);
                };
                n.onWidgetChanged=function(name,...args){
                    if(name==="width")events.push({kind:"onWidgetChanged",value:args[0],previous:args[1]});
                    return hook?.call(this,name,...args);
                };
                app.canvas.ds.scale=.85;app.canvas.ds.offset=[-n.pos[0]+100,0];
                app.graph.setDirtyCanvas(true,true);
                return {n,image,source,output,events,callback,hook,widget};
            },nodeId);
            const probeId=await nativeCommitProbe.evaluate(p=>p.n.id);
            const observations={dpr,renderer:mode?"Vue":"Classic",scope:"native numeric widget commit with non-dimension link",nodeId:probeId,cases:[]};
            const save=()=>writeFile("regression-artifacts/host/native-numeric-commit-"+(mode?"vue":"classic")+".json",JSON.stringify(observations,null,2));
            const settle=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
            const read=()=>nativeCommitProbe.evaluate(p=>({width:p.widget.value,events:[...p.events],
                origin:p.n.resolutionMaster.autoDetectSourceWidget.value,
                raw:[p.n.resolutionMaster.autoDetectWidthWidget.value,p.n.resolutionMaster.autoDetectHeightWidget.value]}));
            const commit=async(text,cancel=false)=>{
                await nativeCommitProbe.evaluate(p=>{p.events.length=0;});
                if(mode){
                    const input=page.locator('[data-node-id="'+probeId+'"]').getByRole("spinbutton",{name:/^width$/i}).filter({visible:true});
                    await input.waitFor({state:"visible",timeout:30000});
                    assert.equal(await input.count(),1,"exactly one native width control");
                    await input.fill(text);
                    assert.equal(await input.inputValue(),text,"native numeric draft entered");
                    await input.press(cancel?"Escape":"Enter");
                    if(!cancel)await input.press("Tab");
                }else{
                    await page.waitForFunction(id=>{
                        const n=window.app.graph.getNodeById(id),w=n?.resolutionMaster?.widthWidget;
                        if(!w||!Number.isFinite(w.last_y))return false;
                        const x=n.pos[0]+(w.width||n.size[0])/2,y=n.pos[1]+w.last_y+(w.computedHeight||window.LiteGraph.NODE_WIDGET_HEIGHT)/2;
                        return n.getWidgetOnPos(x,y)===w;
                    },probeId,{timeout:30000});
                    const point=await nativeCommitProbe.evaluate(p=>{
                        const canvas=window.app.canvas,n=p.n,w=p.widget;
                        const [x,y]=canvas.convertOffsetToCanvas([n.pos[0]+(w.width||n.size[0])/2,n.pos[1]+w.last_y+(w.computedHeight||window.LiteGraph.NODE_WIDGET_HEIGHT)/2]);
                        const box=canvas.canvas.getBoundingClientRect();
                        return {x:x+box.left,y:y+box.top};
                    });
                    await page.mouse.click(point.x,point.y);
                    const dialog=page.locator(".graphdialog").filter({has:page.locator("input.value"),visible:true});
                    const input=dialog.locator("input.value");
                    await input.waitFor({state:"visible",timeout:30000});
                    assert.equal(await input.count(),1,"exactly one native number prompt");
                    assert.equal(Number(await input.inputValue()),(await read()).width,"prompt must belong to native width");
                    await input.fill(text);
                    assert.equal(await input.inputValue(),text,"native numeric draft entered");
                    // Pinned LGraphCanvas.prompt has a separate native OK click
                    // handler. The prior keyboard route left the prompt open.
                    if(cancel){
                        // Native prompt's Escape handler closes without parsing
                        // or committing the draft (LGraphCanvas.prompt).
                        // The fixed bottom-right outside point is obscured by
                        // the host's canvas toolbar.
                        await input.focus();
                        assert.equal(await input.evaluate(el=>document.activeElement===el),true);
                        await input.press("Escape");
                    }else{
                        await dialog.getByRole("button",{name:"OK",exact:true}).click();
                    }
                    await input.waitFor({state:"hidden",timeout:30000});
                }
                await settle();
                return read();
            };
            try{
                await page.waitForFunction(id=>{
                    const c=window.app.graph.getNodeById(id)?.resolutionMaster;
                    return c?.autoDetectSourceWidget.value==="frontend-automated"&&c.widthWidget.value===64&&c.heightWidget.value===64;
                },probeId,{timeout:30000});
                await nativeCommitProbe.evaluate(p=>p.source.connect(p.output,p.n,p.n.inputs.findIndex(s=>s.name==="batch_size")));
                await page.waitForFunction(id=>{
                    const c=window.app.graph.getNodeById(id)?.resolutionMaster;
                    return c?.hasLinkedParameter()&&c.workspaceSurface.widget.hidden&&!c.widthWidget.hidden&&c.widthWidget.value===64;
                },probeId,{timeout:30000});
                observations.initial=await read();
                const same=await commit("64.0");
                observations.cases.push({name:"same numeric commit",...same});await save();
                assert.equal(same.width,64);
                assert.equal(same.origin,"frontend-automated");
                assert.deepEqual(same.events,[]);
                assert.deepEqual(same.raw,[128,128]);
                const canceled=await commit("192",true);
                observations.cases.push({name:"canceled edit",...canceled});await save();
                assert.equal(canceled.width,64);
                assert.equal(canceled.origin,"frontend-automated");
                assert.deepEqual(canceled.events,[]);
                const changed=await commit("128");
                observations.cases.push({name:"changed numeric commit",...changed});await save();
                assert.equal(changed.width,128,"positive control must reach native widget");
                assert.ok(changed.events.length>0,"positive control must observe a native notification");
                assert.equal(changed.origin,"frontend");
                assert.deepEqual(changed.raw,[128,128]);
                console.log("NATIVE_NUMERIC_COMMIT_PASS",JSON.stringify(observations));
                // Exercise actual native arrows and typed edits after changing
                // the selected latent through the existing native callback.
                const increment=async()=>{
                    await nativeCommitProbe.evaluate(p=>{p.events.length=0;});
                    if(mode){
                        const input=page.locator('[data-node-id="'+probeId+'"]').getByRole("spinbutton",{name:/^width$/i}).filter({visible:true});
                        await input.waitFor({state:"visible"});
                        await input.press("ArrowUp");await input.press("Tab");
                    }else{
                        const point=await nativeCommitProbe.evaluate(p=>{
                            const canvas=window.app.canvas,n=p.n,w=p.widget;
                            const [x,y]=canvas.convertOffsetToCanvas([n.pos[0]+(w.width||n.size[0])-20,n.pos[1]+w.last_y+(w.computedHeight||window.LiteGraph.NODE_WIDGET_HEIGHT)/2]);
                            const box=canvas.canvas.getBoundingClientRect();
                            return {x:x+box.left,y:y+box.top};
                        });
                        await page.mouse.click(point.x,point.y);
                    }
                    await settle();return read();
                };
                const nativeGrid=async latent=>{
                    const step=await nativeCommitProbe.evaluate((p,latent)=>{
                        const c=p.n.resolutionMaster,w=c.latentTypeWidget;
                        w.value=latent;w.callback?.(latent);
                        return c.widthWidget.options.step2;
                    },latent);
                    await settle();
                    return step;
                };
                observations.gridCases=[];
                for(const [latent,step] of [["latent_4x8",8],["latent_128x16",16],["latent_4x8",8]]){
                    assert.equal(await nativeGrid(latent),step);
                    const before=await read(),after=await increment();
                    assert.equal(after.width-before.width,step,"native arrow must use selected latent divisor");
                    assert.equal(after.width%step,0);
                    observations.gridCases.push({latent,step,before,after});await save();
                }
                for(const [latent,raw,expected] of [["latent_4x8",137,136],["latent_128x16",153,160]]){
                    await nativeGrid(latent);
                    const after=await commit(String(raw));
                    assert.equal(after.width,expected);
                    const intent=await nativeCommitProbe.evaluate(p=>JSON.parse(p.n.resolutionMaster.resolutionIntentWidget.value));
                    assert.equal(intent.action.kind,"width");assert.equal(intent.action.value,raw);
                    observations.gridCases.push({latent,raw,after,intent});await save();
                }
                console.log("NATIVE_GRID_STEPS",JSON.stringify(observations.gridCases));
            }catch(error){
                observations.failure={message:String(error),state:await read(),pageErrors:[...errors]};
                await page.screenshot({path:"regression-artifacts/host/native-numeric-commit-"+(mode?"vue":"classic")+"-failure.png"});
                throw error;
            }finally{
                await save();
                await nativeCommitProbe.evaluate(p=>{
                    p.widget.callback=p.callback;p.n.onWidgetChanged=p.hook;
                    const app=window.app;
                    if(p.n.graph===app.graph)app.graph.remove(p.n);
                    if(p.image.graph===app.graph)app.graph.remove(p.image);
                    app.canvas.ds.scale=.85;app.canvas.ds.offset=[0,0];app.graph.setDirtyCanvas(true,true);
                });
                await nativeCommitProbe.dispose();
            }
        }
        // Source-first: actual native selection, serialized prompt and saved latent.
        const metadataRequests=[];
        const recordMetadata=request=>{
            if(request.method()==="POST"&&new URL(request.url()).pathname.endsWith("/resolutionmaster/calculate")){
                const body=request.postDataJSON();
                if(body?.file_source)metadataRequests.push(body.file_source);
            }
        };
        page.on("request",recordMetadata);
        const queueLatent=async (fixture,expected,marker,raw,sourceInput,autoModel)=>{
            const responsePromise=page.waitForResponse(response=>response.request().method()==="POST"&&
                new URL(response.url()).pathname.endsWith("/prompt"),{timeout:30000});
            assert.equal(await page.evaluate(async({sink})=>await window.app.queuePrompt(0,1,[String(sink)]),fixture),true);
            const response=await responsePromise;
            assert.ok(response.ok());
            const prompt=response.request().postDataJSON().prompt;
            const inputs=prompt[String(fixture.rm)].inputs;
            if(autoModel){
                assert.equal(inputs.latent_type,"latent_auto");
                assert.equal(String(inputs.model[0]),String(autoModel.id));
                assert.equal(prompt[String(autoModel.id)].inputs.family,"flux2");
            }
            if(sourceInput){
                assert.equal(String(inputs.input_image[0]),String(sourceInput.id));
                for(const [key,value] of Object.entries(sourceInput.values))assert.equal(prompt[String(sourceInput.id)].inputs[key],value);
            }
            assert.equal(inputs.auto_detect_source,marker);
            if(raw)assert.deepEqual([inputs.auto_detect_width,inputs.auto_detect_height],raw);
            const {prompt_id}=await response.json();
            let history;
            const deadline=Date.now()+120000;
            do{
                const reply=await page.request.get("http://127.0.0.1:8188/history/"+prompt_id);
                assert.ok(reply.ok());
                history=(await reply.json())[prompt_id];
                if(!history)await page.waitForTimeout(100);
            }while(!history&&Date.now()<deadline);
            assert.ok(history?.status?.completed,"Native prompt did not finish");
            assert.equal(history.status.status_str,"success",JSON.stringify(history.status));
            const latent=history.outputs[String(fixture.sink)]?.latents?.[0];
            assert.ok(latent?.filename&&latent.type==="output","SaveLatent must return its actual output locator");
            const bytes=await readFile(join("/opt/ComfyUI/output",latent.subfolder,latent.filename));
            const headerLength=Number(bytes.readBigUInt64LE(0));
            assert.ok(headerLength>0&&headerLength<=bytes.length-8);
            const header=JSON.parse(bytes.subarray(8,8+headerLength).toString("utf8"));
            const shape=header.latent_tensor.shape;
            const divisor=autoModel?16:8,channels=autoModel?128:4;
            assert.equal(expected[0]%divisor,0);assert.equal(expected[1]%divisor,0);
            assert.deepEqual(shape,[1,channels,expected[1]/divisor,expected[0]/divisor]);
            const cached=history.status.messages.filter(m=>m[0]==="execution_cached").flatMap(m=>m[1].nodes??[]).map(String);
            return {promptId:prompt_id,shape,acknowledgment:marker,raw:[inputs.auto_detect_width,inputs.auto_detect_height],cached};
        };
        // Leave A06 pointer/lifecycle assertions above intact. Use a separate graph branch.
        const coreFirst=await page.evaluate(async ({mode,dpr})=>{
            const app=window.app,lg=window.LiteGraph;
            const source=lg.createNode("LoadImage"),outputSource=lg.createNode("LoadImageOutput"),rm=lg.createNode("ResolutionMaster"),sink=lg.createNode("SaveLatent");
            if(!source||!outputSource||!rm||!sink)throw Error("Missing core-first host fixtures");
            source.pos=[50,150];outputSource.pos=[50,650];rm.pos=[450,100];sink.pos=[1150,100];
            for(const node of [source,outputSource,rm,sink])app.graph.add(node);
            const c=rm.resolutionMaster;
            source.connect(source.outputs.findIndex(x=>x.type==="IMAGE"),rm,rm.inputs.findIndex(x=>x.name==="input_image"));
            rm.connect(rm.outputs.findIndex(x=>x.name==="latent"),sink,sink.inputs.findIndex(x=>x.type==="LATENT"));
            c.setDimensions(512,512);
            const names=[];
            for(const [w,h] of mode?[[80,48],[96,64],[2048,1152],[4,32]]:[[80,48],[96,64]]){
                const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;
                const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
                const form=new FormData();form.append("image",blob,"rcr-core-"+mode+"-"+dpr+"-"+w+".png");
                form.append("type","input");form.append("overwrite","true");
                const response=await fetch("/upload/image",{method:"POST",body:form});
                if(!response.ok)throw Error("Core-first fixture upload failed");
                const item=await response.json();names.push(item.subfolder?item.subfolder+"/"+item.name:item.name);
            }
            const outputCanvas=document.createElement("canvas");outputCanvas.width=144;outputCanvas.height=88;
            const outputBlob=await new Promise(resolve=>outputCanvas.toBlob(resolve,"image/png"));
            const outputForm=new FormData();outputForm.append("image",outputBlob,"rcr-output-"+mode+"-"+dpr+".png");
            outputForm.append("type","output");outputForm.append("subfolder","rcr-core");outputForm.append("overwrite","true");
            const outputResponse=await fetch("/upload/image",{method:"POST",body:outputForm});
            if(!outputResponse.ok)throw Error("Native output fixture upload failed");
            const outputFile=await outputResponse.json();
            const outputName=(outputFile.subfolder?outputFile.subfolder+"/":"")+outputFile.name+" [output]";
            const outputWidget=outputSource.widgets.find(w=>w.name==="image");
            if(Array.isArray(outputWidget.options?.values)&&!outputWidget.options.values.includes(outputName))outputWidget.options.values.push(outputName);
            outputWidget.value=outputName;outputWidget.callback?.(outputName);
            const widget=source.widgets.find(w=>w.name==="image");
            for(const name of names){if(Array.isArray(widget.options?.values)&&!widget.options.values.includes(name))widget.options.values.push(name);}
            widget.value=names[0];widget.callback?.(names[0]);
            c.handleToggleClick("autoDetectToggle");
            app.graph.setDirtyCanvas(true,true);
            return {source:source.id,outputSource:outputSource.id,rm:rm.id,sink:sink.id,names,outputName};
        },{mode,dpr});
        try{
            await page.waitForFunction(({source,rm,names})=>{
                const n=window.app.graph.getNodeById(source),c=window.app.graph.getNodeById(rm).resolutionMaster;
                return n.widgets.find(w=>w.name==="image").value===names[0]&&
                    c.detectedDimensions?.width===80&&c.node.properties.autoDetectSource==="frontend";
            },coreFirst,{timeout:30000});
            const modelId=await page.evaluate(({rm})=>{
                const app=window.app,n=app.graph.getNodeById(rm),c=n.resolutionMaster;
                if(c.latentTypeWidget.value!=="latent_4x8")throw Error("New native node lost historical latent default");
                const model=window.LiteGraph.createNode("MLIContractModel");
                if(!model)throw Error("Missing native MODEL fixture");
                app.graph.add(model);
                const widget=model.widgets.find(w=>w.name==="family");
                widget.value="flux2";widget.callback?.("flux2");
                model.connect(0,n,n.inputs.findIndex(s=>s.name==="model"));
                if(!c.changeLatentFormat("latent_auto"))throw Error("Auto selection rejected for detected exact size");
                n.configure(JSON.parse(JSON.stringify(n.serialize())));
                if(n.resolutionMaster.latentTypeWidget.value!=="latent_auto")throw Error("Auto workflow restore failed");
                return model.id;
            },coreFirst);
            try{
                await page.waitForFunction(({rm})=>{
                    const c=window.app.graph.getNodeById(rm).resolutionMaster;
                    return c.widthWidget.value===80&&c.heightWidget.value===48&&c.node.properties.autoDetectSource==="frontend";
                },coreFirst,{timeout:30000});
                const autoExecution=await queueLatent(coreFirst,[80,48],"frontend",[80,48],undefined,{id:modelId});
                if(mode){
                    // The raw source remains 4x32; node-controlled output is
                    // normalized to the native positive grid without changing the source.
                    await page.evaluate(({source,names,modelId})=>{
                        const app=window.app,model=app.graph.getNodeById(modelId),n=app.graph.getNodeById(source);
                        const family=model.widgets.find(w=>w.name==="family"),image=n.widgets.find(w=>w.name==="image");
                        family.value="sd15";family.callback?.("sd15");
                        image.value=names[3];image.callback?.(names[3]);app.graph.setDirtyCanvas(true,true);
                    },{...coreFirst,modelId});
                    await page.waitForFunction(({rm})=>{
                        const c=window.app.graph.getNodeById(rm).resolutionMaster,p=c.node.properties;
                        return c.detectedDimensions?.width===4&&c.detectedDimensions.height===32&&
                            c.widthWidget.value===8&&c.heightWidget.value===32&&p.autoDetectSource==="frontend"&&
                            p.autoDetectWidth===4&&p.autoDetectHeight===32;
                    },coreFirst,{timeout:30000});
                    // Serialize using the actual host and verify the allocation.
                    const {output:tinyPrompt}=await page.evaluate(()=>window.app.graphToPrompt());
                    const tinyInputs=tinyPrompt[String(coreFirst.rm)].inputs;
                    assert.deepEqual([tinyInputs.width,tinyInputs.height,tinyInputs.auto_detect_width,tinyInputs.auto_detect_height],[8,32,4,32]);
                    assert.equal(tinyInputs.latent_type,"latent_auto");
                    assert.equal(tinyInputs.auto_detect_source,"frontend");
                    assert.equal(String(tinyInputs.model[0]),String(modelId));
                    assert.equal(tinyPrompt[String(modelId)].inputs.family,"sd15");
                    const tinyResponse=await page.request.post("http://127.0.0.1:8188/prompt",{data:{prompt:tinyPrompt,partial_execution_targets:[String(coreFirst.sink)]}});
                    assert.ok(tinyResponse.ok());
                    const {prompt_id:tinyId}=await tinyResponse.json();
                    let tinyHistory;
                    const tinyDeadline=Date.now()+120000;
                    do{
                        const reply=await page.request.get("http://127.0.0.1:8188/history/"+tinyId);
                        assert.ok(reply.ok());tinyHistory=(await reply.json())[tinyId];
                        if(!tinyHistory)await page.waitForTimeout(100);
                    }while(!tinyHistory&&Date.now()<tinyDeadline);
                    assert.equal(tinyHistory?.status?.status_str,"success",JSON.stringify(tinyHistory?.status));
                    const tinyLatent=tinyHistory.outputs[String(coreFirst.sink)]?.latents?.[0];
                    assert.ok(tinyLatent?.filename);
                    const tinyBytes=await readFile(join("/opt/ComfyUI/output",tinyLatent.subfolder,tinyLatent.filename));
                    const tinyHeader=JSON.parse(tinyBytes.subarray(8,8+Number(tinyBytes.readBigUInt64LE(0))).toString("utf8"));
                    assert.deepEqual(tinyHeader.latent_tensor.shape,[1,4,4,1]);
                    await writeFile("regression-artifacts/host/source-auto-tiny-"+(mode?"vue":"classic")+".json",JSON.stringify({
                        renderer:mode?"Vue":"Classic",dpr,promptId:tinyId,prompt:tinyPrompt,status:tinyHistory.status
                    },null,2));
                    await page.evaluate(({source,names})=>{
                        const n=window.app.graph.getNodeById(source),image=n.widgets.find(w=>w.name==="image");
                        image.value=names[0];image.callback?.(names[0]);
                    },coreFirst);
                    await page.waitForFunction(({rm})=>{
                        const c=window.app.graph.getNodeById(rm).resolutionMaster;
                        return c.widthWidget.value===80&&c.heightWidget.value===48&&c.node.properties.autoDetectSource==="frontend";
                    },coreFirst,{timeout:30000});
                }
                await writeFile("regression-artifacts/host/source-auto-"+(mode?"vue":"classic")+".json",JSON.stringify({
                    renderer:mode?"Vue":"Classic",dpr,model:"Flux2 native ModelPatcher fixture",
                    latentType:"latent_auto",execution:autoExecution
                },null,2));
            }finally{
                await page.evaluate(({rm,modelId})=>{
                    const app=window.app,n=app.graph.getNodeById(rm);
                    n.disconnectInput(n.inputs.findIndex(s=>s.name==="model"));
                    n.resolutionMaster.changeLatentFormat("latent_4x8");
                    const model=app.graph.getNodeById(modelId);if(model)app.graph.remove(model);
                },{rm:coreFirst.rm,modelId});
            }
            await page.evaluate(({source,names})=>{
                const n=window.app.graph.getNodeById(source),w=n.widgets.find(w=>w.name==="image");
                w.value=names[1];w.callback?.(names[1]);window.app.graph.setDirtyCanvas(true,true);
            },coreFirst);
            await page.waitForFunction(({rm})=>{
                const c=window.app.graph.getNodeById(rm).resolutionMaster;
                return c.detectedDimensions?.width===96&&c.widthWidget.value===96&&c.node.properties.autoDetectSource==="frontend";
            },coreFirst,{timeout:30000});
            // Complete source transport/ownership fault classes once; both hosts
            // retain real native source changes and queued consumer checks.
            let sourceTransitions;
            if(mode){
                // Block the host preview for this large selection. The editor must
                // still obtain its dimensions through the stateless calculation.
                let blockedPreviewRequests=0;
                const viewRoute=url=>url.pathname.endsWith("/view");
                const blockedPreview=route=>{
                    const url=new URL(route.request().url());
                    if(url.searchParams.get("filename")===coreFirst.names[2]){
                        blockedPreviewRequests++;return route.abort();
                    }
                    return route.continue();
                };
                await page.route(viewRoute,blockedPreview);
                let largePreview;
                try{
                    await page.evaluate(({source,names})=>{
                        const n=window.app.graph.getNodeById(source),w=n.widgets.find(w=>w.name==="image");
                        w.value=names[2];w.callback?.(names[2]);window.app.graph.setDirtyCanvas(true,true);
                    },coreFirst);
                    await page.waitForFunction(({rm})=>{
                        const c=window.app.graph.getNodeById(rm).resolutionMaster;
                        return c.detectedDimensions?.width===2048&&c.detectedDimensions.height===1152&&
                            c.node.properties.autoDetectSource==="frontend";
                    },coreFirst,{timeout:30000});
                    const count=()=>metadataRequests.filter(r=>r.selection===coreFirst.names[2]).length;
                    assert.equal(count(),1);
                    await page.waitForTimeout(900);
                    assert.equal(count(),1,"unchanged source must not repeat metadata HTTP requests");
                    const before=await page.evaluate(({rm})=>{
                        const c=window.app.graph.getNodeById(rm).resolutionMaster;
                        return [c.widthWidget.value,c.heightWidget.value];
                    },coreFirst);
                    assert.deepEqual(before,[2048,1152]);
                    await page.evaluate(({rm})=>{
                        const c=window.app.graph.getNodeById(rm).resolutionMaster;
                        c.handleToggleClick("autoDetectToggle");c.handleToggleClick("autoDetectToggle");
                    },coreFirst);
                    await page.waitForFunction(({rm})=>{
                        const c=window.app.graph.getNodeById(rm).resolutionMaster;
                        return c.getAutoDetectLiveStatus().code==="live"&&c.node.properties.autoDetectSource==="frontend";
                    },coreFirst,{timeout:30000});
                    assert.equal(count(),2,"explicit refresh must reread the same selected file");
                    largePreview={before,blockedPreviewRequests,initialRequests:1,refreshRequests:1};
                }finally{await page.unroute(viewRoute,blockedPreview);}
                // Native A -> B while a real response for A is held by Playwright.
                // Unit tests already prove late consumer ownership; this proves the
                // actual browser/host selection, transport and editor boundary.
                const selectNative=index=>page.evaluate(({source,names,index})=>{
                    const n=window.app.graph.getNodeById(source),w=n.widgets.find(w=>w.name==="image");
                    w.value=names[index];w.callback?.(names[index]);window.app.graph.setDirtyCanvas(true,true);
                },{...coreFirst,index});
                const waitNativeSize=(w,h)=>page.waitForFunction(({rm,w,h})=>{
                    const c=window.app.graph.getNodeById(rm).resolutionMaster,p=c.node.properties;
                    return c.detectedDimensions?.width===w&&c.detectedDimensions.height===h&&
                        c.widthWidget.value===w&&c.heightWidget.value===h&&
                        p.autoDetectSource==="frontend"&&p.autoDetectWidth===w&&p.autoDetectHeight===h;
                },{rm:coreFirst.rm,w,h},{timeout:30000});
                const calcRoute=url=>url.pathname.endsWith("/resolutionmaster/calculate");
                let releaseOld,oldReady,oldFinished;
                const hold=new Promise(resolve=>{releaseOld=resolve;});
                const ready=new Promise(resolve=>{oldReady=resolve;});
                const finished=new Promise(resolve=>{oldFinished=resolve;});
                const holdFirst=async route=>{
                    const request=route.request();
                    if(request.method()!=="POST"||request.postDataJSON()?.file_source?.selection!==coreFirst.names[0])
                        return route.continue();
                    try{
                        const response=await route.fetch();
                        assert.ok(response.ok());
                        const body=await response.json();
                        assert.equal(body.ok,true);
                        assert.deepEqual([body.source_width,body.source_height],[80,48]);
                        oldReady({raw:[body.source_width,body.source_height]});
                        await hold;
                        try{await route.fulfill({response});}
                        catch(error){if(!request.failure())throw error;}
                        oldFinished({failure:request.failure()?.errorText??null});
                    }catch(error){
                        const failure={error:String(error)};
                        oldReady(failure);oldFinished(failure);
                    }
                };
                await page.route(calcRoute,holdFirst);
                let rapidChange;
                try{
                    await selectNative(0);
                    const first=await Promise.race([ready,page.waitForTimeout(30000).then(()=>({error:"First real geometry response not received"}))]);
                    assert.deepEqual(first,{raw:[80,48]});
                    await selectNative(1);
                    await waitNativeSize(96,64);
                    releaseOld();
                    const stale=await finished;
                    assert.equal(stale.error,undefined);
                    await page.waitForTimeout(600);
                    const final=await page.evaluate(({rm})=>{
                        const c=window.app.graph.getNodeById(rm).resolutionMaster,p=c.node.properties;
                        return [c.widthWidget.value,c.heightWidget.value,p.autoDetectWidth,p.autoDetectHeight,p.autoDetectSource];
                    },coreFirst);
                    assert.deepEqual(final,[96,64,96,64,"frontend"]);
                    rapidChange={old:first.raw,new:[96,64],final,oldRequestFailure:stale.failure};
                }finally{releaseOld();await page.unroute(calcRoute,holdFirst);}
                // Restore a saved, manually edited output with the same acknowledged
                // source, then change the source while the detector is disabled.
                await page.evaluate(({rm})=>{
                    const n=window.app.graph.getNodeById(rm),c=n.resolutionMaster;
                    if(!c.setDimensions(512,384))throw Error("Manual dimension commit failed");
                    n.configure(JSON.parse(JSON.stringify(n.serialize())));
                },coreFirst);
                await page.waitForFunction(({rm})=>{
                    const c=window.app.graph.getNodeById(rm).resolutionMaster,p=c.node.properties;
                    return p.autoDetect&&c.detectedDimensions?.width===96&&c.detectedDimensions.height===64&&
                        p.autoDetectSource==="frontend"&&p.autoDetectWidth===96&&p.autoDetectHeight===64;
                },coreFirst,{timeout:30000});
                const restoredEditor=await page.evaluate(({rm})=>{
                    const c=window.app.graph.getNodeById(rm).resolutionMaster;
                    return [c.widthWidget.value,c.heightWidget.value];
                },coreFirst);
                assert.deepEqual(restoredEditor,[512,384]);
                const restoredExecution=await queueLatent(coreFirst,[512,384],"frontend",[96,64],{
                    id:coreFirst.source,values:{image:coreFirst.names[1]}
                });
                await page.evaluate(({rm})=>window.app.graph.getNodeById(rm).resolutionMaster.handleToggleClick("autoDetectToggle"),coreFirst);
                const beforeDisabled=metadataRequests.length;
                await selectNative(0);
                await page.waitForTimeout(650);
                assert.equal(metadataRequests.length,beforeDisabled);
                const disabledEditor=await page.evaluate(({rm})=>{
                    const c=window.app.graph.getNodeById(rm).resolutionMaster;
                    return [c.widthWidget.value,c.heightWidget.value,c.node.properties.autoDetect,c.dimensionCheckInterval==null];
                },coreFirst);
                assert.deepEqual(disabledEditor,[512,384,false,true]);
                await page.evaluate(({rm})=>window.app.graph.getNodeById(rm).resolutionMaster.handleToggleClick("autoDetectToggle"),coreFirst);
                await waitNativeSize(80,48);
                assert.equal(metadataRequests.length,beforeDisabled+1);
                const restoreAndDisable={restoredEditor,restoredExecution,disabledEditor,disabledRequests:0,resumed:[80,48]};
                // F09: actual native output disconnection/reconnection is not
                // an image-source change, and must not issue another file probe.
                const beforeOutputChange=metadataRequests.length;
                await page.evaluate(({rm,sink})=>{
                    const g=window.app.graph,n=g.getNodeById(rm),target=g.getNodeById(sink);
                    const input=target.inputs.findIndex(x=>x.type==="LATENT");
                    target.disconnectInput(input);
                    n.connect(n.outputs.findIndex(x=>x.name==="latent"),target,input);
                    g.setDirtyCanvas(true,true);
                },coreFirst);
                await page.waitForTimeout(650);
                await waitNativeSize(80,48);
                assert.equal(metadataRequests.length,beforeOutputChange);
                const unrelatedOutput={dimensions:[80,48],additionalRequests:0};
                sourceTransitions={largePreview,rapidChange,restoreAndDisable,unrelatedOutput};
            }
            // The core output loader preserves annotated output paths, including subfolders.
            await page.evaluate(({outputSource,rm,outputName})=>{
                const graph=window.app.graph,n=graph.getNodeById(outputSource),target=graph.getNodeById(rm);
                const w=n.widgets.find(w=>w.name==="image");w.value=outputName;w.callback?.(outputName);
                n.connect(n.outputs.findIndex(x=>x.type==="IMAGE"),target,target.inputs.findIndex(x=>x.name==="input_image"));
                graph.setDirtyCanvas(true,true);
            },coreFirst);
            await page.waitForFunction(({rm})=>{
                const c=window.app.graph.getNodeById(rm).resolutionMaster;
                return c.detectedDimensions?.width===144&&c.detectedDimensions.height===88&&c.node.properties.autoDetectSource==="frontend";
            },coreFirst,{timeout:30000});
            const outputExecution=await queueLatent(coreFirst,[144,88],"frontend",[144,88]);
            // EmptyImage literal geometry is direct; a linked width is not.
            const extra=[];
            try{
                const add=async type=>{
                    const id=await page.evaluate(type=>{
                        const n=window.LiteGraph.createNode(type);
                        if(!n)throw Error("Missing native source "+type);
                        n.pos=[50,150];window.app.graph.add(n);return n.id;
                    },type);
                    extra.push(id);return id;
                };
                const connect=async source=>page.evaluate(({source,rm})=>{
                    const graph=window.app.graph,n=graph.getNodeById(source),target=graph.getNodeById(rm);
                    n.connect(n.outputs.findIndex(x=>x.type==="IMAGE"),target,target.inputs.findIndex(x=>x.name==="input_image"));
                    graph.setDirtyCanvas(true,true);
                },{source,rm:coreFirst.rm});
                const waitSize=async (w,h)=>page.waitForFunction(({rm,w,h})=>{
                    const c=window.app.graph.getNodeById(rm).resolutionMaster;
                    return c.detectedDimensions?.width===w&&c.detectedDimensions.height===h&&
                        c.node.properties.autoDetectSource==="frontend";
                },{rm:coreFirst.rm,w,h},{timeout:30000});
                const waitUnknown=async()=>page.waitForFunction(({rm})=>{
                    const c=window.app.graph.getNodeById(rm).resolutionMaster;
                    return c.getAutoDetectLiveStatus().code==="waiting"&&c.node.properties.autoDetectSource==="backend";
                },coreFirst,{timeout:30000});
                const empty=await add("EmptyImage");
                await page.evaluate(id=>{
                    const n=window.app.graph.getNodeById(id);
                    for(const [name,value] of [["width",112],["height",72]]){
                        const w=n.widgets.find(w=>w.name===name);w.value=value;w.callback?.(value);
                    }
                },empty);
                await connect(empty);await waitSize(112,72);
                const emptyExecution=await queueLatent(coreFirst,[112,72],"frontend",[112,72]);
                const primitive=await add("PrimitiveNode");
                await page.evaluate(({empty,primitive})=>{
                    const g=window.app.graph,n=g.getNodeById(empty),p=g.getNodeById(primitive);
                    p.connect(0,n,n.inputs.findIndex(x=>x.name==="width"));
                    if(!n.isInputConnected(n.inputs.findIndex(x=>x.name==="width")))throw Error("Native width link absent");
                },{empty,primitive});
                await waitUnknown();
                await page.evaluate(id=>window.app.graph.remove(window.app.graph.getNodeById(id)),primitive);
                await waitSize(112,72);
                // An arbitrary IMAGE output remains unknown, even when its
                // upstream node has known geometry. The tensor is authoritative.
                const runtime=await add("ImageInvert");
                await page.evaluate(({empty,runtime})=>{
                    const g=window.app.graph,source=g.getNodeById(empty),target=g.getNodeById(runtime);
                    source.connect(0,target,target.inputs.findIndex(x=>x.type==="IMAGE"));
                },{empty,runtime});
                await connect(runtime);await waitUnknown();
                await page.evaluate(({rm})=>window.app.graph.getNodeById(rm).resolutionMaster.setDimensions(512,384),coreFirst);
                const fresh=await queueLatent(coreFirst,[112,72],"backend",[0,0]);
                let cached;
                if(mode){
                    cached=await queueLatent(coreFirst,[112,72],"backend",[0,0]);
                    assert.ok(cached.cached.includes(String(coreFirst.rm)),"Second identical prompt must actually use native cached execution");
                }
                const editor=await page.evaluate(({rm})=>{
                    const c=window.app.graph.getNodeById(rm).resolutionMaster;
                    return [c.widthWidget.value,c.heightWidget.value,c.getAutoDetectLiveStatus().code];
                },coreFirst);
                assert.deepEqual(editor,[512,384,"waiting"]);
                // Real Gallery node and server-owned roots. Exercise its native
                // saved-property serializers (not a synthetic thumbnail or click).
                const gallery=await add("LocalImageGallery");
                const folders=await page.request.get("http://127.0.0.1:8188/imagegallery/get_source_folders");
                assert.ok(folders.ok());
                const roots=(await folders.json()).folders;
                const rootA=roots.find(f=>f.name==="RCR source A")?.path,rootB=roots.find(f=>f.name==="RCR source B")?.path;
                assert.ok(rootA&&rootB&&rootA!==rootB);
                await page.waitForFunction(id=>{
                    const state=window.app.graph.getNodeById(id)?._gallery;
                    return state?.availableSourceFolders?.length>=3&&!state.isLoading;
                },gallery,{timeout:30000});
                await connect(gallery);
                const select=async (selection,root)=>page.evaluate(async({gallery,selection,root})=>{
                    const n=window.app.graph.getNodeById(gallery);
                    n.setProperty("selected_image",selection);n.setProperty("source_folder",root);
                    const values={};
                    for(const name of ["selected_image","source_folder"]){
                        values[name]=await n.widgets.find(w=>w.name===name).serializeValue();
                    }
                    return values;
                },{gallery,selection,root});
                assert.deepEqual(await select("same.jpg",rootA),{selected_image:"same.jpg",source_folder:rootA});
                await waitSize(96,176);
                const galleryA=await queueLatent(coreFirst,[96,176],"frontend",[96,176],{id:gallery,values:{selected_image:"same.jpg",source_folder:rootA}});
                assert.deepEqual(await select("same.jpg",rootB),{selected_image:"same.jpg",source_folder:rootB});
                await waitSize(176,96);
                const galleryB=mode?await queueLatent(coreFirst,[176,96],"frontend",[176,96],{id:gallery,values:{selected_image:"same.jpg",source_folder:rootB}}):undefined;
                assert.deepEqual(await select("",rootB),{selected_image:"",source_folder:rootB});
                await page.waitForFunction(({rm})=>window.app.graph.getNodeById(rm).properties.autoDetectSource==="frontend-empty",coreFirst,{timeout:30000});
                const galleryEmpty=mode?await queueLatent(coreFirst,[176,96],"frontend-empty",[0,0],{id:gallery,values:{selected_image:"",source_folder:rootB}}):undefined;
                await select("same.jpg","__ALL__");await waitUnknown();
                // LayerForge's real canvas export is the geometry oracle.
                const layer=await add("LayerForgeNode");
                await page.waitForFunction(id=>!!window.app.graph.getNodeById(id)?.canvasWidget?.canvas?.canvasLayers,layer,{timeout:30000});
                await connect(layer);
                const layerSizes=[];
                for(const [width,height] of mode?[[112,72],[123.9,91.9]]:[[112,72]]){
                    const png=await page.evaluate(async({layer,width,height})=>{
                        const canvas=window.app.graph.getNodeById(layer).canvasWidget.canvas;
                        canvas.outputAreaBounds={...canvas.outputAreaBounds,width,height};
                        const blob=await canvas.canvasLayers.getFlattenedCanvasAsBlob();
                        if(!blob)throw Error("LayerForge export unavailable");
                        const bitmap=await createImageBitmap(blob);
                        const size=[bitmap.width,bitmap.height];bitmap.close();return size;
                    },{layer,width,height});
                    assert.deepEqual(png,[Math.trunc(width),Math.trunc(height)]);
                    await waitSize(...png);layerSizes.push(png);
                }
                await writeFile("regression-artifacts/host/source-integration-"+(mode?"vue":"classic")+".json",JSON.stringify({
                    dpr,renderer:mode?"Vue":"Classic",sourceSelection:"native widget values and callbacks",...sourceTransitions,
                    outputExecution,emptyExecution,fresh,cached,editor,galleryA,galleryB,galleryEmpty,
                    galleryObservation:"native saved properties, serializers and actual queue; no pointer-click claim",
                    layerSizes,metadataRequests
                },null,2));
            }finally{
                await page.evaluate(ids=>{for(const id of ids){const n=window.app.graph.getNodeById(id);if(n)window.app.graph.remove(n);}},extra);
            }
        }finally{
            page.off("request",recordMetadata);
            await page.evaluate(({source,outputSource,rm,sink})=>{for(const id of [sink,rm,source,outputSource]){const n=window.app.graph.getNodeById(id);if(n)window.app.graph.remove(n);}},coreFirst);
        }
        // Paired real frontend/native prompt acceptance: committed automation
        // and exact dimensions differ by the existing acknowledgment string.
        {
            const diagnostic=[];
            const save=()=>writeFile("regression-artifacts/host/resolution-origin-"+(mode?"vue":"classic")+".json",JSON.stringify({
                dpr,renderer:mode?"Vue":"Classic",cases:diagnostic
            },null,2));
            const cases=[
                {name:"auto-zero",latent:"latent_auto",family:"flux2",raw:[64,48],scale:0,editor:[64,48],backend:[64,48]},
                {name:"auto-quarter",latent:"latent_auto",family:"flux2",raw:[64,48],scale:.25,editor:[16,8],backend:[16,16],origin:"frontend-automated"},
                {name:"auto-half",latent:"latent_auto",family:"flux2",raw:[64,48],scale:.5,editor:[32,24],backend:[32,16],origin:"frontend-automated"},
                {name:"urc-raw-scaled-intent",latent:"latent_auto",family:"flux2",raw:[1000,664],scale:.5,editor:[496,328],backend:[496,336],origin:"frontend-automated"},
                {name:"auto-noop",latent:"latent_auto",family:"flux2",raw:[64,48],scale:1,editor:[64,48],backend:[64,48],origin:"frontend-automated"},
                {name:"auto-standard-zero",latent:"latent_auto",family:"sd15",raw:[64,48],scale:0,editor:[64,48],backend:[64,48]},
                {name:"manual-quarter",latent:"latent_128x16",family:"flux2",raw:[64,48],scale:.25,editor:[16,16],backend:[16,16],origin:"frontend-automated"},
                {name:"exact-tiny",latent:"latent_auto",family:"sd15",raw:[4,32],scale:null,editor:[8,32],backend:[8,32]}
            ];
            // Both hosts exercise native serialization, acknowledgment restore,
            // explicit edits and dimension-link transitions. The complete shared
            // arithmetic/origin matrix runs once on Vue.
            const selectedCases=mode?cases:cases.filter(test=>["auto-quarter","auto-half","exact-tiny"].includes(test.name));
            for(const test of selectedCases){
                const fixture=await page.evaluate(test=>{
                    const app=window.app,lg=window.LiteGraph,g=app.graph;
                    const source=lg.createNode("EmptyImage"),model=lg.createNode("MLIContractModel"),
                        rm=lg.createNode("ResolutionMaster"),sink=lg.createNode("MLIContractSink");
                    for(const n of [source,model,rm,sink]){
                        if(!n)throw Error("Missing F05 native diagnostic fixture");
                        g.add(n);
                    }
                    const c=rm.resolutionMaster;
                    if(c.node.properties.autoDetect)throw Error("Expected fresh inactive detection");
                    for(const [name,value] of [["width",test.raw[0]],["height",test.raw[1]]]){
                        const w=source.widgets.find(w=>w.name===name);w.value=value;w.callback?.(value);
                    }
                    const family=model.widgets.find(w=>w.name==="family");
                    family.value=test.family;family.callback?.(test.family);
                    if(!c.changeLatentFormat(test.latent))throw Error("F05 diagnostic latent selection failed");
                    c.handleRadioClick("upscaleRadio");
                    for(const [name,value] of Object.entries({
                        autoFitOnChange:false,autoResizeOnChange:test.scale!==null
                    }))c.setBackendFallbackWidgetValue(name,value);
                    if(!c.commitScalingSetting("upscaleValue",test.scale??1))throw Error("F05 diagnostic scale commit failed");
                    source.connect(0,rm,rm.inputs.findIndex(s=>s.name==="input_image"));
                    model.connect(0,rm,rm.inputs.findIndex(s=>s.name==="model"));
                    for(const [i,name] of ["width","height","factor","batch","latent"].entries())
                        rm.connect(i,sink,sink.inputs.findIndex(s=>s.name===name));
                    c.handleToggleClick("autoDetectToggle");
                    g.setDirtyCanvas(true,true);
                    return {source:source.id,model:model.id,rm:rm.id,sink:sink.id};
                },test);
                const record={name:test.name,fixture,settings:test,executions:[]};
                diagnostic.push(record);
                const waitObserved=async (expected,origin=test.origin??"frontend")=>page.waitForFunction(({rm,raw,expected,origin})=>{
                    const c=window.app.graph.getNodeById(rm)?.resolutionMaster,p=c?.node.properties;
                    return c?.detectedDimensions?.width===raw[0]&&c.detectedDimensions.height===raw[1]&&
                        c.widthWidget.value===expected[0]&&c.heightWidget.value===expected[1]&&
                        p.autoDetectSource===origin&&p.autoDetectWidth===raw[0]&&p.autoDetectHeight===raw[1];
                },{rm:fixture.rm,raw:test.raw,expected,origin},{timeout:30000});
                const serialize=async()=>await page.evaluate(()=>window.app.graphToPrompt());
                const submit=async(label,prompt,expected,error)=>{
                    const response=await page.request.post("http://127.0.0.1:8188/prompt",{
                        data:{prompt,partial_execution_targets:[String(fixture.sink)]}
                    });
                    assert.ok(response.ok(),label+" native prompt validation: "+response.status());
                    const {prompt_id}=await response.json();
                    let entry;const deadline=Date.now()+120000;
                    do{
                        const reply=await page.request.get("http://127.0.0.1:8188/history/"+prompt_id);
                        assert.ok(reply.ok());entry=(await reply.json())[prompt_id];
                        if(!entry)await page.waitForTimeout(100);
                    }while(!entry&&Date.now()<deadline);
                    record.executions.push({label,promptId:prompt_id,history:entry??null});
                    await save();
                    if(error){
                        assert.equal(entry?.status?.status_str,"error",label);
                        assert.ok(entry.status.messages.some(([kind,value])=>kind==="execution_error"&&
                            String(value.node_id)===String(fixture.rm)&&value.exception_message.includes(error)),label);
                        assert.equal(entry.outputs[String(fixture.sink)],undefined,label);
                        return;
                    }
                    assert.equal(entry?.status?.status_str,"success",label);
                    const result=JSON.parse(entry.outputs[String(fixture.sink)].mli[0]);
                    assert.deepEqual([result.width,result.height],expected,label);
                    assert.equal(result.factor,test.scale??1,label);
                    assert.equal(result.batch,1,label);
                    const divisor=test.family==="flux2"?16:8,channels=test.family==="flux2"?128:4;
                    assert.equal(expected[0]%divisor,0,label);assert.equal(expected[1]%divisor,0,label);
                    assert.deepEqual(result.shape,[1,channels,expected[1]/divisor,expected[0]/divisor],label);
                    assert.equal(result.spatial,divisor,label);
                    assert.equal(result.empty,true,label);
                };
                try{
                    await waitObserved(test.editor);
                    const fresh=await serialize(),inputs=fresh.output[String(fixture.rm)].inputs;
                    record.fresh={workflow:fresh.workflow,inputs};
                    await save();
                    assert.deepEqual([inputs.width,inputs.height],test.editor);
                    assert.deepEqual([inputs.auto_detect_width,inputs.auto_detect_height],test.raw);
                    assert.equal(inputs.auto_detect_source,test.origin??"frontend");
                    assert.equal(inputs.latent_type,test.latent);
                    assert.equal(inputs.auto_resize_on_change,test.scale!==null);
                    assert.equal(inputs.upscale_value,test.scale??1);
                    assert.equal(inputs.rescale_mode,"manual");
                    if(test.name==="urc-raw-scaled-intent"){
                        const action=JSON.parse(inputs.resolution_intent).action;
                        assert.deepEqual(action.steps.at(-1),{kind:"resize",factor:.5,width:500,height:332});
                    }
                    assert.equal(inputs.auto_fit_on_change,false);
                    for(const key of ["auto_snap_on_change","smart_fit","use_custom_calc","preserve_scaling_ratio","preserve_scaling_snap","snap_value","selected_category"])
                        assert.equal(Object.hasOwn(inputs,key),false,key);
                    assert.equal(String(inputs.input_image[0]),String(fixture.source));
                    assert.equal(String(inputs.model[0]),String(fixture.model));
                    assert.equal(fresh.output[String(fixture.source)].inputs.width,test.raw[0]);
                    assert.equal(fresh.output[String(fixture.source)].inputs.height,test.raw[1]);
                    assert.equal(fresh.output[String(fixture.model)].inputs.family,test.family);
                    await submit("fresh-frontend",fresh.output,test.backend,test.error);
                    const backend=JSON.parse(JSON.stringify(fresh.output));
                    // Same native graph and identical inputs, except existing
                    // acknowledgment ownership marker. No fake model/tensor.
                    backend[String(fixture.rm)].inputs.auto_detect_source="backend";
                    await submit("same-prompt-backend",backend,test.backend,test.backendError);
                    if(test.name==="auto-half"){
                        const observed=await page.evaluate(({rm})=>{
                            const g=window.app.graph, n=g.getNodeById(rm), c=n.resolutionMaster;
                            const source=window.LiteGraph.createNode("MLIContractDimensions");
                            g.add(source);
                            try {
                                if(n.inputs.findIndex(s=>s.name==="width")<0)n.addInput("width","INT",{widget:{name:"width"}});
                                const slot=n.inputs.findIndex(s=>s.name==="width");
                                source.connect(0,n,slot);
                                const connected={linked:c.hasLinkedParameter(),origin:n.properties.autoDetectSource};
                                n.disconnectInput(slot);
                                return {connected,disconnected:n.properties.autoDetectSource};
                            }finally{g.remove(source);}
                        },fixture);
                        assert.deepEqual(observed,{connected:{linked:true,origin:"frontend"},disconnected:"frontend"});
                        await waitObserved([32,24],"frontend");
                        record.dimensionLink=observed;
                        await save();
                    }
                    if(test.name==="auto-quarter"){
                        const edit=async dimensions=>page.evaluate(({rm,dimensions})=>{
                            const c=window.app.graph.getNodeById(rm).resolutionMaster;
                            if(!c.setDimensions(...dimensions))throw Error("F05 diagnostic explicit dimension commit failed");
                        },{rm:fixture.rm,dimensions});
                        await page.evaluate(rm=>{
                            const n=window.app.graph.getNodeById(rm);
                            n.configure(JSON.parse(JSON.stringify(n.serialize())));
                        },fixture.rm);
                        await waitObserved([16,8],"frontend-automated");
                        const automatedRestore=await serialize();
                        await submit("automated-restore",automatedRestore.output,[16,16]);
                        await edit([16,8]);await waitObserved([16,8],"frontend");
                        const exact=await serialize(),exactInputs=exact.output[String(fixture.rm)].inputs;
                        assert.deepEqual([exactInputs.width,exactInputs.height],[16,8]);
                        assert.equal(exactInputs.auto_detect_source,"frontend");
                        assert.deepEqual(JSON.parse(exactInputs.resolution_intent).action,{kind:"pair",width:16,height:8});
                        await submit("intentional-same-size",exact.output,[16,16]);
                        await edit([48,32]);await waitObserved([48,32],"frontend");
                        const explicit=await serialize();
                        record.explicit={workflow:explicit.workflow,inputs:explicit.output[String(fixture.rm)].inputs};
                        await submit("intentional-edit",explicit.output,[48,32]);
                        await page.evaluate(rm=>{
                            const n=window.app.graph.getNodeById(rm);
                            n.configure(JSON.parse(JSON.stringify(n.serialize())));
                        },fixture.rm);
                        await waitObserved([48,32],"frontend");
                        const restored=await serialize();
                        record.restored={workflow:restored.workflow,inputs:restored.output[String(fixture.rm)].inputs};
                        await submit("intentional-restore",restored.output,[48,32]);
                        assert.equal(restored.output[String(fixture.rm)].inputs.auto_detect_source,"frontend");
                    }
                }finally{
                    await save();
                    await page.evaluate(fixture=>{
                        const g=window.app.graph;
                        for(const id of [fixture.sink,fixture.rm,fixture.model,fixture.source]){
                            const n=g.getNodeById(id);if(n)g.remove(n);
                        }
                    },fixture);
                }
            }
            console.log("RESOLUTION_ORIGIN_PASS",diagnostic.map(x=>x.name).join(","));
        }
    }
    // Isolate actual UI actions from the established WWR/MLI fixtures.
    const osrNode=await page.evaluate(()=>{
        const app=window.app,node=window.LiteGraph.createNode("ResolutionMaster");
        node.pos=[1800,100];app.graph.add(node);
        const c=node.resolutionMaster;
        c.workspaceSurface.root.dataset.osrFixture="true";
        c.setDimensions(1920,1080);c.setFocusMode(false);c.selectWorkspaceTab("scaling");
        const camera={scale:app.canvas.ds.scale,offset:[...app.canvas.ds.offset]};
        app.canvas.ds.scale=.85;app.canvas.ds.offset=[-node.pos[0]+100,0];app.graph.setDirtyCanvas(true,true);
        return {id:node.id,camera};
    });
    const osrRoot=page.locator('[data-osr-fixture="true"]').filter({visible:true});
    const osrControl=key=>osrRoot.locator('[data-control="'+key+'"]');
    const osrDropdown=page.locator(".resolution-master-searchable-dropdown").filter({visible:true});
    const osrDialog=page.locator(".litegraph-custom-input-dialog").filter({visible:true});
    const osrState=()=>page.evaluate(id=>{
        const c=window.app.graph.getNodeById(id).resolutionMaster,p=c.node.properties;
        return {base:[c.widthWidget.value,c.heightWidget.value],estimate:c.calculateScalingPreview(),factor:c.rescaleValueWidget.value,
            mode:c.rescaleModeWidget.value,scale:p.upscaleValue,mp:p.targetMegapixels,preset:p.targetResolution,
            lock:c.getResolutionIntent().lock,
            native:[c.backendFallbackWidgets.upscaleValue.value,c.backendFallbackWidgets.targetMegapixels.value,c.backendFallbackWidgets.targetResolution.value]};
    },osrNode.id);
    const osrWaitBase=async(width,height)=>page.waitForFunction(({id,width,height})=>{
        const c=window.app.graph.getNodeById(id).resolutionMaster;
        return c.widthWidget.value===width&&c.heightWidget.value===height;
    },{id:osrNode.id,width,height});
    const osrSetBase=async(width,height)=>{
        await page.evaluate(({id,width,height})=>window.app.graph.getNodeById(id).resolutionMaster.setDimensions(width,height),{id:osrNode.id,width,height});
        await osrWaitBase(width,height);
    };
    const osrEdit=async(key,value)=>{
        await osrControl(key).click();
        await osrDialog.waitFor({state:"visible"});
        await osrDialog.locator("#customValueInput").fill(String(value));
        await osrDialog.locator("#applyBtn").click();
        await osrDialog.waitFor({state:"hidden"});
    };
    const osrSelect=async(key,value,custom=false)=>{
        await osrControl(key).click();
        await osrDropdown.waitFor({state:"visible"});
        const search=osrDropdown.locator("input");
        await search.fill(String(value));
        if(custom)await osrDropdown.getByRole("button",{name:"Use Custom Value",exact:true}).click();
        else await osrDropdown.getByText(String(value),{exact:true}).click();
        await osrDropdown.waitFor({state:"hidden"});
    };
    try{
        await osrRoot.waitFor({state:"visible"});
        // Resolve the established node by its graph identity, not its visibility:
        // the host may detach an off-screen DOM widget when the camera moves.
        const groupState=id=>page.evaluate(id=>{
            const c=window.app.graph.getNodeById(id).resolutionMaster;
            const group=c.workspaceSurface.root.querySelector(".rm-scale-modes");
            return {name:group.querySelector('input[type="radio"]').name,
                selected:[...group.querySelectorAll('input[type="radio"]:checked')].map(el=>el.value),
                mode:c.rescaleModeWidget.value};
        },id);
        const otherGroup=await groupState(nodeId),ownGroup=await groupState(osrNode.id);
        assert.equal(otherGroup.selected.length,1);
        assert.equal(ownGroup.selected.length,1);
        assert.notEqual(ownGroup.name,otherGroup.name,"Native radio names must be scoped to each workspace");
        await osrControl("upscaleRadio").click();
        assert.ok(await osrControl("upscaleRadio").isChecked());
        assert.deepEqual(await groupState(nodeId),otherGroup);
        await osrEdit("scaleValueArea",.014);
        // The property commit is synchronous; workspace drawing is intentionally scheduled on animation frames.
        await page.waitForFunction(id=>window.app.graph.getNodeById(id).properties.upscaleValue===.014,osrNode.id);
        await osrControl("scaleValueArea").filter({hasText:/^0\.014×$/}).waitFor({state:"visible"});
        const tinyFactor=await osrState();
        assert.equal(tinyFactor.scale,.014);
        assert.equal(tinyFactor.native[0],.014);
        assert.equal(tinyFactor.factor,.014);
        assert.equal(await osrRoot.locator('[data-value="outputFactor"]').textContent(),"0.014×");
        assert.equal(await osrRoot.locator('[data-value="output"]').textContent(),"Factor · 0.014×");
        await osrEdit("scaleValueArea",.5);
        await osrControl("megapixelsRadio").click();
        await osrEdit("megapixelsValueArea",.004);
        await page.waitForFunction(id=>window.app.graph.getNodeById(id).properties.targetMegapixels===.004,osrNode.id);
        await osrControl("megapixelsValueArea").filter({hasText:/^0\.004 MP$/}).waitFor({state:"visible"});
        const tinyMP=await osrState();
        assert.equal(tinyMP.mp,.004);
        assert.equal(tinyMP.native[1],.004);
        assert.ok(Math.abs(tinyMP.factor-Math.sqrt(4000/(1920*1080)))<1e-12);
        await osrEdit("megapixelsValueArea",.5184);
        await osrControl("resolutionRadio").click();
        await osrSelect("resolutionDropdown","720p");
        assert.equal((await osrState()).preset,720);
        await osrSelect("resolutionDropdown","541p",true);
        assert.equal((await osrState()).preset,541);
        await osrEdit("resolutionValueArea",.5);
        assert.equal((await osrState()).preset,540);
        const configured=await osrState();
        assert.deepEqual(configured.base,[1920,1080]);
        assert.deepEqual(configured.native.slice(0,3),[.5,.5184,540]);
        assert.deepEqual(configured.estimate,{width:960,height:540});
        // A base edit recalculates pixel-target modes without mutating their intent.
        await osrSetBase(960,536);
        const recalculated=await osrState();
        assert.ok(Math.abs(recalculated.factor-Math.sqrt(518400/(960*536)))<1e-12);
        assert.equal(recalculated.preset,540);
        assert.deepEqual(recalculated.estimate,{width:964,height:538});
        await osrSetBase(1920,1080);
        await osrControl("tab_automation").click();
        for(const key of ["preserveScalingRatioCheckbox","preserveScalingSnapCheckbox","snapStepDropdown","autoSnapBtn","autoCalcBtn"])
            assert.equal(await osrControl(key).count(),0,key+" retired");
        const actions=[];
        for(const [button,mode] of [["upscaleRadio","manual"],["megapixelsRadio","megapixels"],["resolutionRadio","resolution"]]){
            await osrSetBase(1920,1080);
            await osrControl("tab_scaling").click();
            await osrControl(button).click();
            const before=await osrState();
            assert.equal(before.mode,mode);
            assert.deepEqual(before.estimate,{width:960,height:540});
            assert.equal(before.factor,.5);
            await osrControl("tab_automation").click();
            await osrControl("autoResizeBtn").click();
            await osrWaitBase(960,536);
            const after=await osrState();
            assert.ok(Math.abs(after.factor-(mode==="manual"?.5:Math.sqrt(518400/(960*536))))<1e-12);
            assert.deepEqual(after.estimate,mode==="manual"?{width:480,height:268}:{width:964,height:538});
            assert.deepEqual(after.native,before.native);
            actions.push({mode,before,after});
        }
        // Upscaling uses the same visible Automation action.
        await osrSetBase(512,512);
        await osrControl("tab_scaling").click();await osrControl("upscaleRadio").click();
        await osrEdit("scaleValueArea",2);
        await osrControl("tab_automation").click();await osrControl("autoResizeBtn").click();
        await osrWaitBase(1024,1024);
        const upscaled=await osrState();
        assert.equal(upscaled.factor,2);
        await osrSetBase(64,64);
        await osrControl("tab_scaling").click();await osrControl("resolutionRadio").click();
        await osrSelect("resolutionDropdown","32768p",true);
        const high=await osrState();
        assert.ok(Math.abs(high.factor-32768*4/3/64)<1e-9);
        assert.deepEqual(high.base,[64,64]);
        assert.deepEqual(high.estimate,{width:43691,height:43691});
        await writeFile("regression-artifacts/host/scaling-manual-resize.json",JSON.stringify({dpr,configured,recalculated,actions,upscaled,high},null,2));
    }finally{
        await page.evaluate(({id,camera})=>{
            const app=window.app,node=app.graph.getNodeById(id);
            if(node)app.graph.remove(node);
            app.canvas.ds.scale=camera.scale;app.canvas.ds.offset=camera.offset;app.graph.setDirtyCanvas(true,true);
        },osrNode);
        await osrRoot.waitFor({state:"hidden"});
    }
    // Real workspace input must commit native execution widgets before serialization.
    const scalingState=await page.evaluate(id=>{
        const c=window.app.graph.getNodeById(id).resolutionMaster;
        const input=(key,value)=>{const el=c.workspaceSurface.root.querySelector('[data-control="'+key+'"]');el.value=String(value);el.dispatchEvent(new Event("input",{bubbles:true}));};
        c.setFocusMode(false);c.selectWorkspaceTab("scaling");c.handleRadioClick("upscaleRadio");
        input("scaleSlider",2);c.handleRadioClick("megapixelsRadio");input("megapixelsSlider",3);c.handleRadioClick("upscaleRadio");
        c.commitScalingSetting("targetResolution",900);
        const w=c.backendFallbackWidgets;
        return {scale:w.upscaleValue.value,mp:w.targetMegapixels.value,preset:w.targetResolution.value,
            factor:c.rescaleValueWidget.value,mode:c.rescaleModeWidget.value};
    },nodeId);
    assert.deepEqual(scalingState,{scale:2,mp:3,preset:900,factor:2,mode:"manual"});
    // Exercise actual modal close handlers with a deliberately delayed conversion.
    const cancelledConversions=await page.evaluate(async id=>{
        const c=window.app.graph.getNodeById(id).resolutionMaster;
        const manager=c.customValueDialogManager, original=c.requestBackendCalculation;
        const before=c.node.properties.targetResolution, observations=[];
        try {
            for(const close of ["cancel","escape","overlay"]){
                let finish;
                c.requestBackendCalculation=()=>new Promise(resolve=>{finish=resolve;});
                manager.showCustomValueDialog("resolutionValueArea",{clientX:0,clientY:0});
                const dialog=manager.customInputDialog;
                dialog.querySelector("#customValueInput").value="2";
                dialog.querySelector("#applyBtn").click();
                if(!finish)throw Error("Resolution conversion did not start");
                if(close==="cancel")dialog.querySelector("#cancelBtn").click();
                else if(close==="escape")dialog.querySelector("#customValueInput").dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}));
                else manager.customInputOverlay.dispatchEvent(new MouseEvent("mousedown",{bubbles:true}));
                const closed=!manager.inputDialogActive;
                manager.showCustomValueDialog("scaleValueArea",{clientX:0,clientY:0});
                const replacement=manager.customInputDialog;
                finish({target_resolution:720});
                await Promise.resolve();
                observations.push({closed,replacement:manager.customInputDialog===replacement&&manager.inputDialogActive,
                    unchanged:c.node.properties.targetResolution===before&&c.backendFallbackWidgets.targetResolution.value===before});
                manager.closeCustomInputDialog();
            }
            return observations;
        }finally{
            c.requestBackendCalculation=original;
            manager.closeCustomInputDialog();
        }
    },nodeId);
    assert.deepEqual(cancelledConversions,Array.from({length:3},()=>({closed:true,replacement:true,unchanged:true})));
    // Real workflow serialization/configuration, including independent format intent.
    await page.evaluate(id=>{const c=window.app.graph.getNodeById(id).resolutionMaster;c.setBaseTargetMP(2);c.toggleResolutionLock("mp");c.selectFormatRatio(13/19);c.setFocusMode(true);},nodeId);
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
    const restoredScaling=await page.evaluate(id=>{
        const c=window.app.graph.getNodeById(id).resolutionMaster;
        const p=c.node.properties,w=c.backendFallbackWidgets;
        const settings={scale:p.upscaleValue,mp:p.targetMegapixels,preset:p.targetResolution,
            factor:c.rescaleValueWidget.value,mode:c.rescaleModeWidget.value};
        return {settings,native:[w.upscaleValue.value,w.targetMegapixels.value,w.targetResolution.value],
            preview:c.calculateScalingPreview(),base:[c.widthWidget.value,c.heightWidget.value]};
    },nodeId);
    assert.deepEqual(restoredScaling.settings,scalingState);
    assert.deepEqual(restoredScaling.native,[2,3,900]);
    assert.deepEqual(restoredScaling.preview,{width:restoredScaling.base[0]*2,height:restoredScaling.base[1]*2});
    await writeFile("regression-artifacts/host/scaling-restored.json",JSON.stringify({dpr,...restoredScaling},null,2));
    await page.waitForFunction(id=>{const c=window.app.graph.getNodeById(id)?.resolutionMaster;return c?.isCompactWorkspace()&&c.isCompactWorkspace();},nodeId);
    await surface.getByRole("button",{name:"Expand workspace",exact:true}).press("Enter");
    await page.waitForFunction(id=>!!window.app.graph.getNodeById(id)?.resolutionMaster?.workspaceSurface?.root?.querySelector('[data-control="tab_resolution"]')?.getClientRects().length,nodeId);
    assert.equal(restored.customCount,1);
    // Real user history commands. Establish a normal expanded state, toggle
    // using the public action, then use ComfyUI's own keyboard commands.
    await page.evaluate(id=>{const c=window.app.graph.getNodeById(id).resolutionMaster;c.withWorkspaceChange(()=>{c.node.title="Resolution Master — history baseline";});},nodeId);
    await surface.getByRole("button",{name:"Compact workspace",exact:true}).press("Enter");
    await page.waitForFunction(id=>window.app.graph.getNodeById(id)?.resolutionMaster?.isCompactWorkspace(),nodeId);
    await page.evaluate(()=>document.activeElement?.blur());
    await page.keyboard.press("Control+z");
    await page.waitForFunction(id=>{const c=window.app.graph.getNodeById(id)?.resolutionMaster;return c&&!c.isCompactWorkspace();},nodeId,{timeout:15000});
    await page.waitForFunction(id=>!!window.app.graph.getNodeById(id)?.resolutionMaster?.workspaceSurface?.root?.querySelector('[data-control="tab_resolution"]')?.getClientRects().length,nodeId);
    await page.waitForTimeout(300);
    await page.keyboard.press("Control+y");
    await page.waitForFunction(id=>window.app.graph.getNodeById(id)?.resolutionMaster?.isCompactWorkspace(),nodeId,{timeout:15000});
    await surface.getByRole("button",{name:"Expand workspace",exact:true}).press("Enter");
    await page.waitForFunction(id=>!!window.app.graph.getNodeById(id)?.resolutionMaster?.workspaceSurface?.root?.querySelector('[data-control="tab_resolution"]')?.getClientRects().length,nodeId);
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
    // Actual host: two node-owned preset dialogs must not share form or selection state.
    const isolation=await page.evaluate(({id,secondId})=>{
        const a=window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog;
        const b=window.app.graph.getNodeById(secondId).resolutionMaster.presetManagerDialog;
        const category="NMR | isolated",name='<img src=x onerror=alert(1)> | portrait';
        const beforeA=a.manager.exportToJSON(),beforeB=b.manager.exportToJSON();
        try {
            a.manager.addPreset(category,name,768,1024);b.manager.addPreset(category,name,768,1024);
            for(const p of [a,b]){p.show();p.currentView="add";p.selectedCategory=category;p.renderDialog();}
            const fields=(p,key)=>p.container.querySelector("#"+key);
            const fill=(p,key,value)=>{const el=fields(p,key);el.value=value;el.dispatchEvent(new Event("input",{bubbles:true}));};
            fill(b,"quick-name-input","Second only");fill(b,"quick-width-input","640");fill(b,"quick-height-input","896");
            const states=[fields(a,"quick-add-button").disabled,fields(b,"quick-add-button").disabled];
            const warnings=[a.container.querySelectorAll('[data-rm-glyph="warning"]').length,b.container.querySelectorAll('[data-rm-glyph="warning"]').length];
            const literal=[a,b].every(p=>[...p.container.querySelectorAll(".resolution-master-aspect-ratio-preset-item-name")].some(el=>el.textContent===name&&!el.querySelector("img")));
            fields(b,"quick-add-button").click();
            const independent=!a.manager.presetExists(category,"Second only")&&b.manager.presetExists(category,"Second only");
            for(const p of [a,b]){p.currentView="list";p.renderDialog();}
            const key=JSON.stringify([category,name]);
            const checkbox=[...b.container.querySelectorAll("[data-preset-key]")].find(el=>el.dataset.presetKey===key);
            checkbox.click();
            const selection=b.selectedPresetsForDeletion.has(key)&&a.selectedPresetsForDeletion.size===0&&
                fields(a,"delete-selected-btn").disabled&&!fields(b,"delete-selected-btn").disabled;
            return {states,warnings,literal,independent,selection};
        } finally {
            a.hide();b.hide();a.manager.importFromJSON(beforeA,false);b.manager.importFromJSON(beforeB,false);
        }
    },{id:nodeId,secondId});
    assert.deepEqual(isolation.states,[true,false]);
    assert.deepEqual(isolation.warnings,[3,0]);
    assert.ok(isolation.literal&&isolation.independent&&isolation.selection,JSON.stringify(isolation));
    // Real dialog, actual DOM event handlers and model assertions. Synthetic
    // DragEvents give deterministic placement; do not describe as OS pointer drag.
    const presetInteractions=await page.evaluate(id=>{
        const c=window.app.graph.getNodeById(id).resolutionMaster,p=c.presetManagerDialog,m=p.manager;
        const backup=m.exportToJSON(),selected={category:c.node.properties.selectedCategory,preset:c.node.properties.selectedPreset};
        const A="NMR drag A",B="NMR drag B";
        const row=(category,name)=>[...p.container.querySelectorAll("[data-preset-name]")].find(el=>el.dataset.category===category&&el.dataset.presetName===name);
        const drag=(source,target,after=false)=>{
            if(!source||!target)throw Error("missing preset drag target");
            const dataTransfer=new DataTransfer();
            const rect=target.getBoundingClientRect(),clientY=after?rect.bottom-1:rect.top+1;
            source.dispatchEvent(new DragEvent("dragstart",{bubbles:true,cancelable:true,dataTransfer}));
            const over=new DragEvent("dragover",{bubbles:true,cancelable:true,dataTransfer,clientY});
            target.dispatchEvent(over);
            if(!over.defaultPrevented)throw Error("target did not accept drag");
            const indicator=[...target.classList].some(x=>x.startsWith("resolution-master-drag-drop-indicator"));
            target.dispatchEvent(new DragEvent("drop",{bubbles:true,cancelable:true,dataTransfer,clientY}));
            source.dispatchEvent(new DragEvent("dragend",{bubbles:true,cancelable:true,dataTransfer}));
            return indicator;
        };
        const clone=(category,name)=>row(category,name).querySelector(".resolution-master-preset-list-clone-handle");
        try{
            if(m.categoryExists(A)||m.categoryExists(B))throw Error("fixture categories exist");
            m.addPreset(A,"First",768,1024);m.addPreset(A,"Second",1024,768);m.addPreset(A,"Third",896,896);
            m.addPreset(B,"First",512,512);
            p.show();
            const reorderIndicator=drag(row(A,"First"),row(A,"Second"),true);
            const reorder=Object.keys(m.getCustomPresets()[A]).join(",")==="Second,First,Third";
            const cloneIndicator=drag(clone(A,"First"),row(A,"First"),true);
            const selfClone=Object.keys(m.getCustomPresets()[A]).join(",")==="Second,First,First (1),Third";
            const crossIndicator=drag(clone(A,"First"),row(B,"First"),false);
            const crossClone=m.presetExists(B,"First (1)")&&m.getCustomPresets()[B]["First (1)"].width===768;
            const collisionBefore=m.exportToJSON();
            const collisionIndicator=drag(row(A,"First"),row(B,"First"),false);
            const collision=m.exportToJSON()===collisionBefore;
            const moveIndicator=drag(row(A,"Third"),row(B,"First"),true);
            const move=!m.presetExists(A,"Third")&&m.presetExists(B,"Third");
            const cat=p.container.querySelector('[data-category-name="'+B+'"] .resolution-master-preset-list-category-header');
            drag(cat,p.container.querySelector(".resolution-master-preset-list-stats"));
            const categoryOrder=Object.keys(m.getCustomPresets())[0]===B;
            const sourceHeader=p.container.querySelector('[data-category-name="'+B+'"] .resolution-master-preset-list-category-header');
            const targetSection=p.container.querySelector('[data-category-name="'+A+'"]');
            drag(sourceHeader,targetSection,true);
            const order=Object.keys(m.getCustomPresets());
            const categoryForward=order.indexOf(B)===order.indexOf(A)+1;
            // Hide/unhide a real built-in via its existing action, without changing fixture data.
            const builtIn=Object.keys(m.rm.presetCategories)[0];
            p.currentView="add";p.selectedCategory=builtIn;p.renderDialog();
            const toggle=p.container.querySelector(".resolution-master-aspect-ratio-preset-action-btn.hide");
            if(!toggle)throw Error("missing built-in hide action");
            const name=toggle.parentElement.querySelector(".resolution-master-aspect-ratio-preset-item-name").textContent;
            toggle.click();
            const hidden=m.isBuiltInPresetHidden(builtIn,name);
            const unhide=[...p.container.querySelectorAll(".resolution-master-aspect-ratio-preset-action-btn.unhide")].find(el=>el.parentElement.querySelector(".resolution-master-aspect-ratio-preset-item-name").textContent===name);
            if(!unhide)throw Error("missing unhide action");
            unhide.click();
            const visible=!m.isBuiltInPresetHidden(builtIn,name);
            p.hide();p.show();
            const reopen=!p.listRenderer.presetDrag&&p.selectedPresetsForDeletion.size===0&&!!row(B,"Third");
            return {reorderIndicator,reorder,cloneIndicator,selfClone,crossIndicator,crossClone,collisionIndicator,collision,moveIndicator,move,categoryOrder,categoryForward,hidden,visible,reopen};
        } finally{
            p.hide();m.importFromJSON(backup,false);
            c.node.properties.selectedCategory=selected.category;c.node.properties.selectedPreset=selected.preset;c.requestCanvasUpdate(true);
        }
    },nodeId);
    assert.ok(Object.values(presetInteractions).every(Boolean),JSON.stringify(presetInteractions));
    await writeFile("regression-artifacts/host/preset-interactions.json",JSON.stringify({dpr,method:"real host DOM synthetic DragEvents",results:presetInteractions},null,2));
    // Browser-driven native HTML drag gesture, not dispatchEvent. Use a
    // separate disposable fixture and retain the prior collision tests.
    const pointerBackup=await page.evaluate(id=>{
        const p=window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog;
        const backup=p.manager.exportToJSON();
        if(p.manager.categoryExists("NMR pointer"))throw Error("pointer fixture already exists");
        p.manager.addPreset("NMR pointer","First",640,480);
        p.manager.addPreset("NMR pointer","Second",800,600);
        p.show();return backup;
    },nodeId);
    const pointerManager=page.locator(".resolution-master-preset-manager-dialog");
    const pointerRow=name=>pointerManager.locator('[data-category="NMR pointer"][data-preset-name="'+name+'"]');
    const pointerOrder=()=>page.evaluate(id=>Object.keys(window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog.manager.getCustomPresets()["NMR pointer"]),nodeId);
    try{
        const target=pointerRow("Second");
        const box=await target.boundingBox();
        await pointerRow("First").dragTo(target,{targetPosition:{x:Math.floor(box.width/2),y:Math.floor(box.height-3)}});
        assert.deepEqual(await pointerOrder(),["Second","First"]);
        const source=pointerRow("First"),clone=source.locator(".resolution-master-preset-list-clone-handle");
        const firstBox=await source.boundingBox();
        await clone.dragTo(source,{targetPosition:{x:Math.floor(firstBox.width/2),y:Math.floor(firstBox.height-3)}});
        assert.deepEqual(await pointerOrder(),["Second","First","First (1)"]);
        // Cancel an active drag and reopen; no stale record or selection.
        const first=await pointerRow("First").boundingBox();
        await page.mouse.move(first.x+first.width/2,first.y+first.height/2);
        await page.mouse.down();
        await page.mouse.move(first.x+first.width/2+12,first.y+first.height/2,{steps:4});
        await page.keyboard.press("Escape");await page.mouse.up();
        assert.deepEqual(await pointerOrder(),["Second","First","First (1)"]);
        await page.evaluate(id=>{
            const p=window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog;
            p.hide();p.show();if(p.listRenderer.presetDrag||p.selectedPresetsForDeletion.size)throw Error("stale reopened drag state");
        },nodeId);
        assert.deepEqual(await pointerOrder(),["Second","First","First (1)"]);
        await writeFile("regression-artifacts/host/preset-pointer-interactions.json",JSON.stringify({dpr,method:"Playwright dragTo and mouse/keyboard cancellation",reorder:true,clone:true,cancel:true,reopen:true},null,2));
    }finally{
        await page.evaluate(({id,backup})=>{
            const p=window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog;
            p.hide();if(!p.manager.importFromJSON(backup,false))throw Error("pointer fixture restore failed");
        },{id:nodeId,backup:pointerBackup});
    }
    // M08: document ownership across a pending parent import and a pending
    // editor drop. Ordinary chooser/mode roundtrips are in NMR baseline.
    const m08Backup=await page.evaluate(id=>{
        const c=window.app.graph.getNodeById(id).resolutionMaster;
        const raw=c.node.properties.customPresetsJSON;
        c.presetManagerDialog.show();return raw;
    },nodeId);
    const m08Parent=page.locator(".resolution-master-preset-manager-dialog");
    const m08Editor=page.locator(".resolution-master-json-editor-dialog");
    const m08File={ "RCR M08": { Imported: {width:1024,height:768} } };
    const m08Drop={ "RCR M08": { Dropped: {width:2048,height:1024} } };
    const modalAnswer=pattern=>page.waitForEvent("dialog").then(async dialog=>{
        assert.match(dialog.message(),pattern);await dialog.accept();
    });
    try {
        const readControl=await page.evaluateHandle(()=>{
            const original=FileReader.prototype.readAsText;
            let release;
            FileReader.prototype.readAsText=function(...args){release=()=>original.apply(this,args);};
            return {get pending(){return Boolean(release);},release(){release();},restore(){FileReader.prototype.readAsText=original;}};
        });
        let ownership;
        try {
            const chooser=page.waitForEvent("filechooser");
            await m08Parent.locator("#import-btn").click();
            await (await chooser).setFiles({name:"m08-import.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(m08File))});
            await page.waitForFunction(control=>control.pending,readControl);
            assert.equal(await m08Parent.locator("#edit-json-btn").isDisabled(),true);
            ownership=await page.evaluate(async id=>{
                const p=window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog;
                const before=p.manager.exportToJSON(),operation=p.importOperation;
                p.container.querySelector("#edit-json-btn").dispatchEvent(new MouseEvent("click",{bubbles:true}));
                await p.showJSONEditor();
                return {blocked:!p.jsonEditor.closeSession,retained:p.importOperation===operation&&!!operation,unchanged:p.manager.exportToJSON()===before};
            },nodeId);
            assert.deepEqual(ownership,{blocked:true,retained:true,unchanged:true});
            const imported=modalAnswer(/Presets imported successfully/);
            await readControl.evaluate(control=>control.release());
            await imported;
        } finally {
            await readControl.evaluate(control=>control.restore());
            await readControl.dispose();
        }
        assert.equal(await m08Parent.locator("#edit-json-btn").isEnabled(),true);
        assert.equal(await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.customPresetsManager.getCustomPresets()["RCR M08"].Imported.width,nodeId),1024);

        // Both the list renderer and Escape restoration expose a strong name
        // inside the same preset row, but use different styling classes.
        const row=m08Parent.locator('[data-category="RCR M08"][data-preset-name="Imported"]');
        const name=row.locator("strong").filter({hasText:/^Imported$/});
        const rename=row.locator('input[type="text"]');
        const renameState=()=>page.evaluate(id=>{
            const c=window.app.graph.getNodeById(id).resolutionMaster;
            return {raw:c.node.properties.customPresetsJSON,exported:c.customPresetsManager.exportToJSON()};
        },nodeId);
        const beforeRename=await renameState();
        assert.deepEqual(JSON.parse(beforeRename.raw),JSON.parse(beforeRename.exported));
        await name.dblclick();
        await rename.fill("Discarded");
        // Capture the actual cancellation state before any visibility wait or
        // fixture cleanup can obscure a failed keyboard interaction.
        const inspectRename=()=>page.evaluate(id=>{
            const c=window.app.graph.getNodeById(id).resolutionMaster;
            const container=c.presetManagerDialog.container,focused=document.activeElement;
            return {raw:c.node.properties.customPresetsJSON,exported:c.customPresetsManager.exportToJSON(),
                active:c.presetManagerDialog.isActive,focused:focused?{tag:focused.tagName,id:focused.id,
                    className:focused.getAttribute("class"),value:focused instanceof HTMLInputElement?focused.value:null}:null,
                rows:[...(container?.querySelectorAll('[data-category="RCR M08"][data-preset-name]')??[])].map(row=>({
                    name:row.dataset.presetName,html:row.outerHTML,inputValue:row.querySelector('input[type="text"]')?.value??null
                }))};
        },nodeId);
        const escapeTrace=await rename.evaluateHandle(input=>{
            const events=[];
            for(const type of ["keydown","blur"])input.addEventListener(type,event=>{
                events.push({type,key:event.key??null,value:input.value,connected:input.isConnected,focused:document.activeElement===input});
            },{capture:true});
            return events;
        });
        try {
            const before=await inspectRename();
            await rename.press("Escape");
            const after=await inspectRename();
            const evidence={dpr,before,after,events:await escapeTrace.jsonValue()};
            await writeFile("regression-artifacts/host/preset-rename-escape.json",JSON.stringify(evidence,null,2));
            console.log("M08 rename Escape",JSON.stringify(evidence));
            assert.equal(after.raw,beforeRename.raw,"Escape must not save the discarded name");
            assert.equal(after.exported,beforeRename.exported,"Escape must not change the exported document");
        } finally {await escapeTrace.dispose();}
        await name.waitFor({state:"visible"});
        assert.equal(await name.count(),1);
        assert.equal(await rename.count(),0);
        const afterEscape=await renameState();
        assert.deepEqual(afterEscape,beforeRename,"Escape must preserve the exact stored and exported document");
        assert.equal(await m08Parent.locator('[data-category="RCR M08"][data-preset-name="Discarded"]').count(),0);

        await name.dblclick();await rename.fill("Renamed");await rename.press("Enter");
        const renamedRow=m08Parent.locator('[data-category="RCR M08"][data-preset-name="Renamed"]');
        await renamedRow.locator("strong").filter({hasText:/^Renamed$/}).waitFor({state:"visible"});
        assert.equal(await renamedRow.count(),1);
        assert.equal(await row.count(),0);
        assert.equal(await renamedRow.locator('input[type="text"]').count(),0);
        assert.equal(await m08Parent.locator('[data-category="RCR M08"][data-preset-name="Discarded"]').count(),0);
        const expectedRename=JSON.parse(beforeRename.raw);
        expectedRename.customPresets["RCR M08"]=Object.fromEntries(
            Object.entries(expectedRename.customPresets["RCR M08"]).map(([key,value])=>[key==="Imported"?"Renamed":key,value]));
        const afterEnter=await renameState();
        assert.notEqual(afterEnter.raw,beforeRename.raw);
        assert.deepEqual(JSON.parse(afterEnter.raw),expectedRename);
        assert.deepEqual(JSON.parse(afterEnter.exported),expectedRename);
        const keyboardEvidence={escapePreservedBytes:afterEscape.raw===beforeRename.raw,escapePreservedExport:afterEscape.exported===beforeRename.exported,enterPersisted:true,enterExported:true};

        await m08Parent.locator("#edit-json-btn").click();
        await page.waitForFunction(id=>!!window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog.jsonEditor.editor,nodeId);
        const replacementBoundary=await page.evaluate(id=>{
            const p=window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog;
            const current=JSON.parse(p.manager.exportToJSON());
            p.importPresets();
            return {draft:p.jsonEditor.editor.get(),current,importBlocked:!p.importOperation,parentInert:p.container.inert};
        },nodeId);
        assert.deepEqual(replacementBoundary.draft,replacementBoundary.current);
        assert.equal(replacementBoundary.draft.customPresets["RCR M08"].Renamed.width,1024);
        assert.equal(replacementBoundary.importBlocked,true);
        assert.equal(replacementBoundary.parentInert,true);

        const pending=await page.evaluate(({id,fixture})=>{
            const p=window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog;
            p.jsonEditor.editor.setMode("code");
            const before=p.manager.exportToJSON(), original=FileReader.prototype.readAsText;
            let release;
            FileReader.prototype.readAsText=function(...args){release=()=>original.apply(this,args);};
            try {
                const zone=document.querySelector(".resolution-master-json-editor-container");
                const dt=new DataTransfer();
                dt.items.add(new File([JSON.stringify(fixture)],"m08-drop.json",{type:"application/json"}));
                zone.dispatchEvent(new DragEvent("drop",{bubbles:true,cancelable:true,dataTransfer:dt}));
                const apply=document.querySelector("#json-editor-apply-btn");
                if(!release)throw Error("native file drop did not reach reader");
                const disabled=apply.disabled;
                apply.dispatchEvent(new MouseEvent("click",{bubbles:true}));
                const preserved=p.manager.exportToJSON()===before&&!!p.jsonEditor.editor;
                release();
                return {disabled,preserved};
            } finally {FileReader.prototype.readAsText=original;}
        },{id:nodeId,fixture:m08Drop});
        assert.deepEqual(pending,{disabled:true,preserved:true});
        await page.waitForFunction(({id,fixture})=>{
            const p=window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog;
            return !document.querySelector("#json-editor-apply-btn")?.disabled &&
                JSON.stringify(p.jsonEditor.editor?.get())===JSON.stringify(fixture);
        },{id:nodeId,fixture:m08Drop});
        await m08Editor.locator("#json-editor-apply-btn").click();
        await m08Editor.waitFor({state:"hidden"});
        assert.equal(await m08Parent.locator("#import-btn").isEnabled(),true);
        assert.deepEqual(await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.customPresetsManager.getCustomPresets(),nodeId),m08Drop);

        // Invoke the installed host configure callback on the existing node
        // after restored properties have been assigned; not a graph reload.
        const lifecycle=await page.evaluate(async({id,secondId,fixture})=>{
            const n=window.app.graph.getNodeById(id),p=n.resolutionMaster.presetManagerDialog;
            const other=window.app.graph.getNodeById(secondId).resolutionMaster.presetManagerDialog;
            other.show();
            try {
                await p.jsonEditor.show();
                const stale=document.querySelector("#json-editor-apply-btn");
                const restored=JSON.stringify(fixture);
                n.properties.customPresetsJSON=restored;
                n.onConfigure({properties:{...n.properties}});
                stale.dispatchEvent(new MouseEvent("click",{bubbles:true}));
                return {closed:!p.isActive&&!p.jsonEditor.editor,other:other.isActive,bytes:n.properties.customPresetsJSON===restored};
            } finally {other.hide();}
        },{id:nodeId,secondId,fixture:m08File});
        assert.deepEqual(lifecycle,{closed:true,other:true,bytes:true});
        await writeFile("regression-artifacts/host/preset-dialog-lifecycle.json",JSON.stringify({dpr,ownership,replacementBoundary:{importedDraft:true,importBlocked:replacementBoundary.importBlocked,parentInert:replacementBoundary.parentInert},keyboard:true,keyboardEvidence,pending,fileDropMethod:"synthetic DOM DragEvent with native File, DataTransfer and FileReader",lifecycle,configureMethod:"installed same-node host callback"},null,2));
    } finally {
        await page.evaluate(({id,backup})=>{
            const c=window.app.graph.getNodeById(id).resolutionMaster;
            c.presetManagerDialog.hide();c.node.properties.customPresetsJSON=backup;
            c.customPresetsManager.loadCustomPresets();c.requestCanvasUpdate(true);
        },{id:nodeId,backup:m08Backup});
    }
    // Real recovery route, including export of the exact damaged bytes and
    // user-confirmed repair. A failed load is not an empty writable document.
    const damaged='{"Legacy":{"Good":{"width":640,"height":480},"Bad":{"width":0,"height":480}}}';
    const recoveryBackup=await page.evaluate(({id,damaged})=>{
        const c=window.app.graph.getNodeById(id).resolutionMaster,p=c.presetManagerDialog;
        const backup=c.node.properties.customPresetsJSON;
        c.node.properties.customPresetsJSON=damaged;p.manager.loadCustomPresets();p.show();
        return backup;
    },{id:nodeId,damaged});
    const recoveryDialog=page.locator(".resolution-master-preset-manager-dialog");
    const repairEditor=page.locator(".resolution-master-json-editor-dialog");
    const recoveryState=()=>page.evaluate(id=>{
        const c=window.app.graph.getNodeById(id).resolutionMaster,m=c.presetManagerDialog.manager;
        return {raw:c.node.properties.customPresetsJSON,exported:m.exportToJSON(),recovery:m.needsRecovery};
    },nodeId);
    try{
        await recoveryDialog.getByRole("alert").waitFor({state:"visible"});
        assert.equal(await recoveryDialog.locator("#add-preset-btn").count(),0);
        assert.equal(await recoveryDialog.locator("#delete-selected-btn").count(),0);
        assert.deepEqual(await recoveryState(),{raw:damaged,exported:damaged,recovery:true});
        const downloadPromise=page.waitForEvent("download");
        await recoveryDialog.locator("#export-btn").click();
        const download=await downloadPromise;
        assert.equal(await readFile(await download.path(),"utf8"),damaged);
        await recoveryDialog.locator("#edit-json-btn").click();
        await repairEditor.waitFor({state:"visible"});
        await page.waitForFunction(id=>!!window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog.jsonEditor.editor,nodeId);
        const repaired={Legacy:{Good:{width:640,height:480}}};
        await page.evaluate(({id,repaired})=>{
            const e=window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog.jsonEditor.editor;
            if(e.get().Legacy.Good.width!==640||e.get().Legacy.Bad.width!==0)throw Error("original data missing from recovery editor");
            e.setMode("tree");e.set(repaired);
        },{id:nodeId,repaired});
        const answer=async accept=>{
            const confirmation=page.waitForEvent("dialog").then(async dialog=>{
                assert.match(dialog.message(),/Replace the damaged preset document/);
                if(accept)await dialog.accept();else await dialog.dismiss();
            });
            await repairEditor.locator("#json-editor-apply-btn").click();await confirmation;
        };
        await answer(false);
        assert.deepEqual(await recoveryState(),{raw:damaged,exported:damaged,recovery:true});
        await answer(true);
        await repairEditor.waitFor({state:"hidden"});
        const state=await recoveryState();
        assert.equal(state.recovery,false);
        assert.deepEqual(JSON.parse(state.raw),{customPresets:repaired,hiddenBuiltInPresets:{}});
        assert.deepEqual(JSON.parse(state.exported),JSON.parse(state.raw));
        await recoveryDialog.locator("#add-preset-btn").waitFor({state:"visible"});
        await writeFile("regression-artifacts/host/preset-recovery.json",JSON.stringify({dpr,rawExport:true,readOnly:true,declinedRepairPreserved:true,explicitRepair:true},null,2));
    }finally{
        await page.evaluate(({id,backup})=>{
            const c=window.app.graph.getNodeById(id).resolutionMaster,p=c.presetManagerDialog;
            document.querySelector(".resolution-master-json-editor-close-btn")?.click();
            p.hide();c.node.properties.customPresetsJSON=backup;p.manager.loadCustomPresets();c.requestCanvasUpdate(true);
        },{id:nodeId,backup:recoveryBackup});
    }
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
    // Actual MODEL forwarding through a native subgraph. Queue its external
    // output sink using the real frontend, not a manually assembled prompt.
    const autoSubgraph=await page.evaluate(()=>{
        const app=window.app,graph=app.graph,lg=window.LiteGraph;
        const model=lg.createNode("MLIContractModel"),rm=lg.createNode("ResolutionMaster"),sink=lg.createNode("MLIContractSink");
        for(const node of [model,rm,sink]){if(!node)throw Error("Missing MLI subgraph fixture");graph.add(node);}
        const family=model.widgets.find(w=>w.name==="family");
        family.value="flux2";family.callback?.("flux2");
        const c=rm.resolutionMaster;
        if(!c.changeLatentFormat("latent_auto"))throw Error("Auto selection failed");
        model.connect(0,rm,rm.inputs.findIndex(s=>s.name==="model"));
        // A 0.1 MP, 32:1 target is feasible at the provisional 8px step,
        // but the connected Flux.2 format represents a different geometry.
        if(!c.commitResolution({kind:"area_ratio",area:100000,ratio:32}))throw Error("Auto target lost the requested range");
        const requested=c.getFormatState();
        if(requested.width!==1792||requested.height!==56||requested.targetMP!==.1)
            throw Error("Unexpected Auto requested target: "+JSON.stringify(requested));
        for(const [index,name] of ["width","height","factor","batch","latent"].entries()){
            rm.connect(index,sink,sink.inputs.findIndex(s=>s.name===name));
        }
        const result=graph.convertToSubgraph(new Set([rm]));
        const inner=result.subgraph.nodes.find(n=>n.type==="ResolutionMaster");
        if(!inner||inner.resolutionMaster.latentTypeWidget.value!=="latent_auto")throw Error("Native subgraph lost Auto");
        if(inner.resolutionMaster.getResolutionIntent().action.kind!=="area_ratio"||inner.resolutionMaster.getFormatState().targetMP!==.1)
            throw Error("Native subgraph lost requested target intent");
        return {model:model.id,sink:sink.id,host:result.node.id};
    });
    try{
        const pending=page.waitForResponse(response=>response.request().method()==="POST"&&
            new URL(response.url()).pathname.endsWith("/prompt"),{timeout:30000});
        assert.equal(await page.evaluate(async({sink})=>await window.app.queuePrompt(0,1,[String(sink)]),autoSubgraph),true);
        const response=await pending;assert.ok(response.ok());
        const prompt=response.request().postDataJSON().prompt;
        const auto=Object.values(prompt).find(n=>n.class_type==="ResolutionMaster"&&n.inputs.latent_type==="latent_auto");
        assert.ok(auto&&String(auto.inputs.model[0])===String(autoSubgraph.model),"Native subgraph must forward the actual external MODEL");
        const {prompt_id}=await response.json();
        let entry;const deadline=Date.now()+120000;
        do{
            const reply=await page.request.get("http://127.0.0.1:8188/history/"+prompt_id);
            assert.ok(reply.ok());entry=(await reply.json())[prompt_id];
            if(!entry)await page.waitForTimeout(100);
        }while(!entry&&Date.now()<deadline);
        assert.deepEqual([auto.inputs.width,auto.inputs.height],[1792,56]);
        assert.equal(entry?.status?.status_str,"error",JSON.stringify(entry?.status));
        assert.ok(entry.status.messages.some(([kind,value])=>kind==="execution_error"&&
            String(value.node_id)===Object.keys(prompt).find(id=>prompt[id]===auto)&&
            value.exception_message.includes("no feasible resolution")));
        assert.equal(entry.outputs[String(autoSubgraph.sink)],undefined);
        await writeFile("regression-artifacts/host/native-model-subgraph.json",JSON.stringify({dpr,prompt_id,prompt,status:entry.status},null,2));
    }finally{
        await page.evaluate(({host,model,sink})=>{
            const graph=window.app.graph;
            for(const id of [sink,host,model]){const n=graph.getNodeById(id);if(n)graph.remove(n);}
        },autoSubgraph);
    }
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
        return c?.isCompactWorkspace()&&c.isCompactWorkspace();
    },nested.id);
    assert.equal(await page.evaluate(id=>window.app.canvas.graph.getNodeById(id).resolutionMaster.getFormatState().targetMP,nested.id),2);
    const nestedSurface=page.locator('[data-resolution-master-workspace="true"]').filter({visible:true});
    await nestedSurface.getByRole("button",{name:"Expand workspace",exact:true}).press("Enter");
    await page.waitForFunction(id=>!!window.app.canvas.graph?.getNodeById(id)?.resolutionMaster?.workspaceSurface?.root?.querySelector('[data-control="tab_resolution"]')?.getClientRects().length,nested.id);
    console.log("Compact regression: native subgraph conversion, persistence and expansion passed.");
    await page.evaluate(()=>window.app.canvas.graph.remove(window.app.canvas.graph.nodes.find(x=>x.type==="ResolutionMaster")));
    await nestedSurface.waitFor({state:"hidden",timeout:30000});
    await page.evaluate(id=>{
        const n=window.app.graph.getNodeById(id);
        window.app.graph.remove(n);
    },nodeId);
    await surface.waitFor({state:"hidden",timeout:30000});
    const ownedErrors=errors.filter(isOwnedPageError);
    const otherErrors=errors.filter(error=>!isOwnedPageError(error));
    if(otherErrors.length)console.warn("Unattributed/non-extension host page errors:",JSON.stringify(otherErrors,null,2));
    assert.deepEqual(ownedErrors,[],"Resolution Master must not cause uncaught page errors");
    console.log("Native host: classic/Vue, keyboard, connected graph, workflow roundtrip and removal passed.");
} finally {await browser.close();}

// One focused strict oracle against the actual host's loaded font, shared
// by Classic and Vue. The regular native renderer regression above keeps
// its normal browser flags. No second ComfyUI server or full host suite.
const grayscale=await chromium.launch({headless:true,args:["--disable-lcd-text"]});
try{
    const page=await grayscale.newPage({viewport:{width:1100,height:1200},deviceScaleFactor:1,locale:"en-US"});
    const errors=[];
    page.on("pageerror",error=>errors.push({message:error.message,stack:error.stack}));
    await page.goto("http://127.0.0.1:8188",{waitUntil:"domcontentloaded"});
    await page.waitForFunction(()=>window.app?.graph&&window.LiteGraph?.registered_node_types?.ResolutionMaster,{},{timeout:120000});
    const nodeId=await page.evaluate(()=>{
        const app=window.app;
        app.graph.clear();
        const node=window.LiteGraph.createNode("ResolutionMaster");
        node.pos=[100,100];app.graph.add(node);
        return node.id;
    });
    await page.waitForFunction(id=>!!window.app.graph.getNodeById(id)?.resolutionMaster?.workspaceSurface?.root?.getClientRects().length,nodeId,{timeout:30000});
    assert.equal(await page.evaluate(()=>devicePixelRatio),1);
    const initialFont=await page.evaluate(id=>getComputedStyle(window.app.graph.getNodeById(id).resolutionMaster.workspaceSurface.root).fontFamily,nodeId);
    const dir="regression-artifacts/glyphs";
    assert.ok(fontReferences.size>0,"A real native renderer must supply the font reference");
    let index=0;
    for(const [font,loadedFaces] of fontReferences){
        const target=dir+"/native-"+(++index);
        await mkdir(target,{recursive:true});
        await page.evaluate(async({font,loadedFaces})=>{
            // The font face must be supplied by the actual pinned frontend,
            // not a synthetic local font or an assumed Inter installation.
            await document.fonts.load("400 15px "+font,"+↓↑");
            await document.fonts.ready;
            const loaded=new Set([...document.fonts].filter(f=>f.status==="loaded").map(f=>f.family));
            if(!loadedFaces.every(f=>loaded.has(f)))throw Error("Native host font faces not loaded: "+JSON.stringify({loadedFaces,actual:[...loaded]}));
        },{font,loadedFaces});
        for(const theme of ["dark","light","custom"]){
            const measured=await assertGlyphRendering({page,font,dir:target,theme});
            if(loadedFaces.length){
                assert.ok(measured.some(sample=>!sample.negativeControl&&sample.fonts?.some(f=>f.isCustomFont&&f.glyphCount>0)),
                    "A webfont observed in the native renderer must participate in the calibrated probe");
            }
        }
    }
    // The newly initialized host can use a distinct real system-font stack.
    // Only text glyphs depend on the font stack. Fixed-pixel SVG paths are
    // already calibrated in the native dark probe with the same colors.
    if(!fontReferences.has(initialFont)){
        await mkdir(dir+"/initial",{recursive:true});
        await assertGlyphRendering({page,font:initialFont,dir:dir+"/initial",theme:"dark",textOnly:true});
    }
    assert.deepEqual(errors.filter(isOwnedPageError),[],"Glyph probe must not cause owned page errors");
    console.log("STRICT_HOST_GLYPHS_PASS");
}finally{await grayscale.close();}
