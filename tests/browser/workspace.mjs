import { compareReference } from "./approved-reference.mjs";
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
        
        const { tooltips } = await import("/js/config/resolution_master_tooltips.js");
        globalThis.LiteGraph = { NODE_TITLE_HEIGHT: 30, NODE_SLOT_HEIGHT: 20, vueNodesMode: false };
        const canvas = document.querySelector("canvas");
        const ctrl = Object.assign({}, drawingMethods, nodeLifecycleMethods, canvasMethods, interactionMethods, {
            node: { size: [600, 830], min_size: [560, 200], pos: [0,0], flags: {}, inputs:[{name:"input_image",link:1}], intpos: {x:.5,y:.375},
                properties: {...DEFAULT_NODE_PROPERTIES, valueX:1024, valueY:768, autoDetect:true, autoResizeOnChange:true} },
            widthWidget: {value:1024}, heightWidget: {value:768}, batchSizeWidget:{value:1}, latentTypeWidget:{value:"latent_4x8"},
            collapsedSections:{extraControls:false}, controls:{}, icons:{}, tooltips,
            detectedDimensions:{width:1024,height:768},
            getAutoDetectLiveStatus(){return {code:"live",text:"Live: supported",textColor:"#9bd5bb"};},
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

        }
        canvas.addEventListener("pointerdown",e=>{
            const rect=canvas.getBoundingClientRect();
            ctrl.handleMouseDown({canvasX:(e.clientX-rect.left)*ctrl.node.size[0]/rect.width,
                canvasY:(e.clientY-rect.top)*ctrl.node.size[1]/rect.height},null,null);
        });
        globalThis.ctrl=ctrl;globalThis.render=render;
        ctrl.updateRescaleValue();render();
    });
    const snapshot=()=>page.evaluate(()=>({size:[...ctrl.node.size],controls:ctrl.controls,properties:ctrl.node.properties}));
    const mandatory=["canvas2d","canvas2dRightHandle","canvas2dTopHandle","widthValueArea","heightValueArea","batchSizeValueArea","latValueArea","headerLatValueArea","categoryDropdown","presetDropdown","baseWidthValueArea","baseHeightValueArea","baseWidthUpBtn","baseHeightDownBtn","aspectLockBtn","swapBtn","snapStepDropdown","scaleSlider","scaleValueArea","scaleBtn","upscaleRadio","resolutionDropdown","resolutionValueArea","resolutionBtn","resolutionRadio","megapixelsSlider","megapixelsValueArea","megapixelsBtn","megapixelsRadio","preserveScalingRatioCheckbox","preserveScalingSnapCheckbox","autoDetectToggle","detectedInfo","autoFitBtn","autoFitCheckbox","autoResizeBtn","autoResizeCheckbox","autoSnapBtn","autoSnapCheckbox","autoCalcBtn","customCalcCheckbox","menuBtn"];
    async function clickControl(name){
        const {size,controls}=await snapshot(),box=await page.locator("canvas").boundingBox(),hit=controls[name];
        assert.ok(hit,name+" missing");
        await page.mouse.click(box.x+(hit.x+hit.w/2)*box.width/size[0],box.y+(hit.y+hit.h/2)*box.height/size[1]);
    }
    await mkdir("browser-artifacts",{recursive:true});
    for(const width of [560,600,720]){
        await page.evaluate(w=>{ctrl.node.size[0]=w;render();},width);
        const state=await snapshot(),c=state.controls;
        assert.ok(mandatory.every(key=>c[key]),"all reference functions must be visible simultaneously");
        assert.ok(!Object.keys(c).some(k=>k.startsWith("view_")),"tabs must not exist");
        for(const [name,box] of Object.entries(c)){
            assert.ok(box.w>0&&box.h>0&&box.x>=0&&box.y>=0&&box.x+box.w<=width+1&&box.y+box.h<=state.size[1]+1,JSON.stringify({name,box,width,height:state.size[1]}));
        }
        assert.ok(c.canvas2d.x+c.canvas2d.w+8<c.widthValueArea.x);
        assert.ok(c.categoryDropdown.x<c.scaleSlider.x&&c.scaleSlider.x<c.autoFitBtn.x);
        // Compare the actual rendered pixels with the owner-approved reference's
        // sampled visual fingerprint at every supported width, not just hit boxes.
        const samples=await page.evaluate(()=>{
            const canvas=document.querySelector("canvas"),ctx=canvas.getContext("2d");
            const scale=canvas.width/ctrl.node.size[0],start=(ctrl.getManualContentStartY()+1)*scale;
            const crop={x:Math.round(scale),y:Math.round(start),w:canvas.width-2*Math.round(scale),h:canvas.height-Math.round(start)-Math.round(scale)};
            const {data}=ctx.getImageData(crop.x,crop.y,crop.w,crop.h);
            const out=[];
            for(let y=0;y<21;y++)for(let x=0;x<16;x++){
                const sum=[0,0,0];let count=0;
                for(let py=Math.floor(y*crop.h/21);py<Math.floor((y+1)*crop.h/21);py++)for(let px=Math.floor(x*crop.w/16);px<Math.floor((x+1)*crop.w/16);px++){
                    const i=(py*crop.w+px)*4;for(let c=0;c<3;c++)sum[c]+=data[i+c];count++;
                }
                out.push(...sum.map(v=>v/count));
            }
            return out;
        });
        const comparison=compareReference(samples);
        console.log("Approved reference fingerprint",width,comparison);
        assert.ok(comparison.mean<8 && comparison.regions.every(v=>v<12),JSON.stringify(comparison));
        await page.locator("canvas").screenshot({path:"browser-artifacts/reference-"+width+".png"});
    }
    await page.evaluate(()=>{ctrl.node.size[0]=600;render();});
    await clickControl("aspectLockBtn");
    assert.equal((await snapshot()).properties.aspectLock,true);
    await clickControl("baseWidthUpBtn");
    let dims=await page.evaluate(()=>[ctrl.widthWidget.value,ctrl.heightWidget.value]);
    assert.equal(dims[0]*3,dims[1]*4);
    await clickControl("aspectLockBtn");
    await clickControl("baseHeightDownBtn");
    let unlocked=await page.evaluate(()=>[ctrl.widthWidget.value,ctrl.heightWidget.value]);
    assert.equal(unlocked[0],dims[0]);assert.ok(unlocked[1]<dims[1]);
    await clickControl("baseWidthValueArea");
    assert.equal(await page.evaluate(()=>globalThis.lastValueControl),"widthValueArea");
    await clickControl("upscaleRadio");
    assert.equal((await snapshot()).properties.rescaleMode,"manual");
    await clickControl("autoSnapCheckbox");
    assert.equal((await snapshot()).properties.autoSnapOnChange,true);
    await page.evaluate(()=>{ctrl.node.properties.selectedCategory=null;render();});
    await clickControl("customCalcCheckbox");
    assert.equal((await snapshot()).properties.useCustomCalc,false);
    await page.evaluate(()=>{ctrl.node.properties.selectedCategory="Standard";ctrl.node.properties.aspectLock=false;ctrl.node.size[0]=600;document.querySelector("#host").style.transform="scale(.75)";document.querySelector("#host").style.transformOrigin="top left";render();});
    await clickControl("resolutionRadio");
    assert.equal((await snapshot()).properties.rescaleMode,"resolution");
    await page.evaluate(()=>{document.querySelector("#host").style.transform="";globalThis.lightBackground=true;render();});
    await page.locator("canvas").screenshot({path:"browser-artifacts/reference-light-host.png"});
    assert.deepEqual(errors,[]);
    console.log("Chromium: all reference controls, geometry, ratio lock, numeric edit, output selection, automation, disabled state and zoom passed.");
} finally {
    await browser.close();
}
