import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser=await chromium.launch({headless:true});
try {
 const page=await browser.newPage({viewport:{width:1100,height:1200}});
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.route("**/scripts/app.js",r=>r.fulfill({contentType:"text/javascript",body:"export const app = {};"}));
 await page.goto("http://127.0.0.1:8765/tests/browser/workspace.html");
 await page.evaluate(async()=>{
 const {createWorkspaceView}=await import("/js/node/workspace_view.js");
        const { nodeLifecycleMethods } = await import("/js/node/resolution_master_node_lifecycle.js");
        const { canvasMethods } = await import("/js/canvas/resolution_master_canvas_methods.js");
        const { interactionMethods } = await import("/js/interaction/resolution_master_interaction_methods.js");
        const { DEFAULT_NODE_PROPERTIES } = await import("/js/node/default_node_properties.js");
        const { calculateScaleFactor, calculateScaledDimensions } = await import("/js/scaling/scaling_math.js");
        
        const { tooltips } = await import("/js/config/resolution_master_tooltips.js");
        globalThis.LiteGraph = { NODE_TITLE_HEIGHT: 30, NODE_SLOT_HEIGHT: 20, vueNodesMode: false };
        const root = document.querySelector("#host");
        const ctrl = Object.assign({}, nodeLifecycleMethods, canvasMethods, interactionMethods, {
            node: { size: [600, 830], min_size: [560, 200], pos: [0,0], flags: {}, inputs:[{name:"input_image",link:1}], intpos: {x:.5,y:.375},
                properties: {...DEFAULT_NODE_PROPERTIES, valueX:1024, valueY:768, autoDetect:true, autoResizeOnChange:true} },
            widthWidget: {value:1024}, heightWidget: {value:768}, batchSizeWidget:{value:1}, latentTypeWidget:{value:"latent_4x8"},
            controls:{}, icons:{}, tooltips,
            detectedDimensions:{width:1024,height:768},
            getAutoDetectLiveStatus(){return {code:"live",text:"Live: supported",textColor:"#9bd5bb"};},
            syncBackendFallbackWidgets(){},
            calculateScaleFactor(mode){return calculateScaleFactor(this.widthWidget.value,this.heightWidget.value,this.node.properties,mode);},
            calculateScalingPreview(mode){const p=this.node.properties;return calculateScaledDimensions(this.widthWidget.value,this.heightWidget.value,this.calculateScaleFactor(mode),p.preserveScalingRatio,p.preserveScalingSnap,p.snapValue);},
            updateRescaleValue(){this.node.properties.rescaleValue=this.calculateScaleFactor(this.node.properties.rescaleMode);},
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
 assert.equal(await root.locator(".rm-plot svg").count(),0);
 assert.equal(await root.locator(".rm-plot [role=slider]").count(),4);
 assert.equal(await root.getAttribute("data-compact"),"true");
 const metricActions=async()=>{
   const swap=control("swapBtn"),lock=control("megapixelLockBtn");
   assert.equal(await swap.count(),1);
   assert.equal(await root.locator(".rm-format-heading [data-control=swapBtn]").count(),0);
   assert.equal(await swap.textContent(),"");
   assert.equal(await swap.getAttribute("aria-label"),"Swap dimensions");
   assert.ok(await swap.getAttribute("title"));
   assert.equal(await root.locator(".rm-metric:has([data-value=ratio]) [data-control=swapBtn]").count(),1);
   assert.equal(await root.locator(".rm-metric:has([data-value=size]) [data-control=megapixelLockBtn]").count(),1);
   const a=await swap.boundingBox(),b=await lock.boundingBox(),ratio=await root.locator("[data-value=ratio]").boundingBox();
   assert.ok(a&&b&&ratio);
   assert.equal(a.x,b.x);assert.equal(a.width,b.width);assert.equal(a.height,b.height);
   assert.ok(a.y<b.y&&ratio.x+ratio.width<=a.x,"Swap must sit to the right of Target ratio, above the MP lock");
   return {a,b};
 };
 const compactActions=await metricActions();
 const before=await geom();await control("compactToggleBtn").click();assert.equal(await root.getAttribute("data-compact"),"false");assert.deepEqual(await geom(),before);
 assert.deepEqual(await metricActions(),compactActions);
 await control("megapixelLockBtn").click();await control("baseMP_20").click();await control("format_9:16").click();
 assert.equal((await state()).targetMP,20);assert.equal((await state()).ratio,9/16);
 await control("swapBtn").click();assert.equal((await state()).ratio,16/9);assert.equal((await state()).targetMP,20);
 await control("swapBtn").press("Enter");assert.equal((await state()).ratio,9/16);assert.equal((await state()).targetMP,20);
 await control("swapBtn").press("Space");assert.equal((await state()).ratio,16/9);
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
 await root.evaluate(el=>el.style.transform="");
 await page.setViewportSize({width:1100,height:1200});
 await page.evaluate(()=>{ctrl.node.properties.canvas_dots=false;render();});
 assert.equal(await root.locator(".rm-frame").getAttribute("data-dots"),"false");
 await page.evaluate(()=>{ctrl.node.properties.canvas_dots=true;render();});
 await control("baseMPSlider").press("Home");assert.equal((await state()).targetMP,.1);
 await control("baseMPSlider").press("End");assert.equal((await state()).targetMP,30);
 await control("tab_resolution").press("ArrowRight");assert.equal(await control("tab_scaling").getAttribute("aria-selected"),"true");assert.ok(await control("scaleSlider").isVisible());
 await control("tab_automation").click();assert.ok(await control("autoDetectToggle").isVisible());
 for(const width of [560,600,720]){await root.evaluate((el,w)=>el.style.width=w+"px",width);assert.ok(await root.evaluate(el=>el.scrollWidth<=el.clientWidth+1));await metricActions();}
 await control("compactToggleBtn").click();assert.equal(await root.getAttribute("data-compact"),"true");
 assert.deepEqual(errors,[]);console.log("DOM workspace regression passed");
} finally{await browser.close();}
