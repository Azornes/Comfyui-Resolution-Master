import assert from "node:assert/strict";

// The workspace's actual host palette transitions are covered by the host journey.
// Here exercise one custom native palette and the shared vendor-editor adapter.
export async function assertHostRendering({page,nodeId,surface,setPalette,waitPaint}) {
    const category="Rendering fixture", name="Portrait test";
    const manager=page.locator(".resolution-master-preset-manager-dialog");
    const editor=page.locator(".resolution-master-json-editor-dialog");
    const backup=await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog.manager.exportToJSON(),nodeId);
    const getData=()=>page.evaluate(id=>{
        const c=window.app.graph.getNodeById(id).resolutionMaster;
        return {live:JSON.parse(c.presetManagerDialog.manager.exportToJSON()),
            saved:JSON.parse(c.node.properties.customPresetsJSON||"{}")};
    },nodeId);
    const palette="rtc_native_custom";
    try {
        // Capture the established dark palette before registration can affect
        // host theme state. Do not require a second change if already selected.
        const dark=await waitPaint();
        await page.evaluate(async({id,category,name,palette})=>{
            const c=window.app.graph.getNodeById(id).resolutionMaster;
            if(!c.presetManagerDialog.manager.addPreset(category,name,776,1024))throw Error("Fixture creation failed");
            await window.app.extensionManager.colorPalette.addCustomColorPalette({
                version:102,id:palette,name:"Regression palette",colors:{node_slot:{},litegraph_base:{
                    WIDGET_BGCOLOR:"#26364a",WIDGET_TEXT_COLOR:"#e8efff",WIDGET_SECONDARY_TEXT_COLOR:"#d0d9eb",
                    NODE_DEFAULT_BGCOLOR:"#344157",WIDGET_OUTLINE_COLOR:"#5d738a"
                },comfy_base:{"fg-color":"#e8efff","bg-color":"#202b39","comfy-input-bg":"#26364a",
                    "input-text":"#e8efff","descrip-text":"#d0d9eb","border-color":"#5d738a"}}});
        },{id:nodeId,category,name,palette});
        await setPalette(palette);
        const custom=await waitPaint(dark.wanted);
        assert.deepEqual(custom.actual,["rgb(38, 54, 74)"],"custom native palette must actually paint the workspace");
        await surface.screenshot({path:"regression-artifacts/host/workspace-custom.png",animations:"disabled"});
        await surface.locator('[data-control="menuBtn"]').click();
        await page.locator(".resolution-master-searchable-dropdown").filter({visible:true}).getByText("Manage presets",{exact:true}).click();
        await manager.waitFor({state:"visible"});
        assert.ok(await manager.evaluate(el=>el.parentElement===document.body));
        await manager.locator("#edit-json-btn").click();
        await editor.waitFor({state:"visible"});
        await page.waitForFunction(id=>!!window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog.jsonEditor.editor,nodeId);
        assert.ok(await editor.evaluate(el=>el.parentElement===document.body));
        // One check of the public chooser; only code/tree need our CSS outcome checks.
        await editor.locator("button.jsoneditor-modes").click();
        const choices=editor.locator("button.jsoneditor-type-modes");
        for(const mode of ["code","tree","form","text","view","preview"])
            assert.ok(await choices.filter({hasText:new RegExp("^"+mode+"$","i")}).isVisible());
        await choices.filter({hasText:/^code$/i}).click();
        const chooseMode=async mode=>{
            if(await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog.jsonEditor.editor.getMode(),nodeId)===mode)return;
            await editor.locator("button.jsoneditor-modes").click();
            const choices=editor.locator("button.jsoneditor-type-modes");
            await choices.filter({hasText:new RegExp("^"+mode+"$","i")}).click();
        };
        // The vendor owns the rendering tree; verify only our native CSS adapter.
        const assertPaint=async locator=>{
            const paint=await locator.evaluate(el=>{
                const dialog=el.closest(".resolution-master-json-editor-dialog");
                const probe=document.createElement("span");
                probe.style.backgroundColor="var(--input, var(--comfy-input-bg, #222))";
                probe.style.color="var(--foreground, var(--input-text, #ddd))";
                dialog.append(probe);
                try {
                    const actual=getComputedStyle(el),expected=getComputedStyle(probe);
                    return {actual:[actual.backgroundColor,actual.color],expected:[expected.backgroundColor,expected.color]};
                } finally {probe.remove();}
            });
            assert.notEqual(paint.expected[0],"rgba(0, 0, 0, 0)");
            assert.deepEqual(paint.actual,paint.expected);
        };
        let prior=custom.wanted;
        for(const theme of ["dark","light"]){
            await setPalette(theme);
            prior=(await waitPaint(prior)).wanted;
            await chooseMode("code");
            const code=editor.locator(".ace_editor");
            await code.waitFor({state:"visible"});
            await assertPaint(code);
            await assertPaint(code.locator(".ace_scroller"));
            await editor.screenshot({path:"regression-artifacts/host/editor-code-"+theme+".png",animations:"disabled"});
            await chooseMode("tree");
            await editor.locator("button.jsoneditor-expand-all").click();
            const tree=editor.locator(".jsoneditor-tree").first();
            await assertPaint(tree);
            const scalar=editor.locator(".jsoneditor-value.jsoneditor-number[contenteditable=true]").filter({hasText:/^776$/});
            await scalar.waitFor({state:"visible"});
            assert.equal(await scalar.count(),1,"fixture width must identify exactly one editable scalar");
            await scalar.focus();
            const highlight=async locator=>{
                const paint=await locator.evaluate(el=>{
                    const dialog=el.closest(".resolution-master-json-editor-dialog");
                    const probe=document.createElement("span");
                    probe.style.backgroundColor="var(--muted, var(--content-hover-bg, #555))";
                    probe.style.color="var(--foreground, var(--input-text, #ddd))";
                    dialog.append(probe);
                    try {
                        const actual=getComputedStyle(el),expected=getComputedStyle(probe);
                        return {actual:[actual.backgroundColor,actual.color,actual.borderTopColor],
                            expected:[expected.backgroundColor,expected.color,expected.color]};
                    } finally {probe.remove();}
                });
                assert.deepEqual(paint.actual,paint.expected);
            };
            assert.ok(await scalar.evaluate(el=>el.matches(":focus")));
            await highlight(scalar);
            const search=editor.locator(".jsoneditor-search input");
            await search.fill(name);
            const active=editor.locator(".jsoneditor-field.jsoneditor-highlight-active").filter({hasText:name});
            await active.waitFor({state:"visible"});
            await highlight(active);
            await editor.screenshot({path:"regression-artifacts/host/editor-tree-"+theme+".png",animations:"disabled"});
            await search.fill("");
            await active.waitFor({state:"hidden"});
        }
        // Edit a real tree value, then apply using the actual dialog action.
        const before=await getData();
        assert.equal(before.live.customPresets[category][name].width,776);
        assert.deepEqual(before.saved,before.live,"fixture must already be persisted");
        const numeric=n=>editor.locator(".jsoneditor-value.jsoneditor-number[contenteditable=true]").filter({hasText:new RegExp("^"+n+"$")});
        const documentValue=()=>page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog.jsonEditor.editor.get(),nodeId);
        // Live editing still owns normal undo/redo history. Wait for the
        // observable history action, not an arbitrary time before closing.
        await numeric(776).fill("824");
        await page.keyboard.press("Tab");
        const undo=editor.locator("button.jsoneditor-undo"),redo=editor.locator("button.jsoneditor-redo");
        await page.waitForFunction(()=>document.querySelector(".resolution-master-json-editor-dialog button.jsoneditor-undo")?.disabled===false);
        await undo.click();
        assert.deepEqual(await documentValue(),before.live);
        await redo.click();
        assert.equal((await documentValue()).customPresets[category][name].width,824);
        // A mode change replaces the tree while field history may still be pending.
        const field=editor.locator(".jsoneditor-field[contenteditable=true]").filter({hasText:new RegExp("^"+name+"$")});
        // A single real DOM input event plus the vendor's public mode API
        // makes replacement-before-debounce deterministic, without test waits.
        await field.evaluate((el,id)=>{
            el.focus();
            el.textContent="Portrait renamed";
            el.dispatchEvent(new InputEvent("input",{bubbles:true,inputType:"insertText",data:"Portrait renamed"}));
            window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog.jsonEditor.editor.setMode("code");
        },nodeId);
        const renamed=JSON.parse(JSON.stringify(before.live));
        const renamedPreset=renamed.customPresets[category][name];
        delete renamed.customPresets[category][name];
        renamed.customPresets[category]["Portrait renamed"]={...renamedPreset,width:824};
        assert.deepEqual(await documentValue(),renamed);
        await chooseMode("tree");
        await editor.locator("button.jsoneditor-expand-all").click();
        await numeric(824).fill("832");
        // The text-based locator identifies the original value only. Fill
        // changes its match; commit using the keyboard's current focus.
        await page.keyboard.press("Tab");
        const expected=renamed;
        expected.customPresets[category]["Portrait renamed"].width=832;
        const edited=await page.evaluate(id=>window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog.jsonEditor.editor.get(),nodeId);
        assert.deepEqual(edited,expected,"tree edit must change exactly the intended field");
        await editor.locator("#json-editor-apply-btn").click();
        await editor.waitFor({state:"hidden"});
        assert.deepEqual(await getData(),{live:expected,saved:expected});
        await manager.locator(".resolution-master-preset-manager-close-btn").click();
        console.log("Native theme and JSONEditor edit/save passed");
    } catch(error) {
        await page.screenshot({path:"regression-artifacts/host/editor-failure.png"})
            .catch(captureError=>console.warn("Could not capture editor failure:",captureError.message));
        throw error;
    } finally {
        await page.evaluate(({id,backup})=>{
            const p=window.app.graph.getNodeById(id).resolutionMaster.presetManagerDialog;
            document.querySelector(".resolution-master-json-editor-close-btn")?.click();
            p.hide();
            if(!p.manager.importFromJSON(backup,false))throw Error("restore original presets failed");
        },{id:nodeId,backup});
        await setPalette("dark");
        await waitPaint();
    }
}
