import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { assertHostRendering } from "./host-rendering.mjs";
import { assertWorkspaceFit, assertWorkspaceGeometry, assertScalingMethodGeometry } from "./workspace-geometry.mjs";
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

const browser=await chromium.launch({headless:true});
await mkdir("regression-artifacts/host",{recursive:true});
let page;
try {
    const dpr=1;
    // Native numeric parsing uses navigator.languages and Intl.NumberFormat.
    // Pin the browser locale via Playwright, not a host/parser override.
    page=await browser.newPage({viewport:{width:1600,height:1300},deviceScaleFactor:dpr,locale:"en-US"});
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
    const createGraph=()=>page.evaluate(()=>{
        const app=window.app,lg=window.LiteGraph;
        app.graph.clear();
        const node=lg.createNode("ResolutionMaster");
        if(!node?.resolutionMaster?.workspaceSurface)throw new Error("Native workspace not registered");
        node.pos=[400,100];app.graph.add(node);
        const c=node.resolutionMaster;
        if(!c.isCompactWorkspace())throw new Error("New nodes must start in Compact mode");
        c.setDimensions(1024,768);
        node.properties.rescaleMode="megapixels";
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
    let nodeId;
    const surface=page.locator('[data-resolution-master-workspace="true"]').filter({visible:true});
    const dialog=page.locator(".litegraph-custom-input-dialog").filter({visible:true});
    const draft=dialog.locator("#customValueInput");
    const edit=async(button,value)=>{
        await button.click();
        await draft.fill(String(value));
        await dialog.locator("#applyBtn").click();
        await dialog.waitFor({state:"hidden"});
    };
    const inspect=()=>page.evaluate(id=>{
        const node=window.app.graph.getNodeById(id),c=node.resolutionMaster;
        const root=c.workspaceSurface.root,box=root.getBoundingClientRect();const controls=Object.fromEntries([...root.querySelectorAll('[data-control],[data-handle]')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden').map(e=>{const b=e.getBoundingClientRect();return [e.dataset.control||e.dataset.handle,[b.x-box.x,b.y-box.y,b.width,b.height].map(v=>Math.round(v*10)/10)];}));
        return {size:[...node.size],bounds:typeof node.getBounding==="function"?Array.from(node.getBounding()):null,workspace:c.getWorkspaceSize(),outputs:node.outputs.map(s=>s.name),
            image:node.isInputConnected(node.inputs.findIndex(s=>s.name==="input_image")),
            model:node.isInputConnected(node.inputs.findIndex(s=>s.name==="model")),
            downstream:node.isOutputConnected(0),
            controlKeys:Object.keys(controls),stableControls:Object.fromEntries(Object.entries(controls).filter(([key])=>key.startsWith("format_")||key.startsWith("formatHandle")||["swapBtn","megapixelLockBtn","aspectLockBtn","widthLockBtn","heightLockBtn","widthValueArea","heightValueArea","batchSizeValueArea","headerLatValueArea"].includes(key))),dims:[c.widthWidget.value,c.heightWidget.value],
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
        assert.equal(await surface.locator(".rm-formats [data-control=swapBtn],.rm-formats [data-control=formatCustomBtn],.rm-format-heading").count(),0);
        await assertWorkspaceGeometry(surface);
    };
    async function rendererJourney(mode){
        await page.evaluate(async enabled=>{
            const app=window.app;
            if(app.extensionManager?.setting?.set)await app.extensionManager.setting.set("Comfy.VueNodes.Enabled",enabled);
            else await app.ui.settings.setSettingValue("Comfy.VueNodes.Enabled",enabled);
        },mode);
        await page.waitForFunction(enabled=>Boolean(window.LiteGraph.vueNodesMode)===enabled,mode,{timeout:30000});
        nodeId=await createGraph();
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

        // Content changes first; the native host applies measured widget bounds
        // on its next layout pass. Synchronize on that contract, not a delay.
        const waitWorkspaceLayout=async(expected)=>page.waitForFunction(({id,expected})=>{
            const c=window.app.graph.getNodeById(id)?.resolutionMaster;
            const root=c?.workspaceSurface?.root;
            if(!root?.isConnected)return false;
            if(expected!==null&&(root.dataset.compact!==String(expected)||c.isCompactWorkspace()!==expected))return false;
            const bounds=root.getBoundingClientRect(),size=c.getWorkspaceSize(),zoom=window.app.canvas.ds.scale;
            return size[1]===root.querySelector(".rm-content").offsetHeight&&
                Math.abs(bounds.width-size[0]*zoom)<1.5&&Math.abs(bounds.height-size[1]*zoom)<1.5;
        },{id:nodeId,expected},{timeout:3000});
        const toggleView=async()=>{
            const expected=await surface.getAttribute("data-compact")==="false";
            await surface.locator('[data-control="compactToggleBtn"]').click();
            await waitWorkspaceLayout(expected);
        };
        const control=key=>surface.locator('[data-control="'+key+'"]');
        const renderer=mode?"vue":"classic";
        const capture=async name=>{
            const label="workspace-"+renderer+"-"+name;
            await surface.screenshot({path:"regression-artifacts/host/"+label+".png",animations:"disabled"});
            await assertWorkspaceFit(surface,label);
        };
        const resize=async width=>{
            const previous=await page.evaluate(({id,width})=>{
                const n=window.app.graph.getNodeById(id),root=n.resolutionMaster.workspaceSurface.root;
                const previous={outer:n.size[0],inner:root.clientWidth};
                n.setSize([width,n.size[1]]);n.updateArea();window.app.graph.setDirtyCanvas(true,true);
                return previous;
            },{id:nodeId,width});
            await page.waitForFunction(({id,width,previous})=>{
                const n=window.app.graph.getNodeById(id),c=n.resolutionMaster,root=c.workspaceSurface.root;
                return Math.abs(n.size[0]-width)<1&&
                    Math.abs((root.clientWidth-previous.inner)-(width-previous.outer))<2&&
                    c.getWorkspaceSize()[0]===root.clientWidth&&root.offsetHeight===root.querySelector(".rm-content").offsetHeight;
            },{id:nodeId,width,previous});
        };
        // Resizing the node changes only its presentation, never its output dimensions.
        const responsiveDims=(await inspect()).dims;
        const plotHeight=()=>surface.locator(".rm-plot").evaluate(el=>el.offsetHeight);
        await resize(560);
        const narrowHeight=await plotHeight();
        await assertWorkspaceGeometry(surface);
        await resize(760);
        const wideHeight=await plotHeight();
        assert.ok(wideHeight>narrowHeight&&wideHeight===380,"Responsive plot must grow within its bounded height");
        assert.deepEqual((await inspect()).dims,responsiveDims);
        await assertWorkspaceGeometry(surface);
        await resize(600);
        for(const theme of ["light","dark"]){
            if(theme==="dark"){
                await setPalette(theme);
                await waitPaint(light.wanted);
            }
            for(const width of [560,600]){
                await resize(width);
                if(theme==="dark"&&width===600)break; // Captured with link and stability checks below.
                await capture(width+"-"+theme+"-compact");
                await toggleView();
                await capture(width+"-"+theme+"-expanded");
                await toggleView();
            }
        }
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
        assert.ok(["baseMPSlider","presetDropdown","autoDetectToggle","scaleShortcut","ratioBtn"].every(key=>s.controlKeys.includes(key)));
        assert.ok(!s.controlKeys.includes("tab_scaling"));
        assert.equal(await surface.locator('[data-control="tab_resolution"],[data-panel="resolution"],[data-control^="baseMP_"]').count(),0);
        const upperGeometry=()=>surface.evaluate(root=>{
            const base=root.getBoundingClientRect(),scale=base.width/root.offsetWidth;
            return [...root.querySelectorAll(".rm-toolbar,.rm-plot,[data-frame],.rm-formats,.rm-format-row,.rm-base")].filter(el=>el.getClientRects().length).map(el=>{
                const r=el.getBoundingClientRect();return [(r.x-base.x)/scale,(r.y-base.y)/scale,r.width/scale,r.height/scale];
            });
        });
        const disclosure=label=>surface.getByRole("button",{name:label,exact:true});
        const square=surface.locator('[data-control="format_1:1"]');
        const squareBefore=await square.boundingBox();
        assert.ok(Math.abs(squareBefore.width-squareBefore.height)<=1,"Square preset must be square");
        // Disclosure is view-only: both groups are independent and keep primary order.
        for(const name of ["landscape","portrait"]){
            const more=disclosure("More "+name+" formats");
            const dims=(await inspect()).dims;
            const before=await square.boundingBox();
            await more.press("Enter");
            const less=disclosure("Less "+name+" formats");
            assert.equal(await less.getAttribute("aria-expanded"),"true");
            assert.equal(await surface.locator(".rm-format-extra:visible").count(),1);
            await waitWorkspaceLayout(null);
            await assertWorkspaceFit(surface,"additional "+name+" formats");
            const after=await square.boundingBox();
            assert.ok(["x","y","width","height"].every(key=>Math.abs(before[key]-after[key])<=1),"Square moved on disclosure");
            assert.deepEqual((await inspect()).dims,dims);
            await less.press("Enter");
            assert.equal(await surface.locator(".rm-format-extra:visible").count(),0);
            await waitWorkspaceLayout(null);
            await assertWorkspaceFit(surface,"collapsed "+name+" formats");
        }
        const compactGeometry=await upperGeometry();
        const compact=await inspect();
        await toggleView();
        await surface.getByRole("tab",{name:"Scale",exact:true}).focus();
        await surface.getByRole("tab",{name:"Scale",exact:true}).press("Enter");
        const expanded=await inspect();
        assert.ok(expanded.workspace[1]>compact.workspace[1]&&expanded.bounds[3]>compact.bounds[3]);
        assert.deepEqual(expanded.stableControls,compact.stableControls);
        const expandedGeometry=await upperGeometry();
        assert.equal(expandedGeometry.length,compactGeometry.length);
        for(const [i,box] of expandedGeometry.entries())assert.ok(box.every((value,j)=>Math.abs(value-compactGeometry[i][j])<=1),"Common workspace geometry changed: "+JSON.stringify({compactGeometry,expandedGeometry}));
        assert.deepEqual(expanded.dims,compact.dims);
        assert.ok(expanded.image&&expanded.model&&expanded.downstream);
        await checkMetricActions();
        await control("tab_automation").click();
        assert.deepEqual(await upperGeometry(),expandedGeometry);
        await control("tab_scaling").click();
        await capture("600-dark-expanded");
        await toggleView();
        assert.deepEqual((await inspect()).dims,compact.dims);
        await capture("600-dark-compact");
        if(mode){
            const state=()=>page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.getFormatState(),nodeId);
            const menu=async name=>{
                await control("menuBtn").click();
                await page.locator(".resolution-master-searchable-dropdown").filter({visible:true}).getByText(name,{exact:true}).click();
            };
            const preset=async dimensions=>{
                await control("presetDropdown").click();
                const dropdown=page.locator(".resolution-master-searchable-dropdown").filter({visible:true});
                await dropdown.locator("input").fill(dimensions);
                await dropdown.locator(".resolution-master-searchable-dropdown-item").click();
            };
            // Compact alone must support exact edits, portrait sizing, search and recovery.
            await control("baseMPValueArea").press("Enter");
            assert.equal(await draft.inputValue(),"0.786432");
            await draft.press("Enter");
            await dialog.waitFor({state:"hidden"});
            assert.ok(await control("baseMPValueArea").evaluate(el=>el===document.activeElement));
            assert.deepEqual((await inspect()).dims,compact.dims);
            await control("format_9:16").click();
            await edit(control("baseMPValueArea"),"2,0");
            const vertical=await state();
            assert.ok(vertical.width<vertical.height&&vertical.targetMP===2);
            await control("swapBtn").click();
            assert.deepEqual((await inspect()).dims,[vertical.height,vertical.width]);
            const longName="Panorama export for the large photography exhibition · "+"0123456789".repeat(12);
            await resize(560);
            const beforePresetHeight=await surface.locator(".rm-content").evaluate(el=>el.offsetHeight);
            await page.evaluate(({id,longName})=>{
                const m=window.app.graph.getNodeById(id).resolutionMaster.customPresetsManager;
                if(!m.addPreset("Print",longName,1024,665))throw Error("Failed to create size fixture");
            },{id:nodeId,longName});
            await preset("1024x665");
            await control("presetDropdown").filter({hasText:longName}).waitFor();
            assert.deepEqual((await inspect()).dims,[1024,664]);
            await capture("560-adjusted-preset");
            const presetNote=surface.locator('[data-value="presetNote"]');
            await presetNote.filter({hasText:"Preset adjusted to 8 px grid"}).waitFor();
            const noteSpace=await presetNote.evaluate(el=>el.offsetHeight+parseFloat(getComputedStyle(el.parentElement).rowGap));
            const adjustedHeight=await surface.locator(".rm-content").evaluate(el=>el.offsetHeight);
            assert.ok(Math.abs(adjustedHeight-beforePresetHeight-noteSpace)<=1,"Only the contextual adjustment note may increase Compact height");
            assert.ok((await control("presetDropdown").getAttribute("aria-description")).includes(longName));
            await control("heightValueArea").click();
            assert.equal(await draft.inputValue(),"665");
            await draft.fill("675");
            assert.match(await dialog.locator("#infoMessage").textContent(),/1024\s*×\s*672/);
            await draft.press("Escape");
            await dialog.waitFor({state:"hidden"});
            assert.ok(await control("heightValueArea").evaluate(el=>el===document.activeElement));
            await control("widthLockBtn").click();
            await preset("1920x1080");
            assert.deepEqual((await inspect()).dims,[1024,664]);
            await control("presetDropdown").filter({hasText:longName}).waitFor();
            await edit(control("ratioBtn"),"3:2");
            assert.deepEqual((await inspect()).dims,[1024,680]);
            await control("aspectLockBtn").click();
            assert.equal((await state()).lockMode,"ratio");
            await edit(control("widthValueArea"),"1200");
            assert.deepEqual((await inspect()).dims,[1200,800]);
            await menu("Freeze size");
            await control("clearLockBtn").filter({hasText:"Unfreeze"}).waitFor();
            assert.equal((await state()).lockMode,"all");
            assert.ok(await control("widthValueArea").isDisabled());
            await control("batchSizeValueArea").click();
            await draft.fill("5000");
            await draft.press("Enter");
            assert.ok(await dialog.locator("#applyBtn").isDisabled());
            assert.match(await dialog.locator("#validationMessage").textContent(),/4096/);
            await draft.fill("2");
            await draft.press("Enter");
            await control("batchSizeValueArea").filter({hasText:"2"}).waitFor();
            await control("clearLockBtn").click();
            assert.equal((await state()).lockMode,"none");
            assert.deepEqual((await inspect()).dims,[1200,800]);
            assert.equal(await surface.getAttribute("data-compact"),"true");
            await menu("Manual Sliders");
            await control("widthSlider").waitFor();
            await control("backBtn").click();
            await control("scaleShortcut").waitFor();
            await control("scaleShortcut").press("Enter");
            await control("upscaleRadio").waitFor();
            await control("upscaleRadio").click();
            await edit(control("scaleValueArea"),"2");
            await control("widthLockBtn").click();
            const scalePanel=surface.locator('[data-panel="scaling"]');
            await scalePanel.locator('[data-value="candidate"]').filter({hasText:/1200\s*×\s*1600/}).waitFor();
            assert.equal(await scalePanel.locator('[data-value="scaled-width"]').innerText(),"2400");
            assert.equal(await scalePanel.locator('[data-value="scaled-height"]').innerText(),"1600");
            await capture("scale-keep-width");
            await control("autoResizeBtn").click();
            await control("heightValueArea").filter({hasText:"1600"}).waitFor();
            assert.deepEqual((await inspect()).dims,[1200,1600]);
            await control("widthLockBtn").click();
            await control("tab_scaling").click();
            await resize(600);
            console.log("Compact edits, constraints, recovery and direct scaling passed");
            await edit(control("baseMPValueArea"),"20");
            const lock=control("megapixelLockBtn"),identity=await lock.elementHandle();
            await lock.focus();await lock.press("Space");
            // Controller commit is synchronous; the real DOM updates on the next draw.
            const waitLock=async locked=>page.waitForFunction(({id,locked})=>{
                const c=window.app.graph.getNodeById(id).resolutionMaster;
                const root=c.workspaceSurface.root;
                return c.getFormatState().lockMode===(locked?"mp":"none")&&
                    root.querySelector('[data-control="megapixelLockBtn"]').getAttribute("aria-pressed")===String(locked)&&
                    root.querySelector('[data-control="baseMPSlider"]').disabled===locked;
            },{id:nodeId,locked});
            await waitLock(true);
            assert.equal(await lock.getAttribute("aria-pressed"),"true");
            assert.ok(await identity.evaluate(el=>el.isConnected&&el===document.activeElement));
            await identity.dispose();
            assert.ok(await control("baseMPValueArea").isDisabled());
            await control("format_9:16").click();
            const portrait=await state();
            assert.equal(portrait.targetMP,20);
            await control("swapBtn").press("Enter");
            const landscape=await state();
            assert.deepEqual([landscape.width,landscape.height],[portrait.height,portrait.width]);
            assert.equal(landscape.targetMP,20);
            await lock.click();
            await waitLock(false);
            await control("baseMPSlider").press("Home");
            assert.equal((await state()).targetMP,.1);
            await control("baseMPSlider").press("End");
            assert.equal((await state()).targetMP,30);
            await control("tab_scaling").click();
            const group=surface.getByRole("radiogroup",{name:"Scaling method"});
            await group.waitFor({state:"visible"});
            await assertScalingMethodGeometry(group);
            const base=await state();
            await group.getByRole("radio",{name:"Factor",exact:true}).click();
            await group.getByRole("radio",{name:"Factor",exact:true}).press("ArrowRight");
            await control("megapixelsSlider").waitFor({state:"visible"});
            assert.ok(await group.getByRole("radio",{name:"Scale to MP",exact:true}).isChecked());
            assert.ok(await group.getByRole("radio",{name:"Scale to MP",exact:true}).evaluate(el=>el===document.activeElement));
            assert.deepEqual(await state(),base);
            await control("tab_scaling").click();
            await control("baseMPSlider").waitFor({state:"visible"});
            // The real graph canvas owns the transform; use actual hit testing.
            const zoomTo=async zoom=>{
                await page.evaluate(({id,zoom})=>{
                    const app=window.app,n=app.graph.getNodeById(id);
                    app.canvas.ds.scale=zoom;
                    app.canvas.ds.offset=[-n.pos[0]+50/zoom,-n.pos[1]+80/zoom];
                    app.graph.setDirtyCanvas(true,true);
                },{id:nodeId,zoom});
                await page.waitForFunction(({id,zoom})=>{
                    const root=window.app.graph.getNodeById(id)?.resolutionMaster?.workspaceSurface?.root;
                    return root?.isConnected&&root.offsetWidth>0&&Math.abs(root.getBoundingClientRect().width/root.offsetWidth-zoom)<.06;
                },{id:nodeId,zoom});
            };
            // Exact grid-aligned starting pairs separate pointer/focus behavior
            // from whether an arbitrary retained edge can represent an extreme ratio.
            const ratioAt=async ratio=>{
                await page.evaluate(({id,ratio})=>{
                    const c=window.app.graph.getNodeById(id).resolutionMaster;
                    const width=ratio>=1?2048:2048*ratio,height=ratio>=1?2048/ratio:2048;
                    if(c.getFormatState().lockMode!=="none"||!c.setDimensions(width,height))
                        throw Error("Cannot establish unlocked interaction fixture "+JSON.stringify({ratio,width,height,notice:c.formatNotice,state:c.getFormatState()}));
                },{id:nodeId,ratio});
                await page.waitForFunction(({id,ratio})=>{
                    const c=window.app.graph.getNodeById(id).resolutionMaster;
                    const handle=c.workspaceSurface.root.querySelector('[data-handle="formatHandleX"]');
                    return c.getFormatState().ratio===ratio&&Number(handle?.getAttribute("aria-valuenow"))===ratio;
                },{id:nodeId,ratio});
            };
            const drag=async(key,zoom,ox,oy,dx,dy,side)=>{
                const handle=surface.locator('[data-handle="'+key+'"]'),box=await handle.boundingBox();
                assert.ok(box);
                const x=box.x+box.width/2+ox*zoom,y=box.y+box.height/2+oy*zoom;
                assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest("[data-handle]")?.dataset.handle,{x,y}),key);
                await page.mouse.move(x,y);await page.mouse.down();
                try{
                    if(side)assert.equal(await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.formatDrag?.side,nodeId),side);
                    await page.mouse.move(x+dx*zoom,y+dy*zoom,{steps:4});
                }
                finally{await page.mouse.up();}
                assert.equal(await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.formatDrag,nodeId),null);
                return (await state()).ratio;
            };
            const ratios=[];
            for(const zoom of [.5,1,2]){
                await zoomTo(zoom);await ratioAt(1);
                await assertWorkspaceGeometry(surface);
                ratios.push(await drag("formatHandleX",zoom,0,0,20,0));
            }
            assert.ok(ratios.every(r=>r>1&&Math.abs(r/ratios[0]-1)<.015));
            await zoomTo(1);
            for(const [ratio,key,ox,oy,dx,dy] of [[1/32,"formatHandleX",-9,0,20,0],[32,"formatHandleY",0,9,0,-20]]){
                await ratioAt(ratio);
                await assertWorkspaceGeometry(surface);
                const changed=await drag(key,1,ox,oy,dx,dy,ratio<1?1:-1);
                assert.ok(ratio<1?changed>ratio:changed<ratio);
            }
            await ratioAt(1);
            await surface.locator('[data-handle="formatHandleX"]').press("ArrowRight");
            assert.ok((await state()).ratio>1);
            // Retain a focused secondary handle when opposite hit targets overlap.
            for(const [secondary,primary,ratio] of [
                ["formatHandleLeft","formatHandleX",1/32],["formatHandleBottom","formatHandleY",32]
            ]){
                await ratioAt(1);
                const active=surface.locator('[data-handle="'+secondary+'"]');
                await active.focus();
                await ratioAt(ratio);
                // The same DOM update that paints the ratio must retain the focused side.
                assert.ok(await active.isVisible());
                assert.ok(await active.evaluate(el=>el===el.ownerDocument.activeElement));
                assert.equal(await surface.locator('[data-handle="'+primary+'"]').isVisible(),false);
                await assertWorkspaceGeometry(surface);
                await active.blur();
            }
            await page.evaluate(id=>{
                const app=window.app,c=app.graph.getNodeById(id).resolutionMaster;
                c.setDimensions(1024,768);app.canvas.ds.scale=.85;app.canvas.ds.offset=[0,0];app.graph.setDirtyCanvas(true,true);
            },nodeId);
            console.log("Native pointer, keyboard, focus and zoom passed");
        }

        if(!mode)await toggleView();
        if(mode)await assertHostRendering({page,nodeId,surface,setPalette,waitPaint});
        console.log("Native host workspace:",mode?"Vue":"Classic");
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
                const same=await commit("64.0");
                assert.equal(same.width,64);
                assert.equal(same.origin,"frontend-automated");
                assert.deepEqual(same.events,[]);
                assert.deepEqual(same.raw,[128,128]);
                const canceled=await commit("192",true);
                assert.equal(canceled.width,64);
                assert.equal(canceled.origin,"frontend-automated");
                assert.deepEqual(canceled.events,[]);
                const changed=await commit("128");
                assert.equal(changed.width,128,"positive control must reach native widget");
                assert.ok(changed.events.length>0,"positive control must observe a native notification");
                assert.equal(changed.origin,"frontend");
                assert.deepEqual(changed.raw,[128,128]);
                console.log("Native numeric commit:",mode?"Vue":"Classic");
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
                for(const [latent,step] of [["latent_4x8",8],["latent_128x16",16],["latent_4x8",8]]){
                    assert.equal(await nativeGrid(latent),step);
                    const before=await read(),after=await increment();
                    assert.equal(after.width-before.width,step,"native arrow must use selected latent divisor");
                    assert.equal(after.width%step,0);
                }
                for(const [latent,raw,expected] of [["latent_4x8",137,136],["latent_128x16",153,160]]){
                    await nativeGrid(latent);
                    const after=await commit(String(raw));
                    assert.equal(after.width,expected);
                    const intent=await nativeCommitProbe.evaluate(p=>JSON.parse(p.n.resolutionMaster.resolutionIntentWidget.value));
                    assert.equal(intent.action.kind,"width");assert.equal(intent.action.value,raw);
                }

            }catch(error){
                await page.screenshot({path:"regression-artifacts/host/native-numeric-commit-"+(mode?"vue":"classic")+"-failure.png"});
                throw error;
            }finally{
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
    }
    async function sourceJourney(){
        await page.evaluate(()=>window.app.graph.clear());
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
        // Independently prepare the source graph.
        const coreFirst=await page.evaluate(async ()=>{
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
            for(const [w,h] of [[88,56],[96,64],[2048,1152]]){
                const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;
                const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
                const form=new FormData();form.append("image",blob,"rtc-core-"+w+".png");
                form.append("type","input");form.append("overwrite","true");
                const response=await fetch("/upload/image",{method:"POST",body:form});
                if(!response.ok)throw Error("Core-first fixture upload failed");
                const item=await response.json();names.push(item.subfolder?item.subfolder+"/"+item.name:item.name);
            }
            const outputCanvas=document.createElement("canvas");outputCanvas.width=144;outputCanvas.height=88;
            const outputBlob=await new Promise(resolve=>outputCanvas.toBlob(resolve,"image/png"));
            const outputForm=new FormData();outputForm.append("image",outputBlob,"rtc-output.png");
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
        });
        try{
            await page.waitForFunction(({source,rm,names})=>{
                const n=window.app.graph.getNodeById(source),c=window.app.graph.getNodeById(rm).resolutionMaster;
                return n.widgets.find(w=>w.name==="image").value===names[0]&&
                    c.detectedDimensions?.width===88&&c.node.properties.autoDetectSource==="frontend";
            },coreFirst,{timeout:30000});
            const control=key=>surface.locator('[data-control="'+key+'"]');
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
                    return c.widthWidget.value===88&&c.heightWidget.value===56&&c.node.properties.autoDetectSource==="frontend";
                },coreFirst,{timeout:30000});
                // Configure future steps without resizing the current selection.
                await control("compactToggleBtn").click();
                await control("tab_automation").click();
                await control("detectedInfo").waitFor();
                await control("autoFitCheckbox").check();
                await control("autoResizeCheckbox").check();
                await control("compactToggleBtn").click();
                await control("stepsBtn").filter({hasText:/Fit.*Scale/}).waitFor();
                await queueLatent(coreFirst,[80,48],"frontend",[88,56],undefined,{id:modelId});
                await surface.locator('[data-value="runSummary"]').filter({hasText:/Run size 80 × 48 · 16 px grid/}).waitFor();
                assert.equal(await control("widthValueArea").textContent(),"88");
                await surface.screenshot({path:"regression-artifacts/host/workspace-rules-run.png",animations:"disabled"});
                await assertWorkspaceFit(surface,"active steps and different native size");
            }finally{
                await page.evaluate(({rm,modelId})=>{
                    const app=window.app,n=app.graph.getNodeById(rm);
                    n.disconnectInput(n.inputs.findIndex(s=>s.name==="model"));
                    n.resolutionMaster.changeLatentFormat("latent_4x8");
                    const model=app.graph.getNodeById(modelId);if(model)app.graph.remove(model);
                },{rm:coreFirst.rm,modelId});
            }
            await control("stepsBtn").click();
            const runSteps=async()=>{
                await control("runStepsBtn").click();
                await page.waitForFunction(({rm})=>{
                    const c=window.app.graph.getNodeById(rm).resolutionMaster;
                    return c.getAutoDetectLiveStatus().code==="live"&&c.node.properties.autoDetectSource==="frontend-automated";
                },coreFirst);
                return page.evaluate(({rm})=>window.app.graph.getNodeById(rm).resolutionMaster.getResolutionIntent(),coreFirst);
            };
            const first=await runSteps();
            assert.deepEqual(first.action.steps.map(step=>step.kind),["detect","preset","resize"]);
            assert.deepEqual(await runSteps(),first,"Run steps now must preserve the original base on repeat");
            await surface.screenshot({path:"regression-artifacts/host/workspace-image.png",animations:"disabled"});
            await assertWorkspaceFit(surface,"image actions");
            await control("detectedInfo").click();
            await page.waitForFunction(({rm})=>{
                const c=window.app.graph.getNodeById(rm).resolutionMaster,p=c.node.properties;
                return c.widthWidget.value===88&&c.heightWidget.value===56&&p.autoDetectSource==="frontend"&&p.autoResizeOnChange&&p.autoFitOnChange;
            },coreFirst);
            await queueLatent(coreFirst,[88,56],"frontend",[88,56]);
            await control("autoDetectToggle").click();
            await control("stepsBtn").filter({hasText:/Paused/}).waitFor();
            assert.ok(await control("runStepsBtn").isDisabled());
            await control("autoFitCheckbox").uncheck();
            await control("autoResizeCheckbox").uncheck();
            await page.evaluate(({source,names})=>{
                const n=window.app.graph.getNodeById(source),w=n.widgets.find(w=>w.name==="image");
                w.value=names[1];w.callback?.(names[1]);window.app.graph.setDirtyCanvas(true,true);
            },coreFirst);
            await control("autoDetectToggle").click();
            await page.waitForFunction(({rm})=>{
                const c=window.app.graph.getNodeById(rm).resolutionMaster;
                return c.detectedDimensions?.width===96&&c.widthWidget.value===96&&c.node.properties.autoDetectSource==="frontend";
            },coreFirst,{timeout:30000});
            // A real native file selection must work without the preview image.
            const viewRoute=url=>url.pathname.endsWith("/view");
            const blockPreview=route=>new URL(route.request().url()).searchParams.get("filename")===coreFirst.names[2]?route.abort():route.continue();
            await page.route(viewRoute,blockPreview);
            try{
                await page.evaluate(({source,names})=>{
                    const n=window.app.graph.getNodeById(source),w=n.widgets.find(w=>w.name==="image");
                    w.value=names[2];w.callback?.(names[2]);window.app.graph.setDirtyCanvas(true,true);
                },coreFirst);
                await page.waitForFunction(({rm})=>{
                    const c=window.app.graph.getNodeById(rm).resolutionMaster;
                    return c.widthWidget.value===2048&&c.heightWidget.value===1152&&c.node.properties.autoDetectSource==="frontend";
                },coreFirst,{timeout:30000});
                assert.ok(metadataRequests.some(r=>r.selection===coreFirst.names[2]));
            }finally{await page.unroute(viewRoute,blockPreview);}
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
            await queueLatent(coreFirst,[144,88],"frontend",[144,88]);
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
                await queueLatent(coreFirst,[112,72],"backend",[0,0]);
                const editor=await page.evaluate(({rm})=>{
                    const c=window.app.graph.getNodeById(rm).resolutionMaster;
                    return [c.widthWidget.value,c.heightWidget.value,c.getAutoDetectLiveStatus().code];
                },coreFirst);
                assert.deepEqual(editor,[512,384,"waiting"]);
                await control("workspaceStatusBtn").filter({hasText:/Run to read image size/}).waitFor();
                assert.doesNotMatch(await surface.innerText(),/Run size/);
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
                await queueLatent(coreFirst,[96,176],"frontend",[96,176],{id:gallery,values:{selected_image:"same.jpg",source_folder:rootA}});
                assert.deepEqual(await select("same.jpg",rootB),{selected_image:"same.jpg",source_folder:rootB});
                await waitSize(176,96);
                assert.deepEqual(await select("",rootB),{selected_image:"",source_folder:rootB});
                await page.waitForFunction(({rm})=>window.app.graph.getNodeById(rm).properties.autoDetectSource==="frontend-empty",coreFirst,{timeout:30000});
                await queueLatent(coreFirst,[176,96],"frontend-empty",[0,0],{id:gallery,values:{selected_image:"",source_folder:rootB}});
                await select("same.jpg","__ALL__");await waitUnknown();
                // LayerForge's real canvas export is the geometry oracle.
                const layer=await add("LayerForgeNode");
                await page.waitForFunction(id=>!!window.app.graph.getNodeById(id)?.canvasWidget?.canvas?.canvasLayers,layer,{timeout:30000});
                await connect(layer);
                for(const [width,height] of [[123.9,91.9]]){
                    const png=await page.evaluate(async({layer,width,height})=>{
                        const canvas=window.app.graph.getNodeById(layer).canvasWidget.canvas;
                        canvas.outputAreaBounds={...canvas.outputAreaBounds,width,height};
                        const blob=await canvas.canvasLayers.getFlattenedCanvasAsBlob();
                        if(!blob)throw Error("LayerForge export unavailable");
                        const bitmap=await createImageBitmap(blob);
                        const size=[bitmap.width,bitmap.height];bitmap.close();return size;
                    },{layer,width,height});
                    assert.deepEqual(png,[Math.trunc(width),Math.trunc(height)]);
                    await waitSize(...png);
                }
                console.log("Native source adapters and IMAGE tensor fallback passed");
            }finally{
                await page.evaluate(ids=>{for(const id of ids){const n=window.app.graph.getNodeById(id);if(n)window.app.graph.remove(n);}},extra);
            }
        }finally{
            page.off("request",recordMetadata);
            await page.evaluate(({source,outputSource,rm,sink})=>{for(const id of [sink,rm,source,outputSource]){const n=window.app.graph.getNodeById(id);if(n)window.app.graph.remove(n);}},coreFirst);
        }
    }
    async function automationJourney(){
        await page.evaluate(()=>window.app.graph.clear());
        {
            const selectedCases=[
                {name:"blocked-replay",latent:"latent_auto",family:"flux2",raw:[8,8],scale:2,editor:[16,16],backend:[1024,1024],origin:"frontend-automated"},
                {name:"auto-quarter",latent:"latent_auto",family:"flux2",raw:[64,48],scale:.25,editor:[16,8],backend:[16,16],origin:"frontend-automated"},
                {name:"raw-scaled-intent",latent:"latent_auto",family:"flux2",raw:[1000,664],scale:.5,editor:[496,328],backend:[496,336],origin:"frontend-automated"}
            ];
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
                    if(test.name==="blocked-replay"&&(!c.setDimensions(1024,1024)||!c.toggleResolutionLock("ratio")))
                        throw Error("Cannot configure the locked replay fixture");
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
                    if(test.name==="blocked-replay")assert.deepEqual(entry.outputs[String(fixture.rm)].resolution_master_latent[0].skipped,["Detect"]);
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
                    assert.deepEqual([inputs.width,inputs.height],test.editor);
                    assert.deepEqual([inputs.auto_detect_width,inputs.auto_detect_height],test.raw);
                    assert.equal(inputs.auto_detect_source,test.origin??"frontend");
                    assert.equal(inputs.latent_type,test.latent);
                    assert.equal(inputs.auto_resize_on_change,test.scale!==null);
                    assert.equal(inputs.upscale_value,test.scale??1);
                    assert.equal(inputs.rescale_mode,"manual");
                     if(test.name==="raw-scaled-intent"){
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
                        await edit([16,8]);await waitObserved([16,8],"frontend");
                        const exact=await serialize(),exactInputs=exact.output[String(fixture.rm)].inputs;
                        assert.deepEqual([exactInputs.width,exactInputs.height],[16,8]);
                        assert.equal(exactInputs.auto_detect_source,"frontend");
                        assert.deepEqual(JSON.parse(exactInputs.resolution_intent).action,{kind:"pair",width:16,height:8});
                        await submit("intentional-same-size",exact.output,[16,16]);
                        await edit([48,32]);await waitObserved([48,32],"frontend");
                        const explicit=await serialize();
                        await submit("intentional-edit",explicit.output,[48,32]);
                        await page.evaluate(rm=>{
                            const n=window.app.graph.getNodeById(rm);
                            n.configure(JSON.parse(JSON.stringify(n.serialize())));
                        },fixture.rm);
                        await waitObserved([48,32],"frontend");
                         const restored=await serialize();
                        assert.equal(restored.output[String(fixture.rm)].inputs.auto_detect_source,"frontend");
                    }
                }finally{
                    await page.evaluate(fixture=>{
                        const g=window.app.graph;
                        for(const id of [fixture.sink,fixture.rm,fixture.model,fixture.source]){
                            const n=g.getNodeById(id);if(n)g.remove(n);
                        }
                    },fixture);
                }
            }
            console.log("Native automation intent and execution passed");
        }
    }
    await rendererJourney(false);
    await rendererJourney(true);
    await sourceJourney();
    await automationJourney();
    // Native scaling, persistence and history have a fresh graph.
    nodeId=await createGraph();
    await surface.waitFor({state:"visible"});
    await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.setFocusMode(false),nodeId);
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
    const osrEdit=(key,value)=>edit(osrControl(key),value);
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
        assert.equal(await osrRoot.locator('[data-value="factor-width"]').count(),1);
        assert.match(await osrRoot.locator('[data-value="output"]').textContent(),/0\.014×/);
        await osrEdit("scaleValueArea","/2");
        await osrControl("megapixelsRadio").click();
        await osrEdit("megapixelsValueArea",.004);
        await page.waitForFunction(id=>window.app.graph.getNodeById(id).properties.targetMegapixels===.004,osrNode.id);
        await osrControl("megapixelsValueArea").filter({hasText:/^0\.004 MP$/}).waitFor({state:"visible"});
        const tinyMP=await osrState();
        assert.equal(tinyMP.mp,.004);
        assert.equal(tinyMP.native[1],.004);
        assert.ok(Math.abs(tinyMP.factor-Math.sqrt(4000/(1920*1080)))<1e-12);
        await osrEdit("megapixelsValueArea",.5184);
        // Legacy equivalent mode is migrated to the same pixel budget.
        await page.evaluate(id=>{
            const c=window.app.graph.getNodeById(id).resolutionMaster;
            c.backendFallbackWidgets.targetResolution.value=540;
            c.rescaleModeWidget.value="resolution";
            c.restoreWidgetState();c.updateRescaleValue();
        },osrNode.id);
        assert.equal((await osrState()).mode,"megapixels");
        assert.equal(await osrControl("resolutionRadio").count(),0);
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
        for(const [button,mode] of [["megapixelsRadio","megapixels"],["upscaleRadio","manual"]]){
            await osrSetBase(1920,1080);
            await osrControl(button).click();
            const before=await osrState();
            assert.equal(before.mode,mode);
            assert.deepEqual(before.estimate,{width:960,height:540});
            assert.equal(before.factor,.5);
            await osrRoot.locator('[data-value="scaled-width"]').filter({hasText:"960"}).waitFor();
            assert.equal(await osrRoot.locator('[data-value="scaled-height"]').innerText(),"540");
            await assertWorkspaceFit(osrRoot,"scale-"+mode);
            await osrControl("autoResizeBtn").click();
            await osrWaitBase(960,536);
            const after=await osrState();
            assert.ok(Math.abs(after.factor-(mode==="manual"?.5:Math.sqrt(518400/(960*536))))<1e-12);
            assert.deepEqual(after.estimate,mode==="manual"?{width:480,height:268}:{width:964,height:538});
            assert.deepEqual(after.native,before.native);
        }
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
    await page.waitForFunction(id=>{const c=window.app.graph.getNodeById(id)?.resolutionMaster;return c?.isCompactWorkspace()&&c.isCompactWorkspace();},nodeId);
    await surface.getByRole("button",{name:"Expand workspace",exact:true}).press("Enter");
    await page.waitForFunction(id=>!!window.app.graph.getNodeById(id)?.resolutionMaster?.workspaceSurface?.root?.querySelector('[data-control="tab_scaling"]')?.getClientRects().length,nodeId);
    assert.equal(restored.customCount,1);
    // Real user history commands. Establish a normal expanded state, toggle
    // using the public action, then use ComfyUI's own keyboard commands.
    await page.evaluate(id=>{const c=window.app.graph.getNodeById(id).resolutionMaster;c.withWorkspaceChange(()=>{c.node.title="Resolution Master — history baseline";});},nodeId);
    await surface.getByRole("button",{name:"Compact workspace",exact:true}).press("Enter");
    await page.waitForFunction(id=>window.app.graph.getNodeById(id)?.resolutionMaster?.isCompactWorkspace(),nodeId);
    await page.evaluate(()=>document.activeElement?.blur());
    await page.keyboard.press("Control+z");
    await page.waitForFunction(id=>{const c=window.app.graph.getNodeById(id)?.resolutionMaster;return c&&!c.isCompactWorkspace();},nodeId,{timeout:15000});
    await page.waitForFunction(id=>!!window.app.graph.getNodeById(id)?.resolutionMaster?.workspaceSurface?.root?.querySelector('[data-control="tab_scaling"]')?.getClientRects().length,nodeId);
    await page.waitForTimeout(300);
    await page.keyboard.press("Control+y");
    await page.waitForFunction(id=>window.app.graph.getNodeById(id)?.resolutionMaster?.isCompactWorkspace(),nodeId,{timeout:15000});
    await surface.getByRole("button",{name:"Expand workspace",exact:true}).press("Enter");
    await page.waitForFunction(id=>!!window.app.graph.getNodeById(id)?.resolutionMaster?.workspaceSurface?.root?.querySelector('[data-control="tab_scaling"]')?.getClientRects().length,nodeId);
    assert.equal(await page.evaluate(id=>window.app.graph.getNodeById(id).title,nodeId),"Resolution Master — history baseline");
    // Round-trip complete requests, including a nominal width that differs
    // from the grid preview. Keep focus inside the workspace for shortcuts.
    const historyControl=key=>surface.locator('[data-control="'+key+'"]');
    const snapshot=()=>page.evaluate(id=>{
        const c=window.app.graph.getNodeById(id).resolutionMaster;
        return {intent:c.getResolutionIntent(),size:c.currentResolution(),factor:c.rescaleValueWidget.value};
    },nodeId);
    const history=async(key,expected)=>{
        await historyControl("heightValueArea").press("Control+"+key);
        await page.waitForFunction(({id,expected})=>{
            const c=window.app.graph.getNodeById(id)?.resolutionMaster;
            const root=c?.workspaceSurface?.root;
            return root?.isConnected&&JSON.stringify(c.getResolutionIntent())===JSON.stringify(expected.intent)&&
                ["width","height"].every((axis,i)=>root.querySelector('[data-control="'+axis+'ValueArea"]').textContent===String(expected.size[i]));
        },{id:nodeId,expected},{timeout:15000});
        assert.deepEqual(await snapshot(),expected);
    };
    const locked=await snapshot();
    await historyControl("megapixelLockBtn").click();
    const free=await snapshot();
    assert.equal(free.intent.lock,"none");
    assert.deepEqual(free.size,locked.size);
    await edit(historyControl("widthValueArea"),1003);
    const edited=await snapshot();
    assert.equal(edited.intent.action.value,1003);
    assert.equal(edited.size[0],1000);
    // Neither unchanged Apply nor cancellation may consume the next undo.
    await edit(historyControl("widthValueArea"),1003);
    await historyControl("widthValueArea").click();
    await draft.fill("1920");
    await draft.press("Escape");
    await dialog.waitFor({state:"hidden"});
    await history("z",free);
    await history("z",locked);
    await history("y",free);
    await history("y",edited);
    await historyControl("scaleShortcut").click();
    await historyControl("autoResizeBtn").click();
    await historyControl("widthValueArea").filter({hasText:/^2000$/}).waitFor();
    const applied=await snapshot();
    assert.deepEqual(applied.size,edited.size.map(n=>n*2));
    assert.equal(applied.factor,2);
    await history("z",edited);
    await history("y",applied);
    console.log("Native undo/redo passed for views, lock, unchanged/cancelled edits, nominal width and Apply to base.");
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
        const category="Independent presets",name='<img src=x onerror=alert(1)> | portrait';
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
    // Browser-driven native HTML drag gesture, not dispatchEvent. Use a
    // separate disposable fixture and retain the prior collision tests.
    const pointerBackup=await page.evaluate(id=>{
        const p=window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog;
        const backup=p.manager.exportToJSON();
        if(p.manager.categoryExists("Reorder presets"))throw Error("pointer fixture already exists");
        p.manager.addPreset("Reorder presets","First",640,480);
        p.manager.addPreset("Reorder presets","Second",800,600);
        p.show();return backup;
    },nodeId);
    const pointerManager=page.locator(".resolution-master-preset-manager-dialog");
    const pointerRow=name=>pointerManager.locator('[data-category="Reorder presets"][data-preset-name="'+name+'"]');
    const pointerOrder=()=>page.evaluate(id=>Object.keys(window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog.manager.getCustomPresets()["Reorder presets"]),nodeId);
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
    }finally{
        await page.evaluate(({id,backup})=>{
            const p=window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog;
            p.hide();if(!p.manager.importFromJSON(backup,false))throw Error("pointer fixture restore failed");
        },{id:nodeId,backup:pointerBackup});
    }
    // Native preset import and inline rename, including Escape cancellation.
    const importBackup=await page.evaluate(id=>{
        const c=window.app.graph.getNodeById(id).resolutionMaster;
        const raw=c.node.properties.customPresetsJSON;
        c.presetManagerDialog.show();return raw;
    },nodeId);
    const importManager=page.locator(".resolution-master-preset-manager-dialog");
    const importData={ "Imported presets": { Imported: {width:1024,height:768} } };
    const modalAnswer=pattern=>page.waitForEvent("dialog").then(async dialog=>{
        assert.match(dialog.message(),pattern);await dialog.accept();
    });
    try {
        const chooser=page.waitForEvent("filechooser");
        const imported=modalAnswer(/Presets imported successfully/);
        await importManager.locator("#import-btn").click();
        await (await chooser).setFiles({name:"preset-import.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(importData))});
        await imported;
        assert.equal(await importManager.locator("#edit-json-btn").isEnabled(),true);
        assert.equal(await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.customPresetsManager.getCustomPresets()["Imported presets"].Imported.width,nodeId),1024);

        // Both the list renderer and Escape restoration expose a strong name
        // inside the same preset row, but use different styling classes.
        const row=importManager.locator('[data-category="Imported presets"][data-preset-name="Imported"]');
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
        await rename.press("Escape");
        await name.waitFor({state:"visible"});
        assert.equal(await name.count(),1);
        assert.equal(await rename.count(),0);
        const afterEscape=await renameState();
        assert.deepEqual(afterEscape,beforeRename,"Escape must preserve the exact stored and exported document");
        assert.equal(await importManager.locator('[data-category="Imported presets"][data-preset-name="Discarded"]').count(),0);

        await name.dblclick();await rename.fill("Renamed");await rename.press("Enter");
        const renamedRow=importManager.locator('[data-category="Imported presets"][data-preset-name="Renamed"]');
        await renamedRow.locator("strong").filter({hasText:/^Renamed$/}).waitFor({state:"visible"});
        assert.equal(await renamedRow.count(),1);
        assert.equal(await row.count(),0);
        assert.equal(await renamedRow.locator('input[type="text"]').count(),0);
        assert.equal(await importManager.locator('[data-category="Imported presets"][data-preset-name="Discarded"]').count(),0);
        const expectedRename=JSON.parse(beforeRename.raw);
        expectedRename.customPresets["Imported presets"]=Object.fromEntries(
            Object.entries(expectedRename.customPresets["Imported presets"]).map(([key,value])=>[key==="Imported"?"Renamed":key,value]));
        const afterEnter=await renameState();
        assert.notEqual(afterEnter.raw,beforeRename.raw);
        assert.deepEqual(JSON.parse(afterEnter.raw),expectedRename);
        assert.deepEqual(JSON.parse(afterEnter.exported),expectedRename);
    } finally {
        await page.evaluate(({id,backup})=>{
            const c=window.app.graph.getNodeById(id).resolutionMaster;
            c.presetManagerDialog.hide();c.node.properties.customPresetsJSON=backup;
            c.customPresetsManager.loadCustomPresets();c.requestCanvasUpdate(true);
        },{id:nodeId,backup:importBackup});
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
    await page.waitForFunction(id=>!!window.app.canvas.graph?.getNodeById(id)?.resolutionMaster?.workspaceSurface?.root?.querySelector('[data-control="tab_scaling"]')?.getClientRects().length,nested.id);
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
} catch(error) {
    if(page&&!page.isClosed())await page.screenshot({path:"regression-artifacts/host/browser-failure.png"})
        .catch(captureError=>console.warn("Could not capture browser failure:",captureError.message));
    throw error;
} finally {await browser.close();}


