// Assert the checked-out production renderer in the actual native host.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { assertOwnedRendering } from "./rendering-contract.mjs";
import { GLYPH_ROLES } from "../../js/utils/semantic_glyphs.js";

export async function assertHostRendering({page,nodeId,surface,renderer,setPalette,waitPaint}) {
    const dir="regression-artifacts/host/rendering/"+renderer;
    await mkdir(dir,{recursive:true});
    const rows=[];
    let fontReference;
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
    const checkRendering=async (name,locator=surface)=>{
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
        const roles=await locator.evaluate(root=>[...root.querySelectorAll("[data-rm-glyph]")].filter(el=>el.getClientRects().length&&getComputedStyle(el).visibility!=="hidden").map(el=>el.dataset.rmGlyph));
        await assertOwnedRendering(locator,name);
        const before=await state();
        await settle();
        const after=await state(),finalBounds=await locator.boundingBox();
        assert.deepEqual(after,before,"NMR state must not change while checking "+name);
        assert.ok(finalBounds&&Object.keys(bounds).every(k=>Math.abs(finalBounds[k]-bounds[k])<1.5),
            "NMR bounds must remain stable during rendering check: "+name);
        rows.push({name,roles:[...new Set(roles)].sort()});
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
        await setPalette("dark");let priorPalette=await waitPaint();
        // Exercise theme-specific host paint without repeating theme-independent
        // dialog, data and layout interactions for each palette.
        for(const theme of ["light","custom"]){
            await setPalette(theme==="custom"?customId:theme);priorPalette=await waitPaint(priorPalette.wanted);
            await setView("Manual",true);await checkRendering(theme+"-manual-compact");
            await setView("Manual",false);await checkRendering(theme+"-manual-expanded");
            await control("menuBtn").click();await checkRendering(theme+"-menu",dropdown);await closeDropdown();
        }
        await setPalette("dark");await waitPaint(priorPalette.wanted);
        // Observe the active renderer after its real theme/view transitions,
        // not a newly created node before native font settings have settled.
        fontReference=await surface.evaluate(async root=>{
            const font=getComputedStyle(root).fontFamily;
            await document.fonts.load("400 15px "+font,"+↓↑");
            await document.fonts.ready;
            const families=font.split(",").map(f=>f.trim().replace(/^["']|["']$/g,"").toLowerCase());
            const loadedFaces=[...document.fonts].filter(f=>f.status==="loaded"&&families.includes(f.family.replace(/^["']|["']$/g,"").toLowerCase())).map(f=>f.family);
            return {font,loadedFaces:[...new Set(loadedFaces)].sort()};
        });
        // Real renderer-specific workspace/overlay paths in both hosts;
        // document-owned preset and vendor-editor functional cases once.
        {
            const theme="dark";
            for(const mode of ["Manual","Manual Sliders","Common Resolutions","Aspect Ratios"]){
                const slug=mode.toLowerCase().replaceAll(" ","-");
                await setView(mode,true);
                await checkRendering(theme+"-"+slug+"-compact");
                await setView(mode,false);
                await checkRendering(theme+"-"+slug+"-expanded");
            }
            await setView("Manual",false);
            for(const tab of ["resolution","scaling","automation"]){
                await setView("Manual",false,tab);
                await checkRendering(theme+"-tab-"+tab);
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
                            await checkRendering(theme+"-tab-scaling-"+mode);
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
            await checkRendering(theme+"-locked");
            await control("widthLockBtn").click();
            for(const key of ["widthLockBtn","heightLockBtn","aspectLockBtn","megapixelLockBtn"])
                await control(key).locator('[data-rm-glyph="lock"]').waitFor({state:"visible"});
            assert.ok(await control("widthValueArea").isDisabled());
            assert.ok(await control("heightValueArea").isDisabled());
            assert.ok(await control("baseMPSlider").isDisabled());
            assert.ok(await control("swapBtn").isDisabled());
            await checkRendering(theme+"-all-locked");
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
            await checkRendering(theme+"-target-rejected",surface);
            await page.evaluate(({id,notice})=>{
                const c=window.app.graph.getNodeById(id).resolutionMaster;
                c.formatNotice=notice;c.selectWorkspaceTab("resolution");c.requestCanvasUpdate(true);
            },{id:nodeId,notice});
            await control("presetDropdown").click();
            await dropdown.locator(".resolution-master-searchable-dropdown-group").filter({hasText:"Display & Video"}).waitFor({state:"visible"});
            await checkRendering(theme+"-resolution-presets",dropdown);
            await dropdown.locator("input").fill(fixtureCategory);
            await dropdown.locator(".resolution-master-searchable-dropdown-item").filter({hasText:fixtureName}).waitFor({state:"visible"});
            assert.equal(await dropdown.locator(".resolution-master-searchable-dropdown-aspect").count(),1);
            await checkRendering(theme+"-resolution-presets-search",dropdown);
            await closeDropdown();
            for(const width of [560,600,720]){
                await page.evaluate(({id,width})=>{
                    const n=window.app.graph.getNodeById(id);
                    n.setSize([width,n.size[1]]);n.resolutionMaster.resizeWorkspace(true);
                },{id:nodeId,width});
                await page.waitForFunction(({id,width})=>Math.abs(window.app.graph.getNodeById(id).size[0]-width)<1,{id:nodeId,width});
                await checkRendering(theme+"-width-"+width);
            }
            await page.evaluate(({id,width})=>{
                const n=window.app.graph.getNodeById(id);
                n.setSize([width,n.size[1]]);n.resolutionMaster.resizeWorkspace(true);
            },{id:nodeId,width:original.size[0]});
            await control("formatCustomBtn").click();await checkRendering(theme+"-custom-ratio",dropdown);await closeDropdown();
            await control("widthValueArea").click();
            const value=page.locator(".litegraph-custom-input-dialog");
            await checkRendering(theme+"-custom-value",value);
            await value.getByRole("button",{name:"Cancel",exact:true}).click();
            await control("workspaceStatusBtn").click();
            const status=page.locator("dialog").filter({hasText:"Workspace status"});
            await checkRendering(theme+"-status",status);
            await status.getByRole("button",{name:"Close",exact:true}).click();
            await control("menuBtn").click();await checkRendering(theme+"-menu",dropdown);
            await dropdown.getByText("Help",{exact:true}).click();
            const helpClose=page.locator("[data-close]").filter({visible:true});
            await checkRendering(theme+"-help",helpClose.locator("xpath=../../.."));
            await helpClose.click();
            await control("menuBtn").click();
            await dropdown.getByText("Manage presets",{exact:true}).click();
            await checkRendering(theme+"-preset-list",manager);
            assert.ok(await manager.evaluate(el=>el.parentElement===document.body),"Preset overlay must be document-owned");
            if(renderer==="vue"){
                const fullPresets=await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog.manager.exportToJSON(),nodeId);
                try {
                    await page.evaluate(id=>{
                        const p=window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog;
                        const entries=Object.entries(p.manager.getCustomPresets()).flatMap(([category,presets])=>Object.keys(presets).map(name=>[category,name]));
                        if(!entries.length||!p.manager.deletePresets(entries))throw Error("Could not clear populated preset fixture: "+(p.manager.lastError||"no custom presets"));
                        p.renderDialog();
                    },nodeId);
                    await manager.locator('[data-rm-glyph="empty"]').waitFor({state:"visible"});
                    await checkRendering(theme+"-preset-list-empty",manager);
                }finally{
                    await page.evaluate(({id,backup})=>{
                        const p=window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog;
                        if(!p.manager.importFromJSON(backup,false))throw Error("restore preset fixture failed");p.renderDialog();
                    },{id:nodeId,backup:fullPresets});
                }
                const select=manager.locator(".resolution-master-preset-list-checkbox").first();
                await select.check();await checkRendering(theme+"-preset-selected",manager);await select.uncheck();
                await manager.locator(".resolution-master-preset-list-edit-btn").first().click();
                await checkRendering(theme+"-preset-edit",manager);await manager.locator("#back-btn").click();
                await manager.locator("#add-preset-btn").click();
                await checkRendering(theme+"-preset-add-empty",manager);
                await manager.locator("#category-select-btn").click();
                await checkRendering(theme+"-category-dropdown",dropdown);
                await dropdown.getByText(fixtureCategory,{exact:true}).click();
                await manager.locator("#quick-width-input").fill("32");
                await manager.locator('#width-error-msg [data-rm-glyph="warning"]').waitFor({state:"visible"});
                assert.ok(await manager.locator("#quick-add-button").isDisabled());
                await checkRendering(theme+"-preset-invalid-width",manager);
                await manager.locator("#quick-width-input").fill("");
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
                await checkRendering(theme+"-preset-add-ratios",manager);
                await manager.locator(".resolution-master-preset-add-rename-category-btn").click();
                const rename=page.locator(".resolution-master-rename-dialog");
                await checkRendering(theme+"-rename-category",rename);
                await rename.locator("#renameCancelBtn").click();
                await manager.locator("#back-btn").click();
            }
            const exported=await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog.manager.exportToJSON(),nodeId);
            const originalData=JSON.parse(exported);
            const modified=JSON.parse(exported);
            modified.customPresets[fixtureCategory][fixtureName].width=832;
            assert.notDeepEqual(modified,originalData);
            const invalid=JSON.parse(JSON.stringify(modified));
            invalid.customPresets[fixtureCategory][fixtureName].width=896;
            invalid.hiddenBuiltInPresets.General="not-an-array";
            if(renderer==="vue"){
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
                await importFile(modified,/imported successfully/i);
                assert.deepEqual(await presetState(),{live:modified,persisted:modified});
                await importFile(invalid,/Error importing presets/i);
                assert.deepEqual(await presetState(),{live:modified,persisted:modified});
            }
            const editorData=renderer==="vue"?modified:originalData;
            await manager.locator("#edit-json-btn").click();
            await editor.waitFor({state:"visible"});
            assert.ok(await editor.evaluate(el=>el.parentElement===document.body),"JSON editor must be document-owned");
            await page.waitForFunction(id=>!!window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog.jsonEditor.editor,nodeId);
            // The body-mounted vendor editor and its data/mode implementation
            // are shared. Keep a real editor interaction in Classic as well.
            for(const mode of renderer==="vue"?["code","tree","form","text","view","preview"]:["tree"]){
                await editor.locator("button.jsoneditor-modes").click();
                await editor.locator("button.jsoneditor-type-modes").filter({hasText:new RegExp("^"+mode+"$","i")}).click();
                const actual=await page.evaluate(id=>{
                    const e=window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog.jsonEditor.editor;
                    return {mode:e.getMode(),data:e.get()};
                },nodeId);
                assert.equal(actual.mode,mode);
                assert.deepEqual(actual.data,editorData,"JSON roundtrip in "+mode);
                if(["tree","form","view"].includes(mode)){
                    await editor.locator("button.jsoneditor-expand-all").click();
                    await editor.locator(".jsoneditor-value.jsoneditor-number").first().waitFor({state:"visible"});
                }
                await checkRendering(theme+"-json-"+mode,editor);
                // The general rendering guard deliberately excludes vendor DOM.
                const paint=await editor.evaluate((dialog,mode)=>{
                    const target=dialog.querySelector(mode==="code"?".ace_editor":mode==="text"?"textarea.jsoneditor-text":mode==="preview"?".jsoneditor-outer":".jsoneditor-tree");
                    const mono=mode==="preview"?dialog.querySelector("pre.jsoneditor-preview"):target;
                    if(!target||!mono)throw Error("Missing actual editor mode surface: "+mode);
                    const probe=document.createElement("span");
                    probe.style.backgroundColor="var(--input, var(--comfy-input-bg, #222))";
                    probe.style.color="var(--foreground, var(--input-text, #ddd))";
                    probe.style.fontFamily="var(--font-mono, monospace)";
                    dialog.append(probe);
                    try{
                        const expected=getComputedStyle(probe),style=getComputedStyle(target);
                        const result={background:style.backgroundColor,foreground:style.color,
                            expectedBackground:expected.backgroundColor,expectedForeground:expected.color};
                        if(["code","text","preview"].includes(mode)){
                            result.font=getComputedStyle(mono).fontFamily;result.expectedFont=expected.fontFamily;
                        }
                        if(mode==="code"){
                            const parts=[".ace_scroller",".ace_content",".ace_text-layer"];
                            result.codeSurfaces=parts.map(selector=>{
                                const part=target.querySelector(selector);
                                if(!part)throw Error("Missing Ace surface: "+selector);
                                const style=getComputedStyle(part);
                                return {selector,background:style.backgroundColor,foreground:style.color};
                            });
                            result.tokens=[...target.querySelectorAll(".ace_text-layer :is(.ace_variable,.ace_string,.ace_constant)")]
                                .filter(el=>el.getClientRects().length&&el.textContent.trim())
                                .map(el=>getComputedStyle(el).color);
                        }
                        if(mode==="preview")result.previewForeground=getComputedStyle(mono).color;
                        if(["tree","form","view"].includes(mode)){
                            result.scalarForeground=[...target.querySelectorAll(".jsoneditor-value.jsoneditor-number:not(.jsoneditor-readonly)")]
                                .filter(el=>el.getClientRects().length)
                                .map(el=>getComputedStyle(el).color);
                        }
                        return result;
                    }finally{probe.remove();}
                },mode);
                rows.at(-1).editorPaint=paint;
                assert.notEqual(paint.expectedBackground,"rgba(0, 0, 0, 0)",mode+" native background must be real");
                assert.equal(paint.background,paint.expectedBackground,mode+" native editor background");
                assert.equal(paint.foreground,paint.expectedForeground,mode+" native editor foreground");
                if(paint.expectedFont!==undefined)assert.equal(paint.font,paint.expectedFont,mode+" native editor monospace font");
                if(mode==="code"){
                    for(const part of paint.codeSurfaces){
                        if(part.selector!==".ace_text-layer")assert.equal(part.background,paint.expectedBackground,part.selector+" native background");
                        assert.equal(part.foreground,paint.expectedForeground,part.selector+" native foreground");
                    }
                    assert.ok(paint.tokens.length,"Actual Ace syntax tokens must be rendered");
                    for(const foreground of paint.tokens)assert.equal(foreground,paint.expectedForeground,"Ace syntax token foreground");
                }
                if(mode==="preview")assert.equal(paint.previewForeground,paint.expectedForeground,"Preview text foreground");
                if(["tree","form","view"].includes(mode)){
                    assert.ok(paint.scalarForeground.length,mode+" must render numeric preset values");
                    for(const foreground of paint.scalarForeground)assert.equal(foreground,paint.expectedForeground,mode+" numeric value foreground");
                }
                if(mode==="tree"){
                    // A plain scalar can have correct paint while the vendor's
                    // more specific focus/search rules make white text unreadable.
                    const highlightPaint=locator=>locator.evaluate(el=>{
                        const dialog=el.closest(".resolution-master-json-editor-dialog");
                        const probe=document.createElement("span");
                        probe.style.backgroundColor="var(--muted, var(--content-hover-bg, #555))";
                        probe.style.color="var(--foreground, var(--input-text, #ddd))";
                        dialog.append(probe);
                        try{
                            const style=getComputedStyle(el),expected=getComputedStyle(probe);
                            return {background:style.backgroundColor,foreground:style.color,border:style.borderTopColor,
                                expectedBackground:expected.backgroundColor,expectedForeground:expected.color,focused:el.matches(":focus")};
                        }finally{probe.remove();}
                    });
                    const assertHighlight=(actual,label)=>{
                        assert.notEqual(actual.expectedBackground,"rgba(0, 0, 0, 0)",label+" native active background");
                        assert.equal(actual.background,actual.expectedBackground,label+" native background");
                        assert.equal(actual.foreground,actual.expectedForeground,label+" native foreground");
                        assert.equal(actual.border,actual.expectedForeground,label+" visible active border");
                    };
                    const editable=editor.locator(".jsoneditor-value.jsoneditor-number[contenteditable=true]").first();
                    await editable.focus();
                    paint.treeFocus=await highlightPaint(editable);
                    assert.ok(paint.treeFocus.focused,"Native JSON tree scalar must receive focus");
                    assertHighlight(paint.treeFocus,"Focused JSON scalar");
                    if(renderer==="vue"){
                        const search=editor.locator(".jsoneditor-search input");
                        await search.fill(fixtureName);
                        const active=editor.locator(".jsoneditor-field.jsoneditor-highlight-active").filter({hasText:fixtureName});
                        await active.waitFor({state:"visible"});
                        paint.treeSearch=await highlightPaint(active);
                        assertHighlight(paint.treeSearch,"Active JSON search match");
                        await search.fill("");
                        await active.waitFor({state:"hidden"});
                    }
                    assert.deepEqual(await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog.jsonEditor.editor.get(),nodeId),editorData,"Focus and search must not edit data");
                }
            }
            if(renderer==="vue"){
                const editorBody=editor.locator(".resolution-master-json-editor-container");
                await editorBody.evaluate(el=>{
                    const files=new DataTransfer();files.items.add(new File(["not JSON"],"nmr-invalid.txt",{type:"text/plain"}));
                    el.dispatchEvent(new DragEvent("dragover",{bubbles:true,cancelable:true,dataTransfer:files}));
                });
                await checkRendering(theme+"-json-file-drag",editor);
                await editorBody.evaluate(el=>{
                    const files=new DataTransfer();files.items.add(new File(["not JSON"],"nmr-invalid.txt",{type:"text/plain"}));
                    el.dispatchEvent(new DragEvent("drop",{bubbles:true,cancelable:true,dataTransfer:files}));
                });
                await editor.getByText(/Please drop a \.json file/).waitFor({state:"visible"});
                assert.equal(await editor.locator('[data-rm-glyph="error"]').count(),1);
                await checkRendering(theme+"-json-error",editor);
                await page.evaluate(({id,invalid})=>{
                    const e=window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog.jsonEditor.editor;
                    e.setMode("tree");e.set(invalid);
                },{id:nodeId,invalid});
                await editor.locator("#json-editor-apply-btn").click();
                await editor.getByText(/Failed to apply changes/).waitFor({state:"visible"});
                assert.deepEqual(await presetState(),{live:modified,persisted:modified});
            }
            // Prove actual editor commit and persistence in both hosts. Vue
            // restores the imported fixture; Classic writes the changed value.
            const appliedData=renderer==="vue"?originalData:modified;
            await page.evaluate(({id,appliedData})=>{
                const e=window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog.jsonEditor.editor;
                e.set(appliedData);
            },{id:nodeId,appliedData});
            await editor.locator("#json-editor-apply-btn").click();
            await editor.waitFor({state:"hidden"});
            assert.deepEqual(await presetState(),{live:appliedData,persisted:appliedData});
            await manager.locator(".resolution-master-preset-manager-close-btn").click();
        }
        const observed=new Set(rows.flatMap(r=>r.roles));
        // Shared preset empty/invalid and editor error states are exercised in Vue.
        // All other roles must still have real consumers in each host.
        const expectedRoles=renderer==="vue"?GLYPH_ROLES:GLYPH_ROLES.filter(role=>!["empty","warning","error"].includes(role));
        assert.deepEqual([...observed].sort(),[...expectedRoles].sort(),"Every selected registry role must have a real visible consumer in "+renderer);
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
        await writeFile(dir+"/evidence.json",JSON.stringify({renderer,rows,fontReference,
            observedGlyphRoles:[...new Set(rows.flatMap(r=>r.roles))].sort()},null,2));
    }
    return fontReference;
}
