import assert from "node:assert/strict";
import { chromium } from "playwright";
import { assertOwnedRendering, exerciseRenderingGuard } from "./nmr-rendering-contract.mjs";
import { captureNmrGlyphs } from "./nmr-glyph-probe.mjs";
import { assertWorkspaceGeometry, assertScalingMethodGeometry } from "./workspace-geometry.mjs";
import { mkdir } from "node:fs/promises";
const browser=await chromium.launch({headless:true});
try {
 const page=await browser.newPage({viewport:{width:1100,height:1200}});
 const errors=[];
 const captureError=e=>errors.push(e.message);
 page.on("pageerror",captureError);
 await page.route("**/scripts/app.js",r=>r.fulfill({contentType:"text/javascript",body:"export const app = {};"}));
 await page.goto("http://127.0.0.1:8765/tests/browser/workspace.html");
 await page.evaluate(async()=>{
 const {createWorkspaceView}=await import("/js/node/workspace_view.js");
        const { nodeLifecycleMethods } = await import("/js/node/resolution_master_node_lifecycle.js");
        const { canvasMethods } = await import("/js/canvas/resolution_master_canvas_methods.js");
        const { interactionMethods } = await import("/js/interaction/resolution_master_interaction_methods.js");
        const { DEFAULT_NODE_PROPERTIES } = await import("/js/node/default_node_properties.js");
        const { calculationMethods } = await import("/js/calculations/resolution_master_calculation_methods.js");
        const { autoDetectMethods } = await import("/js/auto_detect/auto_detect_methods.js");
        
        const { tooltips } = await import("/js/config/resolution_master_tooltips.js");
        globalThis.LiteGraph = { NODE_TITLE_HEIGHT: 30, NODE_SLOT_HEIGHT: 20, vueNodesMode: false };
        const root = document.querySelector("#host");
        const ctrl = Object.assign({}, nodeLifecycleMethods, canvasMethods, calculationMethods, interactionMethods, {
            node: { size: [600, 830], min_size: [560, 200], pos: [0,0], flags: {}, inputs:[{name:"input_image",link:1}], intpos: {x:.5,y:.375},
                properties: {...DEFAULT_NODE_PROPERTIES, valueX:1024, valueY:768, autoDetect:true, autoResizeOnChange:true} },
            widthWidget: {value:1024}, heightWidget: {value:768}, batchSizeWidget:{value:1}, latentTypeWidget:{value:"latent_4x8"}, resolutionIntentWidget:{value:""},
            controls:{}, icons:{}, tooltips,
            detectedDimensions:{width:1024,height:768},
            getAutoDetectLiveStatus(){return {code:"live"};},
            syncBackendFallbackWidgets(){},
            setBackendFallbackWidgetValue:autoDetectMethods.setBackendFallbackWidgetValue,
            requestCanvasUpdate(){render();},
            customValueDialogManager:{showCustomValueDialog(key){globalThis.lastValueControl=key;}}
        });

 const view=createWorkspaceView(ctrl,root);
 function render(){view.render();}
 ctrl.workspaceSurface={requestDraw:render,cancelGesture:view.cancelGesture};
 globalThis.ctrl=ctrl;globalThis.render=render;
 ctrl.updateRescaleValue();render();
 });
 const root=page.locator("#host"),control=k=>root.locator('[data-control="'+k+'"]');
 const state=()=>page.evaluate(()=>ctrl.getFormatState());
 const geom=()=>root.locator(".rm-upper").boundingBox();
 assert.equal(await root.locator("canvas").count(),0);
 assert.equal(await root.locator("div.rm-frame").count(),1);
 assert.equal(await root.locator(".rm-plot svg:not([data-rm-glyph])").count(),0);
 assert.equal(await root.locator(".rm-plot [role=slider]").count(),4);
 assert.equal(await root.getAttribute("data-compact"),"true");
 const metricActions=async()=>{
   const swap=control("swapBtn"),lock=control("megapixelLockBtn");
   assert.equal(await swap.count(),1);
   assert.equal(await root.locator(".rm-format-heading [data-control=swapBtn]").count(),0);
   assert.equal(await swap.textContent(),"⇄");
        assert.equal(await swap.locator('[data-rm-glyph="swap"]').getAttribute("aria-hidden"),"true");
   assert.equal(await swap.getAttribute("aria-label"),"Swap dimensions");
   assert.ok(await swap.getAttribute("title"));
   return assertWorkspaceGeometry(root);
 };
 await exerciseRenderingGuard(page);
 await assertOwnedRendering(root,"fixture compact");
 const compactActions=await metricActions();
 const before=await geom();await control("compactToggleBtn").click();assert.equal(await root.getAttribute("data-compact"),"false");assert.deepEqual(await geom(),before);
 assert.deepEqual(await metricActions(),compactActions);
 await assertOwnedRendering(root,"fixture expanded");
 const lock=control("megapixelLockBtn");
 await control("baseMP_20").click();
 await lock.focus();
 const lockIdentity=await lock.elementHandle();
 assert.equal(await lock.getAttribute("aria-pressed"),"false");
 await lock.press("Space");
 assert.equal(await lock.getAttribute("aria-pressed"),"true");
 assert.equal(await lock.locator('[data-rm-glyph="lock"]').count(),1);
 assert.equal(await lock.getAttribute("aria-description"),"Fixed across all sizing operations");
 assert.ok(await lockIdentity.evaluate(el=>el===document.activeElement&&el.isConnected));
 await lockIdentity.dispose();
 assert.ok(await control("baseMP_20").isDisabled());
 await control("format_9:16").click();
 assert.equal((await state()).targetMP,20);assert.equal((await state()).ratio,9/16);
 const portrait=await state();
 await control("swapBtn").click();assert.deepEqual([(await state()).width,(await state()).height],[portrait.height,portrait.width]);assert.equal((await state()).targetMP,20);
 await control("swapBtn").press("Enter");assert.deepEqual([(await state()).width,(await state()).height],[portrait.width,portrait.height]);assert.equal((await state()).targetMP,20);
 await control("swapBtn").press("Space");assert.deepEqual([(await state()).width,(await state()).height],[portrait.height,portrait.width]);
 const handle=root.locator('[data-handle="formatHandleX"]');const start=await handle.boundingBox();const old=(await state()).ratio;
 await page.mouse.move(start.x+start.width/2,start.y+start.height/2);await page.mouse.down();await page.mouse.move(start.x+start.width/2+30,start.y+start.height/2,{steps:5});await page.mouse.up();assert.notEqual((await state()).ratio,old);
 const frameBox=await root.locator(".rm-plot [data-frame]").boundingBox();
 assert.ok(Math.abs(frameBox.width/frameBox.height/(await state()).ratio-1)<.01,"HTML rectangle must preserve target ratio");
 const keyboardOld=(await state()).ratio;await handle.press("ArrowRight");assert.ok((await state()).ratio>keyboardOld);
 // A 20 CSS pixel drag must produce the same ratio at different graph scales.
 const results=[];
 for(const zoom of [.5,1,2,4]){
   await root.evaluate((el,z)=>{el.style.transformOrigin="top left";el.style.transform="scale("+z+")";},zoom);
   await page.evaluate(()=>{ctrl.selectFormatRatio(1);render();});
   const box=await handle.boundingBox();const x=box.x+box.width/2,y=box.y+box.height/2;
   await page.setViewportSize({width:Math.max(1100,Math.ceil(x+20*zoom+50)),height:Math.max(1200,Math.ceil(y+50))});
   await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+20*zoom,y,{steps:4});await page.mouse.up();
   const ratio=(await state()).ratio;assert.ok(ratio>1);results.push(ratio);
 }
 assert.ok(results.every(r=>Math.abs(r/results[0]-1)<.015),"drag must be zoom invariant");
 await lock.click();
 await page.evaluate(()=>{ctrl.selectFormatRatio(1);ctrl.setBaseTargetMP(2);});
 await lock.click();
 // Use actual pointer hits, not direct calls to the drag controller:
 // the inner edge of the remaining handle lies across the frame centerline.
 for(const zoom of [.5,1,2,4]){
   await root.evaluate((el,z)=>{el.style.transformOrigin="top left";el.style.transform="scale("+z+")";},zoom);
   for(const [ratio,key,side,ox,oy,dx,dy] of [
     [1/32,"formatHandleX",1,-9,0,20,0],
     [32,"formatHandleY",-1,0,9,0,-20]
   ]){
     await page.evaluate(r=>{if(!ctrl.selectFormatRatio(r))throw Error("Infeasible extreme-ratio fixture");render();},ratio);
     const target=root.locator('[data-handle="'+key+'"]'),box=await target.boundingBox();
     assert.ok(box);
     const x=box.x+box.width/2+ox*zoom,y=box.y+box.height/2+oy*zoom;
     await page.setViewportSize({width:Math.max(1100,Math.ceil(x+Math.max(0,dx*zoom)+50)),height:Math.max(1200,Math.ceil(y+Math.max(0,dy*zoom)+50))});
     assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest("[data-handle]")?.dataset.handle,{x,y}),key);
     await page.mouse.move(x,y);await page.mouse.down();
     try{
       assert.equal(await page.evaluate(()=>ctrl.formatDrag?.side),side);
       await page.mouse.move(x+dx*zoom,y+dy*zoom,{steps:4});
     }finally{await page.mouse.up();}
     const changed=(await state()).ratio;
     assert.ok(ratio<1?changed>ratio:changed<ratio,"outward drag must move away from the extreme");
     assert.equal(await page.evaluate(()=>ctrl.formatDrag),null);
   }
 }
 await root.evaluate(el=>el.style.transform="");
 await page.setViewportSize({width:1100,height:1200});
 await page.evaluate(()=>{ctrl.node.properties.canvas_dots=false;render();});
 assert.equal(await root.locator(".rm-frame").getAttribute("data-dots"),"false");
 await page.evaluate(()=>{ctrl.node.properties.canvas_dots=true;render();});
 await lock.click();
 await page.evaluate(()=>ctrl.selectFormatRatio(4/3));
 await control("baseMPSlider").press("Home");assert.equal((await state()).targetMP,.1);
 await control("baseMPSlider").press("End");assert.equal((await state()).targetMP,30);
 await control("tab_resolution").press("ArrowRight");assert.equal(await control("tab_scaling").getAttribute("aria-selected"),"true");
 assert.equal(await control("tab_scaling").getAttribute("aria-label"),"Output Scaling");
 const baseBeforeScaling=await state();
 const modeRows=root.locator("[data-scale-mode]:visible");
 const modeGroup=root.getByRole("radiogroup",{name:"Scaling method",exact:true});
 const radios=modeGroup.getByRole("radio");
 assert.equal(await radios.count(),3);
 await assertScalingMethodGeometry(modeGroup);
 assert.deepEqual(await radios.evaluateAll(els=>els.map(el=>el.value)),["manual","megapixels","resolution"]);
 assert.equal(await modeGroup.locator('input[type="radio"]:checked').count(),1);
 assert.ok(await radios.evaluateAll(els=>!!els[0].name&&els.every(el=>el.name===els[0].name)));
 // The browser owns the mutually exclusive selection, focus and arrow keys.
 await modeGroup.getByText("Factor",{exact:true}).click();
 assert.ok(await control("upscaleRadio").isChecked());
 await control("upscaleRadio").press("ArrowRight");
 assert.ok(await control("megapixelsRadio").isChecked());
 assert.ok(await control("megapixelsRadio").evaluate(el=>el===document.activeElement));
 assert.ok(await control("megapixelsSlider").isVisible());
 await control("megapixelsRadio").press("ArrowRight");
 assert.ok(await control("resolutionRadio").isChecked());
 await control("resolutionRadio").press("ArrowRight");
 assert.ok(await control("upscaleRadio").isChecked());
 assert.equal(await modeGroup.locator('input[type="radio"]:checked').count(),1);
 const editSlider=async(key,value)=>control(key).evaluate((el,value)=>{el.value=String(value);el.dispatchEvent(new Event("input",{bubbles:true}));},value);
 await control("upscaleRadio").click();assert.ok(await control("scaleSlider").isVisible());assert.equal(await modeRows.count(),1);
 assert.ok(await control("upscaleRadio").isChecked());
 await editSlider("scaleSlider",2);
 await control("megapixelsRadio").click();assert.ok(await control("megapixelsSlider").isVisible());assert.ok(!(await control("scaleSlider").isVisible()));
 await editSlider("megapixelsSlider",3);
 await control("resolutionRadio").click();assert.ok(await control("resolutionDropdown").isVisible());assert.ok(!(await control("megapixelsSlider").isVisible()));
 assert.match(await control("resolutionDropdown").textContent(),/p equivalent$/);
 assert.match(await root.locator('[data-value="output"]').textContent(),/^Preset · /);
 assert.equal(await modeRows.count(),1);
 assert.ok(await control("resolutionRadio").isChecked());
 assert.equal(await modeGroup.locator('input[type="radio"]:checked').count(),1);
 await control("upscaleRadio").click();assert.equal(await control("scaleValueArea").textContent(),"2.00×");
 assert.equal(await root.locator('[data-value="outputFactor"]').textContent(),"2.00×");
 assert.equal(await root.locator('[data-value="output"]').textContent(),"Factor · 2.00×");
 assert.equal(await root.locator('[data-value="outputResolution"]').textContent(),baseBeforeScaling.width*2+" × "+baseBeforeScaling.height*2);
 await control("megapixelsRadio").click();assert.equal(await control("megapixelsValueArea").textContent(),"3.00 MP");
 assert.match(await root.locator('[data-value="output"]').textContent(),/^MP · /);
 assert.deepEqual(await state(),baseBeforeScaling);
 for(const key of ["scaleBtn","resolutionBtn","megapixelsBtn"])assert.equal(await control(key).count(),0);
 assert.ok(!(await control("preserveScalingRatioCheckbox").isVisible()));
 await control("tab_automation").click();assert.ok(await control("autoDetectToggle").isVisible());
  for(const [key,expected] of [
    ["autoFitBtn","Fit the current size to the closest preset now."],
    ["autoResizeBtn","Resize the current size using the selected scaling mode now."]
  ]){
    const button=control(key);
    assert.equal(await button.textContent(),expected);
    assert.equal(await button.getAttribute("title"),expected);
    assert.equal(await button.getAttribute("aria-label"),expected);
    assert.ok(await button.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1),key+" label must not be clipped");
  }
 for(const key of ["preserveScalingRatioCheckbox","preserveScalingSnapCheckbox","snapStepDropdown","autoSnapBtn","autoCalcBtn"])assert.equal(await control(key).count(),0);
 assert.ok(await control("autoResizeBtn").isVisible());
 // A focused secondary handle must remain usable when the opposite
 // hit targets become too close, and the opposite target must not overlap it.
 for(const [secondary,primary,ratio] of [
   ["formatHandleLeft","formatHandleX",1/32],
   ["formatHandleBottom","formatHandleY",32]
 ]){
   await page.evaluate(()=>{ctrl.resolutionIntentWidget.value=JSON.stringify({v:1,lock:"none",target:null,action:{kind:"ratio",value:4/3}});render();});
   const active=root.locator('[data-handle="'+secondary+'"]');
   await active.focus();
   await page.evaluate(r=>{ctrl.resolutionIntentWidget.value=JSON.stringify({v:1,lock:"none",target:null,action:{kind:"ratio",value:r}});render();},ratio);
   assert.ok(await active.isVisible());
   assert.ok(await active.evaluate(el=>el===el.ownerDocument.activeElement));
   assert.ok(!(await root.locator('[data-handle="'+primary+'"]').isVisible()));
   await metricActions();
   await active.blur();
 }
 await page.evaluate(()=>{ctrl.resolutionIntentWidget.value=JSON.stringify({v:1,lock:"none",target:null,action:{kind:"ratio",value:4/3}});render();});
 const ratios=["1:1",...await root.locator(".rm-format-row button").allTextContents(),
   "1:11","1:12","1:13","1:14","19:1","20:1","21:1","22:1","23:1","24:1",
   "32:1","1:32","31.987:1","1:31.987"];
 for(const width of [560,600,720]){
   await root.evaluate((el,w)=>el.style.width=w+"px",width);
   for(const ratio of ratios){
     // Use actual rendered metric text, including the longest supported custom labels.
     await page.evaluate(label=>{const [a,b]=label.split(":").map(Number);ctrl.resolutionIntentWidget.value=JSON.stringify({v:1,lock:"none",target:null,action:{kind:"ratio",value:a/b}});render();},ratio);
     assert.equal(await root.locator('[data-value="ratio"]').textContent(),ratio);
     assert.ok(await root.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
     await metricActions();
   }
 }
 for(const zoom of [.5,2,4]){
   await root.evaluate((el,z)=>{el.style.transformOrigin="top left";el.style.transform="scale("+z+")";},zoom);
   for(const ratio of [4/3,1/32,32]){
     await page.evaluate(r=>{ctrl.resolutionIntentWidget.value=JSON.stringify({v:1,lock:"none",target:null,action:{kind:"ratio",value:r}});render();},ratio);
     await metricActions();
   }
 }
 await root.evaluate(el=>el.style.transform="");
 await control("compactToggleBtn").click();assert.equal(await root.getAttribute("data-compact"),"true");
 await mkdir("browser-artifacts",{recursive:true});
 // The real Linux host artifacts report Inter, sans-serif; exercise its
 // representative Windows fallback rather than the default serif fixture.
 const font='Inter, "Segoe UI", Arial, sans-serif';
 await root.evaluate((el,font)=>el.style.setProperty("--rm-font",font),font);
 for(const theme of ["dark","light","custom"]){
   await captureNmrGlyphs({page,surface:root,dir:"browser-artifacts",theme});
 }
 // Separate test-only process: normal host/browser rendering stays unchanged.
 // Strict RGB coverage is valid only after the actual calibration text
 // demonstrates that LCD subpixel rasterization is disabled.
 const grayscale=await chromium.launch({headless:true,args:["--disable-lcd-text"]});
 try {
   const gp=await grayscale.newPage({viewport:{width:1100,height:1200}});
   gp.on("pageerror",captureError);
   await gp.goto("http://127.0.0.1:8765/tests/browser/workspace.html");
   // Exercise the real pageerror event and the same assertion used at exit.
   // Consume only the intentionally generated control; any other error remains.
   const marker="RCR-M04 grayscale pageerror control";
   const expected=gp.waitForEvent("pageerror",{predicate:e=>e.message===marker,timeout:5000});
   await gp.evaluate(message=>{setTimeout(()=>{throw Error(message);},0);},marker);
   await expected;
   assert.ok(errors.includes(marker),"grayscale error must reach the shared collector");
   assert.throws(()=>assert.deepEqual(errors,[]),/RCR-M04 grayscale pageerror control/);
   errors.splice(errors.indexOf(marker),1);
   const surface=gp.locator("#host");
   await surface.evaluate((el,font)=>el.style.setProperty("--rm-font",font),font);
   await mkdir("browser-artifacts/grayscale",{recursive:true});
   for(const theme of ["dark","light","custom"]){
     await captureNmrGlyphs({page:gp,surface,dir:"browser-artifacts/grayscale",theme,controlled:true});
   }
 }finally{await grayscale.close();}
 assert.deepEqual(errors,[]);console.log("DOM workspace regression passed");
} finally{await browser.close();}
