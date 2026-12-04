import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const browser = await chromium.launch({ headless: true });
try {
    const page = await browser.newPage({ viewport: { width: 1000, height: 1100 }, deviceScaleFactor: 2 });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/scripts/app.js", route => route.fulfill({ contentType: "text/javascript", body: "export const app = {};" }));
    await page.goto("http://127.0.0.1:8765/tests/browser/workspace.html");
    await page.evaluate(async () => {
        const { drawingMethods } = await import("/js/drawing/resolution_master_draw_methods.js");
        const { nodeLifecycleMethods } = await import("/js/node/resolution_master_node_lifecycle.js");
        const { canvasMethods } = await import("/js/canvas/resolution_master_canvas_methods.js");
        const { interactionMethods } = await import("/js/interaction/resolution_master_interaction_methods.js");
        const { DEFAULT_NODE_PROPERTIES } = await import("/js/node/default_node_properties.js");
        const { calculateScaleFactor, calculateScaledDimensions } = await import("/js/scaling/scaling_math.js");
        const { syncViewNavigation, removeViewNavigation } = await import("/js/node/vue_view_navigation.js");
        const { tooltips } = await import("/js/config/resolution_master_tooltips.js");
        globalThis.LiteGraph = { NODE_TITLE_HEIGHT: 30, NODE_SLOT_HEIGHT: 20, vueNodesMode: false };
        const canvas = document.querySelector("canvas");
        const ctrl = Object.assign({}, drawingMethods, nodeLifecycleMethods, canvasMethods, interactionMethods, {
            node: { size: [330, 600], min_size: [330, 200], pos: [0,0], flags: {}, intpos: {x:.5,y:.375},
                properties: {...DEFAULT_NODE_PROPERTIES, valueX:1024, valueY:768, autoDetect:true, autoResizeOnChange:true} },
            widthWidget: {value:1024}, heightWidget: {value:768}, batchSizeWidget:{value:1}, latentTypeWidget:{value:"latent_4x8"},
            collapsedSections:{extraControls:false}, controls:{}, icons:{}, tooltips,
            detectedDimensions:{width:1024,height:768},
            getAutoDetectLiveStatus(){return {text:"Live input",textColor:"#9bd5bb"};},
            syncBackendFallbackWidgets(){},
            calculateScaleFactor(mode){return calculateScaleFactor(this.widthWidget.value,this.heightWidget.value,this.node.properties,mode);},
            calculateScalingPreview(mode){const p=this.node.properties;return calculateScaledDimensions(this.widthWidget.value,this.heightWidget.value,this.calculateScaleFactor(mode),p.preserveScalingRatio,p.preserveScalingSnap,p.snapValue);},
            updateRescaleValue(){this.node.properties.rescaleValue=this.calculateScaleFactor(this.node.properties.rescaleMode);},
            requestCanvasUpdate(){render();},
            customValueDialogManager:{showCustomValueDialog(key){globalThis.lastValueControl=key;}}
        });
        function render(){
            const w=ctrl.node.size[0], h=ctrl.calculateNeededHeight();
            ctrl.node.size[1]=h;
            canvas.width=w*2;canvas.height=h*2;canvas.style.width=w+"px";canvas.style.height=h+"px";
            const ctx=canvas.getContext("2d");ctx.scale(2,2);
            ctx.fillStyle=globalThis.lightBackground?"#f0f0f0":"#303238";ctx.fillRect(0,0,w,h);
            ctrl.drawInterface(ctx);
            if (globalThis.nativeNav) syncViewNavigation(ctrl,canvas,w,h);
            else removeViewNavigation(ctrl);
        }
        canvas.addEventListener("pointerdown",e=>{
            const rect=canvas.getBoundingClientRect();
            ctrl.handleMouseDown({canvasX:(e.clientX-rect.left)*ctrl.node.size[0]/rect.width,
                canvasY:(e.clientY-rect.top)*ctrl.node.size[1]/rect.height},null,null);
        });
        globalThis.ctrl=ctrl;globalThis.render=render;
        ctrl.updateRescaleValue();render();
    });
    const snapshot = () => page.evaluate(() => ({ size:[...ctrl.node.size], view:ctrl.activeManualView||"size", controls:ctrl.controls, properties:ctrl.node.properties }));
    // Pixel-level invariants: the plot, outputs and status must remain visually
    // identical when only the active view changes. The screenshot is real Canvas2D.
    const visualInvariants = () => page.evaluate(async () => {
        const canvas = document.querySelector("canvas");
        const ctx = canvas.getContext("2d");
        const navTop = Math.round((ctrl.controls.view_size.y - 3) * 2);
        const footerTop = canvas.height - 64 * 2;
        const hash = async (y, h) => {
            const bytes = ctx.getImageData(0, y, canvas.width, h).data;
            const digest = await crypto.subtle.digest("SHA-256", bytes);
            return Array.from(new Uint8Array(digest)).join(",");
        };
        return [await hash(0, navTop), await hash(footerTop, canvas.height-footerTop)];
    });
    async function clickControl(name) {
        const box = await page.locator("canvas").boundingBox();
        const { size, controls } = await snapshot();
        const hit = controls[name]; assert.ok(hit, name + " missing");
        await page.mouse.click(box.x+(hit.x+hit.w/2)*box.width/size[0],box.y+(hit.y+hit.h/2)*box.height/size[1]);
    }
    await mkdir("browser-artifacts", { recursive: true });
    for (const width of [330, 450, 620]) {
        await page.evaluate(w=>{ctrl.node.size[0]=w;render();},width);
        let before=await snapshot();
        const height=before.size[1];
        const visualBefore=await visualInvariants();
        for (const view of ["size","scale","auto"]) {
            await clickControl("view_"+view);
            const state=await snapshot();
            assert.equal(state.view,view);
            assert.equal(state.size[1],height,"workspace height changed");
            assert.equal(state.controls.view_size.y,before.controls.view_size.y,"navigation moved");
            assert.deepEqual(state.properties,before.properties,"tab changed workflow settings");
            assert.deepEqual(await visualInvariants(),visualBefore,"plot/outputs or status changed visually when switching tabs");
            for (const [name,box] of Object.entries(state.controls)) {
                if (name.startsWith("compact")) continue;
                assert.ok(box.w>0 && box.h>0 && box.x>=0 && box.x+box.w<=width && box.y+box.h<=height,JSON.stringify({name,box,width,height}));
            }
            const c=state.controls;
            assert.ok(c.canvas2d.x+c.canvas2d.w+10<c.widthValueArea.x,"plot overlaps outputs");
            if(view==="scale") assert.ok(c.scaleSlider.w>=120,"scale slider is too narrow");
            if(width===330) await page.locator("canvas").screenshot({path:"browser-artifacts/"+view+".png"});
        }
    }
    await page.evaluate(()=>{ctrl.node.size[0]=330;document.querySelector("#host").style.transform="scale(.75)";document.querySelector("#host").style.transformOrigin="top left";render();});
    await clickControl("view_size");
    assert.equal((await snapshot()).view,"size");
    await clickControl("view_auto");
    assert.equal((await snapshot()).view,"auto");
    await page.evaluate(()=>{document.querySelector("#host").style.transform="";ctrl.node.properties.selectedCategory=null;render();});
    await clickControl("customCalcCheckbox");
    assert.equal((await snapshot()).properties.useCustomCalc,false);
    await clickControl("view_scale");
    await clickControl("upscaleRadio");
    assert.equal((await snapshot()).properties.rescaleMode,"manual");
    await clickControl("widthValueArea");
    assert.equal(await page.evaluate(()=>globalThis.lastValueControl),"widthValueArea");
    await page.evaluate(()=>{globalThis.nativeNav=true;globalThis.lightBackground=true;render();});
    const scale=page.getByRole("button",{name:"Scale view"});
    await scale.focus();
    await scale.press("ArrowRight");
    assert.equal((await snapshot()).view,"auto");
    assert.equal(await page.getByRole("button",{name:"Auto view"}).getAttribute("aria-pressed"),"true");
    await page.getByRole("button",{name:"Size view"}).click();
    assert.equal((await snapshot()).view,"size");
    await page.locator("#host").screenshot({path:"browser-artifacts/native-light.png"});
    await page.evaluate(()=>{ctrl.collapsedSections.extraControls=true;render();});
    assert.equal(await page.getByRole("group",{name:/Resolution Master workspace/}).count(),0);
    assert.deepEqual(errors,[]);
    console.log("Chromium: workspace clicks, size stability, hit bounds, output isolation, disabled state, keyboard and native cleanup passed.");
} finally {
    await browser.close();
}
