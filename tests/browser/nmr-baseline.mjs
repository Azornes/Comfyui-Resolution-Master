// NMR-M01-T02: capture the unmodified production renderer in the real host.
// This is reference evidence, not visual acceptance or a synthetic fixture.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";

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
        await settle();
        const bounds=await locator.boundingBox();
        assert.ok(bounds?.width>0&&bounds?.height>0,"NMR reference surface must be rendered: "+name);
        const visuals=await locator.evaluate(root=>[...root.querySelectorAll("svg,img,[data-rm-icon],button")].filter(el=>el.getClientRects().length&&getComputedStyle(el).visibility!=="hidden").map(el=>{
            const style=getComputedStyle(el),b=el.getBoundingClientRect();
            return {tag:el.localName,control:el.dataset.control||null,text:el.textContent,
                label:el.getAttribute("aria-label"),title:el.getAttribute("title"),
                width:b.width,height:b.height,color:style.color,font:style.fontFamily,
                fontSize:style.fontSize,mask:style.maskImage};
        }));
        await page.screenshot({path:dir+"/"+name+".png",animations:"disabled"});
        rows.push({name,bounds,state:await state(),visuals});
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
            {resolution:"baseMPSlider",scaling:"scaleSlider",automation:"autoDetectToggle"}[tab];
        await control(marker).waitFor({state:"visible",timeout:10000});
        const actual=await state();
        assert.equal(actual.mode,mode);assert.equal(actual.compact,compact);
        if(mode!=="Manual Sliders"&&!compact)assert.equal(actual.tab,tab);
    };
    const closeDropdown=()=>page.evaluate(id=>{
        const c=window.app.graph.getNodeById(id).resolutionMaster;
        c.searchableDropdown.hide();c.presetManagerDialog.searchableDropdown.hide();
    },nodeId);
    let fixtureCreated=false;
    try {
        await page.evaluate(id=>{
            const c=window.app.graph.getNodeById(id).resolutionMaster;
            const m=c.presetManagerDialog.manager;
            if(m.getCustomPresets()["NMR baseline fixture"])throw Error("NMR fixture category already exists");
            if(!m.addPreset("NMR baseline fixture","NMR portrait",768,1024))throw Error("NMR fixture creation failed");
        },nodeId);
        fixtureCreated=true;
        for(const theme of ["dark","light"]){
            await setPalette(theme);await waitPaint();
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
            }
            await setView("Manual",false);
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
            await capture(theme+"-help",helpClose);
            await helpClose.click();
            await control("menuBtn").click();
            await dropdown.getByText("Manage presets",{exact:true}).click();
            await capture(theme+"-preset-list",manager);
            await manager.locator("#add-preset-btn").click();
            await capture(theme+"-preset-add-empty",manager);
            await manager.locator("#category-select-btn").click();
            await capture(theme+"-category-dropdown",dropdown);
            await dropdown.getByText(fixtureCategory,{exact:true}).click();
            await capture(theme+"-preset-add-ratios",manager);
            await manager.locator(".resolution-master-preset-add-rename-category-btn").click();
            const rename=page.locator(".resolution-master-rename-dialog");
            await capture(theme+"-rename-category",rename);
            await rename.locator("#renameCancelBtn").click();
            await manager.locator("#back-btn").click();
            await manager.locator("#edit-json-btn").click();
            await editor.waitFor({state:"visible"});
            await page.waitForFunction(id=>!!window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog.jsonEditor.editor,nodeId);
            for(const mode of ["code","tree","form","text","view","preview"]){
                const actual=await page.evaluate(({id,mode})=>{
                    const e=window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog.jsonEditor.editor;
                    e.setMode(mode);return e.getMode();
                },{id:nodeId,mode});
                assert.equal(actual,mode);
                await capture(theme+"-json-"+mode,editor);
            }
            await editor.locator(".resolution-master-json-editor-close-btn").click();
            await manager.locator(".resolution-master-preset-manager-close-btn").click();
        }
    } finally {
        // Preserve the existing host regression state, even on a failed capture.
        await page.evaluate(({id,category,name,original,fixtureCreated})=>{
            const n=window.app.graph.getNodeById(id),c=n.resolutionMaster,p=c.presetManagerDialog;
            p.searchableDropdown.hide();c.searchableDropdown.hide();c.closeHelpDialog();
            c.closeWorkspaceStatus();c.customValueDialogManager.closeCustomInputDialog();
            document.querySelector(".resolution-master-json-editor-close-btn")?.click();
            p.hide();
            if(fixtureCreated)p.manager.deletePreset(category,name);
            c.setWorkspaceMode(original.mode);c.setFocusMode(original.compact,{record:false});c.selectWorkspaceTab(original.tab);
            n.setSize(original.size);c.resizeWorkspace(true);
        },{id:nodeId,category:fixtureCategory,name:fixtureName,original,fixtureCreated});
        await setPalette("dark");await waitPaint();
        await writeFile(dir+"/evidence.json",JSON.stringify({
            baselineProductionSha:"1be06306bb58f550d2f066187f2a408b9836ad09",
            testCommit:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,
            browser:browser.version(),url:page.url(),viewport:page.viewportSize(),
            capturedAt:new Date().toISOString(),renderer,rows
        },null,2));
    }
}
