// NMR visual evidence: capture the checked-out production renderer in the real host.
// This is reference evidence, not visual acceptance or a synthetic fixture.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { captureNmrGlyphs } from "./nmr-glyph-probe.mjs";
import { assertOwnedRendering } from "./nmr-rendering-contract.mjs";
import { GLYPH_ROLES } from "../../js/utils/semantic_glyphs.js";

export async function captureNmrBaseline({page,browser,nodeId,surface,renderer,setPalette,waitPaint}) {
    const dir="host-artifacts/nmr-baseline/"+renderer;
    await mkdir(dir,{recursive:true});
    const rows=[];
    const state=()=>page.evaluate(id=>{
        const n=window.app.graph.getNodeById(id),c=n.resolutionMaster,r=c.workspaceSurface.root;
        return {mode:n.properties.mode,compact:c.isCompactWorkspace(),tab:c.activeFormatTab||"resolution",
            size:[...n.size],workspace:c.getWorkspaceSize(),format:c.getFormatState(),
            zoom:window.app.canvas.ds.scale,devicePixelRatio:window.devicePixelRatio,
            font:getComputedStyle(r).fontFamily,foreground:getComputedStyle(r).color,
            renderer:window.LiteGraph.vueNodesMode?"vue":"classic"};
    },nodeId);
    const original=await state();
    const settle=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const capture=async (name,locator=surface)=>{
        await locator.waitFor({state:"visible",timeout:10000});
        // Wait for host measurement/reflow; two paint frames alone do not
        // guarantee that the rendered bounds match the host workspace size.
        let bounds=null,stable=0;
        for(let i=0;i<30&&stable<3;i++){
            await settle();
            const next=await locator.boundingBox();
            const observed=await state();
            const matchesHost=locator!==surface||next&&
                Math.abs(next.width-observed.workspace[0]*observed.zoom)<1.5&&
                Math.abs(next.height-observed.workspace[1]*observed.zoom)<1.5;
            stable=matchesHost&&next&&bounds&&Object.keys(next).every(k=>Math.abs(next[k]-bounds[k])<.1)?stable+1:0;
            bounds=next;
            if(stable<3)await page.waitForTimeout(80);
        }
        assert.equal(stable,3,"NMR reference geometry must settle: "+name);
        assert.ok(bounds?.width>0&&bounds?.height>0,"NMR reference surface must be rendered: "+name);
        const visuals=await locator.evaluate(root=>[...root.querySelectorAll("svg,img,[data-rm-glyph],button,input[type=radio],[role=status],.resolution-master-aspect-ratio-preset-custom-icon,.resolution-master-ratio-silhouette,.resolution-master-ratio-silhouette-shape")].filter(el=>el.getClientRects().length&&getComputedStyle(el).visibility!=="hidden").map(el=>{
            const style=getComputedStyle(el),b=el.getBoundingClientRect();
            const origin=root.getBoundingClientRect();
            return {tag:el.localName,role:el.dataset.rmGlyph||null,control:el.dataset.control||null,text:el.textContent,
                x:b.x-origin.x,y:b.y-origin.y,pressed:el.getAttribute("aria-pressed"),checked:el.type==="radio"?el.checked:null,disabled:el.disabled??null,
                label:el.getAttribute("aria-label"),title:el.getAttribute("title"),
                width:b.width,height:b.height,color:style.color,font:style.fontFamily,
                fontSize:style.fontSize,slotWidth:style.width,slotHeight:style.height,mask:style.maskImage};
        }));
        for(const glyph of visuals.filter(v=>v.role))assert.equal(glyph.mask,"none","Semantic glyph must not use a mask: "+glyph.role);
        await assertOwnedRendering(locator,name);
        const before=await state();
        await page.screenshot({path:dir+"/"+name+".png",animations:"disabled"});
        const after=await state(),finalBounds=await locator.boundingBox();
        assert.deepEqual(after,before,"NMR state must not change while capturing "+name);
        assert.ok(finalBounds&&Object.keys(bounds).every(k=>Math.abs(finalBounds[k]-bounds[k])<1.5),
            "NMR bounds must remain stable during capture: "+name);
        rows.push({name,bounds:finalBounds,state:after,visuals});
    };
    const control=key=>surface.locator('[data-control="'+key+'"]');
    const dropdown=page.locator(".resolution-master-searchable-dropdown").filter({visible:true});
    const manager=page.locator(".resolution-master-preset-manager-dialog");
    const editor=page.locator(".resolution-master-json-editor-dialog");
    const fixtureCategory="NMR baseline fixture";
    const fixtureName="NMR portrait";
    const setView=async (mode,compact,tab="resolution")=>{
        await page.evaluate(({id,mode,compact,tab})=>{
            const c=window.app.graph.getNodeById(id).resolutionMaster;
            c.setWorkspaceMode(mode);c.setFocusMode(compact,{record:false});c.selectWorkspaceTab(tab);
        },{id:nodeId,mode,compact,tab});
        const marker=mode==="Manual Sliders"?"widthSlider":compact?"baseMPSlider":
            {resolution:"baseMPSlider",scaling:"upscaleRadio",automation:"autoDetectToggle"}[tab];
        await control(marker).waitFor({state:"visible",timeout:10000});
        const actual=await state();
        assert.equal(actual.mode,mode);assert.equal(actual.compact,compact);
        if(mode!=="Manual Sliders"&&!compact)assert.equal(actual.tab,tab);
    };
    const closeDropdown=()=>page.evaluate(id=>{
        const c=window.app.graph.getNodeById(id).resolutionMaster;
        c.searchableDropdown.hide();c.presetManagerDialog.searchableDropdown.hide();
    },nodeId);
    const presetState=()=>page.evaluate(id=>{
        const c=window.app.graph.getNodeById(id).resolutionMaster;
        return {live:JSON.parse(c.presetManagerDialog.manager.exportToJSON()),persisted:JSON.parse(c.node.properties.customPresetsJSON||"{}")};
    },nodeId);
    const originalPresets=await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog.manager.exportToJSON(),nodeId);
    let fixtureCreated=false;
    try {
        await page.evaluate(id=>{
            const c=window.app.graph.getNodeById(id).resolutionMaster;
            const m=c.presetManagerDialog.manager;
            if(m.getCustomPresets()["NMR baseline fixture"])throw Error("NMR fixture category already exists");
            if(!m.addPreset("NMR baseline fixture","NMR portrait",768,1024))throw Error("NMR fixture creation failed");
        },nodeId);
        fixtureCreated=true;
        const customId="nmr_reference_"+renderer;
        // The pinned frontend's own colorPalette.spec.ts exercises this host
        // API. This fixture is isolated to the disposable CI host profile.
        await page.evaluate(async id=>{
            const manager=window.app.extensionManager;
            const palette={version:102,id,name:"NMR reference",colors:{node_slot:{},litegraph_base:{
                WIDGET_BGCOLOR:"#26364a",WIDGET_TEXT_COLOR:"#e8efff",WIDGET_SECONDARY_TEXT_COLOR:"#d0d9eb",
                NODE_DEFAULT_BGCOLOR:"#344157",WIDGET_OUTLINE_COLOR:"#5d738a"
            },comfy_base:{"fg-color":"#e8efff","bg-color":"#202b39","comfy-input-bg":"#26364a",
                "input-text":"#e8efff","descrip-text":"#d0d9eb","border-color":"#5d738a"}}};
            await manager.colorPalette.addCustomColorPalette(palette);
        },customId);
        await setPalette("dark");const previous=await waitPaint();
        await setPalette(customId);await waitPaint(previous.wanted);
        let priorPalette=await waitPaint();
        for(const theme of ["dark","light","custom"]){
            await setPalette(theme==="custom"?customId:theme);priorPalette=await waitPaint(priorPalette.wanted);
            await captureNmrGlyphs({page,surface,dir,theme});
            for(const mode of ["Manual","Manual Sliders","Common Resolutions","Aspect Ratios"]){
                const slug=mode.toLowerCase().replaceAll(" ","-");
                await setView(mode,true);
                await capture(theme+"-"+slug+"-compact");
                await setView(mode,false);
                await capture(theme+"-"+slug+"-expanded");
            }
            await setView("Manual",false);
            for(const tab of ["resolution","scaling","automation"]){
                await setView("Manual",false,tab);
                await capture(theme+"-tab-"+tab);
                if(tab==="scaling"){
                    const originalMode=await page.evaluate(id=>window.app.graph.getNodeById(id).properties.rescaleMode,nodeId);
                    const modes=[["manual","upscaleRadio","scaleSlider"],["megapixels","megapixelsRadio","megapixelsSlider"],["resolution","resolutionRadio","resolutionDropdown"]];
                    try{
                        for(const [mode,button,marker] of modes){
                            await control(button).click();
                            await control(marker).waitFor({state:"visible"});
                            assert.ok(await control(button).isChecked());
                            assert.equal(await surface.locator('.rm-scale-modes input[type="radio"]:checked').count(),1);
                            assert.equal(await surface.locator("[data-scale-mode]:visible").count(),1);
                            await capture(theme+"-tab-scaling-"+mode);
                        }
                    }finally{
                        await page.evaluate(({id,button})=>window.app.graph.getNodeById(id).resolutionMaster.handleRadioClick(button),
                            {id:nodeId,button:modes.find(([mode])=>mode===originalMode)?.[1]??"resolutionRadio"});
                    }
                }
            }
            await setView("Manual",false);
            const originalLock=(await state()).format.lockMode;
            assert.equal(originalLock,"none","NMR visual fixture starts unlocked");
            const mpLock=control("megapixelLockBtn");
            await mpLock.click();
            await mpLock.locator('[data-rm-glyph="lock"]').waitFor({state:"visible"});
            await capture(theme+"-locked");
            await control("widthLockBtn").click();
            for(const key of ["widthLockBtn","heightLockBtn","aspectLockBtn","megapixelLockBtn"])
                await control(key).locator('[data-rm-glyph="lock"]').waitFor({state:"visible"});
            assert.ok(await control("widthValueArea").isDisabled());
            assert.ok(await control("heightValueArea").isDisabled());
            assert.ok(await control("baseMPSlider").isDisabled());
            assert.ok(await control("swapBtn").isDisabled());
            await capture(theme+"-all-locked");
            await control("widthLockBtn").click();
            await control("widthLockBtn").locator('[data-rm-glyph="unlock"]').waitFor({state:"visible"});
            await control("heightLockBtn").click();
            await control("heightLockBtn").locator('[data-rm-glyph="unlock"]').waitFor({state:"visible"});
            assert.equal((await state()).format.lockMode,"none");
            const notice=await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.formatNotice,nodeId);
            await page.evaluate(id=>{
                const c=window.app.graph.getNodeById(id).resolutionMaster;
                c.selectFormatRatio(0);c.selectWorkspaceTab("automation");c.requestCanvasUpdate(true);
            },nodeId);
            await page.waitForFunction(id=>window.app.graph.getNodeById(id).resolutionMaster.workspaceFeedback?.short==="Target rejected",nodeId);
            assert.equal(await control("workspaceStatusBtn").getAttribute("data-warning"),"true");
            await capture(theme+"-target-rejected",surface);
            await page.evaluate(({id,notice})=>{
                const c=window.app.graph.getNodeById(id).resolutionMaster;
                c.formatNotice=notice;c.selectWorkspaceTab("resolution");c.requestCanvasUpdate(true);
            },{id:nodeId,notice});
            await control("presetDropdown").click();
            await dropdown.locator(".resolution-master-searchable-dropdown-group").filter({hasText:"Display & Video"}).waitFor({state:"visible"});
            await capture(theme+"-resolution-presets",dropdown);
            await dropdown.locator("input").fill(fixtureCategory);
            await dropdown.locator(".resolution-master-searchable-dropdown-item").filter({hasText:fixtureName}).waitFor({state:"visible"});
            assert.equal(await dropdown.locator(".resolution-master-searchable-dropdown-aspect").count(),1);
            await capture(theme+"-resolution-presets-search",dropdown);
            await closeDropdown();
            for(const width of [560,600,720]){
                await page.evaluate(({id,width})=>{
                    const n=window.app.graph.getNodeById(id);
                    n.setSize([width,n.size[1]]);n.resolutionMaster.resizeWorkspace(true);
                },{id:nodeId,width});
                await page.waitForFunction(({id,width})=>Math.abs(window.app.graph.getNodeById(id).size[0]-width)<1,{id:nodeId,width});
                await capture(theme+"-width-"+width);
            }
            await page.evaluate(({id,width})=>{
                const n=window.app.graph.getNodeById(id);
                n.setSize([width,n.size[1]]);n.resolutionMaster.resizeWorkspace(true);
            },{id:nodeId,width:original.size[0]});
            await control("formatCustomBtn").click();await capture(theme+"-custom-ratio",dropdown);await closeDropdown();
            await control("widthValueArea").click();
            const value=page.locator(".litegraph-custom-input-dialog");
            await capture(theme+"-custom-value",value);
            await value.getByRole("button",{name:"Cancel",exact:true}).click();
            await control("workspaceStatusBtn").click();
            const status=page.locator("dialog").filter({hasText:"Workspace status"});
            await capture(theme+"-status",status);
            await status.getByRole("button",{name:"Close",exact:true}).click();
            await control("menuBtn").click();await capture(theme+"-menu",dropdown);
            await dropdown.getByText("Help",{exact:true}).click();
            const helpClose=page.locator("[data-close]").filter({visible:true});
            await capture(theme+"-help",helpClose.locator("xpath=../../.."));
            await helpClose.click();
            await control("menuBtn").click();
            await dropdown.getByText("Manage presets",{exact:true}).click();
            await capture(theme+"-preset-list",manager);
            const fullPresets=await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog.manager.exportToJSON(),nodeId);
            try {
                await page.evaluate(id=>{
                    const p=window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog;
                    const entries=Object.entries(p.manager.getCustomPresets()).flatMap(([category,presets])=>Object.keys(presets).map(name=>[category,name]));
                    if(!entries.length||!p.manager.deletePresets(entries))throw Error("Could not clear populated preset fixture: "+(p.manager.lastError||"no custom presets"));
                    p.renderDialog();
                },nodeId);
                await manager.locator('[data-rm-glyph="empty"]').waitFor({state:"visible"});
                await capture(theme+"-preset-list-empty",manager);
            }finally{
                await page.evaluate(({id,backup})=>{
                    const p=window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog;
                    if(!p.manager.importFromJSON(backup,false))throw Error("restore preset fixture failed");p.renderDialog();
                },{id:nodeId,backup:fullPresets});
            }
            const select=manager.locator(".resolution-master-preset-list-checkbox").first();
            await select.check();await capture(theme+"-preset-selected",manager);await select.uncheck();
            await manager.locator(".resolution-master-preset-list-edit-btn").first().click();
            await capture(theme+"-preset-edit",manager);await manager.locator("#back-btn").click();
            await manager.locator("#add-preset-btn").click();
            await capture(theme+"-preset-add-empty",manager);
            await manager.locator("#quick-width-input").fill("32");
            await manager.locator('#width-error-msg [data-rm-glyph="warning"]').waitFor({state:"visible"});
            assert.ok(await manager.locator("#quick-add-button").isDisabled());
            await capture(theme+"-preset-invalid-width",manager);
            await manager.locator("#quick-width-input").fill("");
            await manager.locator("#category-select-btn").click();
            await capture(theme+"-category-dropdown",dropdown);
            await dropdown.getByText(fixtureCategory,{exact:true}).click();
            const silhouettes=manager.locator(".resolution-master-ratio-silhouette");
            assert.ok(await silhouettes.count()>0,"Live preset columns must contain native silhouettes");
            const geometry=await silhouettes.first().evaluate(el=>{
                const shape=el.firstElementChild,style=getComputedStyle(shape);
                return {slot:[el.offsetWidth,el.offsetHeight],ratio:parseFloat(shape.style.width)/parseFloat(shape.style.height),tag:shape.localName,outline:style.outlineStyle,mask:style.maskImage,vector:el.querySelector("svg,img")!==null};
            });
            assert.deepEqual(geometry.slot,[20,20]);
            assert.ok(Math.abs(geometry.ratio-3/4)<1e-10,"Portrait fixture silhouette must preserve ratio");
            assert.equal(geometry.tag,"span");assert.equal(geometry.outline,"solid");
            assert.equal(geometry.mask,"none");assert.equal(geometry.vector,false);
            await capture(theme+"-preset-add-ratios",manager);
            await manager.locator(".resolution-master-preset-add-rename-category-btn").click();
            const rename=page.locator(".resolution-master-rename-dialog");
            await capture(theme+"-rename-category",rename);
            await rename.locator("#renameCancelBtn").click();
            await manager.locator("#back-btn").click();
            const exported=await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog.manager.exportToJSON(),nodeId);
            const downloadEvent=page.waitForEvent("download");
            await manager.locator("#export-btn").click();
            const download=await downloadEvent;
            assert.equal(download.suggestedFilename(),"custom-presets.json");
            assert.deepEqual(JSON.parse(await readFile(await download.path(),"utf8")),JSON.parse(exported));
            const importFile=async(data,expected)=>{
                const chooserEvent=page.waitForEvent("filechooser");
                await manager.locator("#import-btn").click();
                const chooser=await chooserEvent;
                const message=page.waitForEvent("dialog").then(async dialog=>{
                    const msg=dialog.message();await dialog.accept();return msg;
                });
                await chooser.setFiles({name:"nmr-roundtrip.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(data))});
                assert.match(await message,expected);
            };
            const originalData=JSON.parse(exported);
            const modified=JSON.parse(exported);
            modified.customPresets[fixtureCategory][fixtureName].width=832;
            assert.notDeepEqual(modified,originalData);
            await importFile(modified,/imported successfully/i);
            assert.deepEqual(await presetState(),{live:modified,persisted:modified});
            const invalid=JSON.parse(JSON.stringify(modified));
            invalid.customPresets[fixtureCategory][fixtureName].width=896;
            invalid.hiddenBuiltInPresets.General="not-an-array";
            await importFile(invalid,/Error importing presets/i);
            assert.deepEqual(await presetState(),{live:modified,persisted:modified});
            await manager.locator("#edit-json-btn").click();
            await editor.waitFor({state:"visible"});
            await page.waitForFunction(id=>!!window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog.jsonEditor.editor,nodeId);
            for(const mode of ["code","tree","form","text","view","preview"]){
                const actual=await page.evaluate(({id,mode})=>{
                    const e=window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog.jsonEditor.editor;
                    e.setMode(mode);return {mode:e.getMode(),data:e.get()};
                },{id:nodeId,mode});
                assert.equal(actual.mode,mode);
                assert.deepEqual(actual.data,modified,"JSON roundtrip in "+mode);
                await capture(theme+"-json-"+mode,editor);
            }
            const editorBody=editor.locator(".resolution-master-json-editor-container");
            await editorBody.evaluate(el=>{
                const files=new DataTransfer();files.items.add(new File(["not JSON"],"nmr-invalid.txt",{type:"text/plain"}));
                el.dispatchEvent(new DragEvent("dragover",{bubbles:true,cancelable:true,dataTransfer:files}));
            });
            await capture(theme+"-json-file-drag",editor);
            await editorBody.evaluate(el=>{
                const files=new DataTransfer();files.items.add(new File(["not JSON"],"nmr-invalid.txt",{type:"text/plain"}));
                el.dispatchEvent(new DragEvent("drop",{bubbles:true,cancelable:true,dataTransfer:files}));
            });
            await editor.getByText(/Please drop a \.json file/).waitFor({state:"visible"});
            assert.equal(await editor.locator('[data-rm-glyph="error"]').count(),1);
            await capture(theme+"-json-error",editor);
            await page.evaluate(({id,invalid})=>{
                const e=window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog.jsonEditor.editor;
                e.setMode("tree");e.set(invalid);
            },{id:nodeId,invalid});
            await editor.locator("#json-editor-apply-btn").click();
            await editor.getByText(/Failed to apply changes/).waitFor({state:"visible"});
            assert.deepEqual(await presetState(),{live:modified,persisted:modified});
            // Restore via the real editor, proving Apply changes persisted data.
            await page.evaluate(({id,originalData})=>{
                const e=window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog.jsonEditor.editor;
                e.set(originalData);
            },{id:nodeId,originalData});
            await editor.locator("#json-editor-apply-btn").click();
            await editor.waitFor({state:"hidden"});
            assert.deepEqual(await presetState(),{live:originalData,persisted:originalData});
            await manager.locator(".resolution-master-preset-manager-close-btn").click();
        }
        const observed=new Set(rows.flatMap(r=>r.visuals.map(v=>v.role).filter(Boolean)));
        assert.deepEqual([...observed].sort(),[...GLYPH_ROLES].sort(),"Every registry role must have a real captured consumer");
    } finally {
        // Preserve the existing host regression state, even on a failed capture.
        await page.evaluate(({id,original,fixtureCreated,originalPresets})=>{
            const n=window.app.graph.getNodeById(id),c=n.resolutionMaster,p=c.presetManagerDialog;
            p.searchableDropdown.hide();c.searchableDropdown.hide();c.closeHelpDialog();
            c.closeWorkspaceStatus();c.customValueDialogManager.closeCustomInputDialog();
            document.querySelector(".resolution-master-json-editor-close-btn")?.click();
            p.hide();
            if(fixtureCreated&&!p.manager.importFromJSON(originalPresets,false))throw Error("restore original presets failed");
            c.setWorkspaceMode(original.mode);c.setFocusMode(original.compact,{record:false});c.selectWorkspaceTab(original.tab);
            n.setSize(original.size);c.resizeWorkspace(true);
        },{id:nodeId,original,fixtureCreated,originalPresets});
        await setPalette("dark");await waitPaint();
        await writeFile(dir+"/evidence.json",JSON.stringify({
            testedPrHead:process.env.NMR_PR_HEAD||null,
            checkoutTree:execFileSync("git",["rev-parse","HEAD^{tree}"],{encoding:"utf8"}).trim(),
            host:JSON.parse(await readFile("host-artifacts/host-environment.json","utf8")),
            captureCommit:execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),
            productionTree:execFileSync("git",["rev-parse","HEAD:js"],{encoding:"utf8"}).trim(),
            testCommit:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,
            browser:browser.version(),url:page.url(),viewport:page.viewportSize(),
            capturedAt:new Date().toISOString(),renderer,
            observedGlyphConsumers: Object.fromEntries([...new Set(rows.flatMap(r=>r.visuals.map(v=>v.role).filter(Boolean)))].sort().map(role=>[role,rows.filter(r=>r.visuals.some(v=>v.role===role)).map(r=>({capture:r.name,slots:[...new Set(r.visuals.filter(v=>v.role===role).map(v=>v.slotWidth))]}))])),
            rows
        },null,2));
    }
}
