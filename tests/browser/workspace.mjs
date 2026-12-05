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
        function render(){
            const w=ctrl.node.size[0], h=ctrl.calculateNeededHeight();
            ctrl.node.size[1]=h;
            canvas.width=w*2;canvas.height=h*2;canvas.style.width=w+"px";canvas.style.height=h+"px";
            const ctx=canvas.getContext("2d");ctx.scale(2,2);
            ctx.fillStyle=globalThis.lightBackground?"#f0f0f0":"#303238";ctx.fillRect(0,0,w,h);
            // Observe real canvas calls in logical coordinates, independent of DPR,
            // fractional edges and antialiasing. Keep all actual painting intact.
            const proto=CanvasRenderingContext2D.prototype;
            const scale=w/600, top=ctrl.getManualContentStartY()+scale;
            const same=(a,b)=>Math.abs(a-b)<1e-6;
            let shellPath=false,shellFills=0;
            ctx.beginPath=function(){shellPath=false;return proto.beginPath.call(this);};
            ctx.roundRect=function(x,y,rw,rh,radii){
                shellPath=same(x,scale)&&same(y,top)&&same(rw,598*scale);
                return proto.roundRect.call(this,x,y,rw,rh,radii);
            };
            ctx.fill=function(...args){
                if(shellPath&&!(args[0] instanceof Path2D))shellFills++;
                return proto.fill.apply(this,args);
            };
            ctx.stroke=function(...args){
                if(shellPath&&!(args[0] instanceof Path2D))throw Error("Workspace shell must not be stroked");
                return proto.stroke.apply(this,args);
            };
            ctx.fillText=function(text,...args){
                if(text==="Resolution Master"||text==="Control image resolution, aspect ratio, and scaling")throw Error("Native title must not be duplicated");
                return proto.fillText.call(this,text,...args);
            };
            ctx.createLinearGradient=ctx.createRadialGradient=ctx.createConicGradient=()=>{throw Error("Workspace must use flat fills");};
            ctrl.drawInterface(ctx);
            if(shellFills!==0)throw Error("Workspace must leave the native node body visible");
            globalThis.syncAccessibility?.();
        }
        ctrl.workspaceSurface={requestDraw:render};
        const point=e=>{const rect=canvas.getBoundingClientRect();return {canvasX:(e.clientX-rect.left)*ctrl.node.size[0]/rect.width,canvasY:(e.clientY-rect.top)*ctrl.node.size[1]/rect.height,buttons:e.buttons,shiftKey:e.shiftKey,clientX:e.clientX,clientY:e.clientY};};
        canvas.addEventListener("pointerdown",e=>{ctrl.handleMouseDown(point(e),null,null);if(ctrl.activeDrag)canvas.setPointerCapture(e.pointerId);});
        canvas.addEventListener("pointermove",e=>{if(ctrl.activeDrag)ctrl.handleMouseMove(point(e),null,null);});
        canvas.addEventListener("pointerup",e=>{if(ctrl.activeDrag){ctrl.handleMouseMove({...point(e),buttons:1},null,null);ctrl.handleMouseUp(e);}});
        const {syncReferenceAccessibility}=await import("/js/node/reference_accessibility.js");
        globalThis.syncAccessibility=()=>syncReferenceAccessibility(ctrl,canvas,ctrl.node.size[0],ctrl.node.size[1]);
        globalThis.ctrl=ctrl;globalThis.render=render;
        ctrl.updateRescaleValue();render();
    });
    const snapshot=()=>page.evaluate(()=>({size:[...ctrl.node.size],controls:ctrl.controls,properties:ctrl.node.properties,format:ctrl.getFormatState(),frame:ctrl.formatGeometry.frame,plot:ctrl.formatGeometry.plot}));
    const pointFor=async name=>{
        const {size,controls}=await snapshot(),box=await page.locator("canvas").boundingBox(),hit=controls[name];
        assert.ok(hit,name+" missing");
        return {x:box.x+(hit.x+hit.w/2)*box.width/size[0],y:box.y+(hit.y+hit.h/2)*box.height/size[1]};
    };
    async function clickControl(name){const p=await pointFor(name);await page.mouse.click(p.x,p.y);}
    const startup=await snapshot();
    assert.equal(startup.properties.section_extraControls_collapsed,true);
    assert.ok(startup.controls.baseMPSlider&&!startup.controls.tab_resolution);
    assert.ok(startup.plot.h>184*startup.size[0]/600,"Compact editor must use recovered title space");
    for(const key of ["headerLatValueArea","compactToggleBtn","menuBtn","liveHeaderBtn"]){
        const r=startup.controls[key];assert.ok(r,key);assert.ok(r.y+r.h<startup.plot.y,key+" overlaps editor");
    }
    await page.getByRole("button",{name:"Expand workspace",exact:true}).press("Enter");
    assert.equal((await snapshot()).properties.section_extraControls_collapsed,false);
    assert.ok(startup.controls.compactToggleBtn.x<startup.controls.liveHeaderBtn.x);
    assert.ok(startup.controls.liveHeaderBtn.x<startup.controls.headerLatValueArea.x);
    assert.ok(startup.controls.headerLatValueArea.x<startup.controls.menuBtn.x);
    const permanent=["formatHandleX","formatHandleY","format_1:1","format_4:3","format_9:16","formatCustomBtn","swapBtn","megapixelLockBtn","tab_resolution","tab_scaling","tab_automation","widthValueArea","heightValueArea","batchSizeValueArea","headerLatValueArea","menuBtn"];
    const perTab={
        resolution:["baseMPValueArea","baseMPSlider","baseMP_20","baseMP_30","categoryDropdown","presetDropdown","baseAlignmentDropdown","aspectLockBtn"],
        scaling:["scaleSlider","scaleValueArea","scaleBtn","upscaleRadio","resolutionDropdown","resolutionValueArea","resolutionBtn","resolutionRadio","megapixelsSlider","megapixelsValueArea","megapixelsBtn","megapixelsRadio","preserveScalingRatioCheckbox","preserveScalingSnapCheckbox","snapStepDropdown"],
        automation:["autoDetectToggle","detectedInfo","autoFitBtn","autoFitCheckbox","autoResizeBtn","autoResizeCheckbox","autoSnapBtn","autoSnapCheckbox","autoCalcBtn","customCalcCheckbox"]
    };
    const tabs=Object.keys(perTab);
    await mkdir("browser-artifacts",{recursive:true});
    for(const width of [560,600,720]){
        await page.evaluate(w=>{ctrl.node.size[0]=w;render();},width);
        let height=null,frame=null;
        for(const tab of tabs){
            await clickControl("tab_"+tab);
            const state=await snapshot(),c=state.controls;
            assert.ok(permanent.every(k=>c[k]),"permanent format controls are missing");
            assert.ok(state.plot.h>184*width/600,"Expanded editor must use recovered title space");
            assert.equal(Object.keys(c).filter(k=>k.startsWith("format_")).length,25);
            assert.ok(perTab[tab].every(k=>c[k]),"missing "+tab+" controls");
            for(const other of tabs.filter(t=>t!==tab))assert.ok(perTab[other].every(k=>!c[k]),"stale "+other+" hitbox");
            for(const [name,box] of Object.entries(c))assert.ok(box.w>0&&box.h>0&&box.x>=0&&box.y>=0&&box.x+box.w<=width+1&&box.y+box.h<=state.size[1]+1,JSON.stringify({name,box,width,height:state.size[1]}));
            if(height===null){height=state.size[1];frame=state.frame;}
            else {assert.equal(state.size[1],height);assert.deepEqual(state.frame,frame);}
            await page.locator("canvas").screenshot({path:"browser-artifacts/"+tab+"-"+width+".png"});
        }
    }
    await page.evaluate(()=>{ctrl.node.size[0]=600;render();});
    await clickControl("tab_resolution");
    await clickControl("format_4:3");
    await clickControl("baseMP_1");
    const initial=await snapshot();
    await clickControl("baseMP_20");
    const large=await snapshot();
    assert.deepEqual(initial.frame,large.frame,"MP changes must leave the visual frame pixel-identical");
    assert.equal(large.format.targetMP,20);
    assert.ok(Math.abs(large.format.actualMP-20)<.5);
    assert.equal(initial.properties.targetMegapixels,large.properties.targetMegapixels,"base and scaling target must be separate");
    await clickControl("baseMP_30");
    assert.equal((await snapshot()).format.targetMP,30);
    await clickControl("baseMP_0.1");
    assert.equal((await snapshot()).format.targetMP,.1);
    await clickControl("baseMP_2");
    await clickControl("megapixelLockBtn");
    assert.equal((await snapshot()).format.locked,true);
    await clickControl("format_9:16");
    const portrait=await snapshot();
    assert.equal(portrait.format.targetMP,2);assert.equal(portrait.format.ratio,9/16);
    assert.ok(Math.abs(portrait.format.actualMP-2)<.15);
    await clickControl("swapBtn");
    const landscape=await snapshot();
    assert.equal(landscape.format.ratio,16/9);assert.equal(landscape.format.targetMP,2);
    assert.deepEqual([landscape.format.width,landscape.format.height],[portrait.format.height,portrait.format.width]);
    const handle=await pointFor("formatHandleY");
    await page.mouse.click(handle.x,handle.y);
    assert.deepEqual((await snapshot()).format,landscape.format,"simple handle click must not resize");
    await page.mouse.move(handle.x,handle.y);await page.mouse.down();await page.mouse.move(handle.x,handle.y+20,{steps:5});await page.mouse.up();
    const dragged=await snapshot();
    assert.notEqual(dragged.format.ratio,landscape.format.ratio);assert.equal(dragged.format.targetMP,2);
    await clickControl("format_4:3");
    await clickControl("megapixelLockBtn");
    const unlocked=await snapshot();
    await clickControl("format_1:1");
    const square=await snapshot();
    assert.ok(Math.abs(Math.max(square.format.width,square.format.height)-Math.max(unlocked.format.width,unlocked.format.height))<=128);
    await clickControl("tab_scaling");
    await clickControl("upscaleRadio");
    assert.equal((await snapshot()).properties.rescaleMode,"manual");
    await clickControl("tab_automation");
    await clickControl("autoSnapCheckbox");
    assert.equal((await snapshot()).properties.autoSnapOnChange,true);
    await page.evaluate(()=>{ctrl.node.properties.selectedCategory=null;render();});
    await clickControl("customCalcCheckbox");
    assert.equal((await snapshot()).properties.useCustomCalc,false);
    await page.evaluate(()=>{ctrl.node.properties.selectedCategory="Standard";document.querySelector("#host").style.transform="scale(.75)";document.querySelector("#host").style.transformOrigin="top left";render();});
    await clickControl("tab_scaling");await clickControl("resolutionRadio");
    assert.equal((await snapshot()).properties.rescaleMode,"resolution");
    await page.getByRole("button",{name:"Aspect ratio 16:9",exact:true}).focus();
    await page.getByRole("button",{name:"Aspect ratio 16:9",exact:true}).press("Enter");
    assert.equal((await snapshot()).format.ratio,16/9);
    await page.getByRole("tab",{name:"Resolution",exact:true}).focus();
    await page.getByRole("tab",{name:"Resolution",exact:true}).press("Enter");
    assert.ok((await snapshot()).controls.baseMPSlider);
    await page.getByRole("tab",{name:"Resolution",exact:true}).press("ArrowRight");
    assert.equal(await page.getByRole("tab",{name:"Scaling",exact:true}).getAttribute("aria-selected"),"true");
    await page.getByRole("tab",{name:"Scaling",exact:true}).press("Home");
    await page.evaluate(()=>{ctrl.setBaseTargetMP(.1);ctrl.selectFormatRatio(4/3);});
    const beforeReject=await snapshot();
    await page.evaluate(()=>ctrl.setBaseAlignment(1024));
    assert.deepEqual((await snapshot()).format,beforeReject.format);
    assert.match(await page.getByRole("status").textContent(),/Incompatible/);
    await page.getByRole("slider",{name:"Base target megapixels",exact:true}).press("End");
    assert.equal((await snapshot()).format.targetMP,30);
    // Compact shares controls and state; exercise both pointer and keyboard.
    await page.evaluate(()=>{document.querySelector("#host").style.transform="none";ctrl.setBaseTargetMP(2);ctrl.selectFormatRatio(4/3);render();});
    for(const width of [560,600,720]){
        await page.evaluate(w=>{ctrl.node.size[0]=w;render();},width);
        await clickControl("tab_scaling");
        const full=await snapshot(),fullToggle=full.controls.compactToggleBtn;
        await clickControl("compactToggleBtn");
        const short=await snapshot();
        assert.ok(short.size[1]<full.size[1]*.65);
        assert.deepEqual(short.controls.compactToggleBtn,fullToggle);
        assert.deepEqual(short.plot,full.plot);
        assert.deepEqual(short.frame,full.frame);
        const stable=Object.keys(full.controls).filter(k=>k.startsWith("format_")||k.startsWith("formatHandle")||["formatCustomBtn","swapBtn","megapixelLockBtn","widthValueArea","heightValueArea","batchSizeValueArea","headerLatValueArea"].includes(k));
        for(const key of stable)assert.deepEqual(short.controls[key],full.controls[key],key+" must not move");
        assert.ok(!full.controls.latValueArea&&!short.controls.latValueArea,"Latent selector must occur only once");
        const lock=page.getByRole("button",{name:"Lock megapixels",exact:true});
        assert.equal(await lock.count(),1);
        assert.equal(await lock.getAttribute("aria-pressed"),String(short.format.locked));
        assert.deepEqual(short.format,full.format);
        for(const [key,value] of Object.entries(full.properties))if(!["section_extraControls_collapsed","workspaceExpandedHeight"].includes(key))assert.deepEqual(short.properties[key],value,key);
        assert.equal(Object.keys(short.controls).filter(k=>k.startsWith("format_")).length,25);
        assert.ok(["baseMPSlider","baseMPValueArea","megapixelLockBtn","headerLatValueArea","formatHandleX","formatHandleY","autoDetectToggle","swapBtn","formatCustomBtn"].every(k=>short.controls[k]));
        assert.ok(!Object.keys(short.controls).some(k=>k.startsWith("tab_")||k.startsWith("baseMP_")||["latValueArea","scaleSlider","categoryDropdown","baseAlignmentDropdown"].includes(k)));
        for(const [name,r] of Object.entries(short.controls))assert.ok(r.w>0&&r.h>0&&r.x>=0&&r.y>=0&&r.x+r.w<=width+1&&r.y+r.h<=short.size[1]+1,name);
        assert.equal(await page.getByRole("tablist").count(),0);
        await page.locator("canvas").screenshot({path:"browser-artifacts/compact-"+width+".png"});
        const expand=page.getByRole("button",{name:"Expand workspace",exact:true});
        await expand.focus();await expand.press("Enter");
        const restored=await snapshot();
        assert.equal(restored.size[1],full.size[1]);
        assert.deepEqual(restored.format,full.format);
        assert.ok(restored.controls.scaleSlider);
        assert.equal(await page.getByRole("tab",{name:"Scaling"}).getAttribute("aria-selected"),"true");
        assert.equal(await page.getByRole("button",{name:"Compact workspace",exact:true}).getAttribute("aria-expanded"),"true");
    }
    await clickControl("tab_resolution");
    await page.getByRole("button",{name:"Compact workspace",exact:true}).press("Enter");
    await page.getByRole("slider",{name:"Base target megapixels",exact:true}).press("End");
    const compactLarge=await snapshot();
    assert.equal(compactLarge.format.targetMP,30);
    await page.getByRole("slider",{name:"Base target megapixels",exact:true}).press("Home");
    assert.equal((await snapshot()).format.targetMP,.1);
    assert.deepEqual((await snapshot()).frame,compactLarge.frame);
    await clickControl("megapixelLockBtn");
    await clickControl("format_9:16");
    const compactPortrait=await snapshot();
    assert.equal(compactPortrait.format.ratio,9/16);
    assert.equal(compactPortrait.format.targetMP,.1);
    await clickControl("swapBtn");
    assert.equal((await snapshot()).format.ratio,16/9);
    // Real pointer modifier and compact warning details.
    const snapHandle=await pointFor("formatHandleX");
    await page.keyboard.down("Shift");await page.mouse.move(snapHandle.x,snapHandle.y);await page.mouse.down();await page.mouse.move(snapHandle.x-30,snapHandle.y,{steps:5});await page.mouse.up();await page.keyboard.up("Shift");
    const snapped=await snapshot();
    const isPreset=await page.evaluate(async ratio=>{const {FORMAT_PRESETS,parseRatio}=await import("/js/canvas/format_model.js");return FORMAT_PRESETS.some(s=>Math.abs(parseRatio(s)-ratio)<1e-8);},snapped.format.ratio);
    assert.ok(isPreset,"Shift drag must end on a standard format");
    assert.notEqual(snapped.format.ratio,16/9,"Shift drag must actually change the format");
    await page.evaluate(()=>ctrl.formatFailure("Incompatible target / alignment — reduce alignment or change target"));
    await clickControl("workspaceStatusBtn");
    await page.getByRole("dialog",{name:"Resolution Master status"}).waitFor();
    assert.match(await page.getByRole("dialog",{name:"Resolution Master status"}).textContent(),/Incompatible target/);
    await page.getByRole("button",{name:"Close",exact:true}).click();
    await clickControl("compactToggleBtn");
    assert.equal((await snapshot()).format.targetMP,.1);
    assert.ok((await snapshot()).controls.baseMP_20);
    assert.equal(await page.getByRole("slider",{name:"Base target megapixels",exact:true}).count(),1);
    // The alternate slider renderer also uses the native title and keeps its actions.
    await page.evaluate(()=>{ctrl.node.properties.mode="Manual Sliders";render();});
    const sliderControls=await page.evaluate(()=>Object.keys(ctrl.controls));
    for(const key of ["widthSlider","heightSlider","menuBtn","compactHelpBtn"])assert.ok(sliderControls.includes(key),key);
    await page.locator("canvas").screenshot({path:"browser-artifacts/manual-sliders.png"});
    // Check actual rendered CSS rather than just searching source strings.
    const dialogs=await page.evaluate(async()=>{
        const flat=root=>[root,...root.querySelectorAll("*")].every(el=>!getComputedStyle(el).backgroundImage.includes("gradient("));
        ctrl.showHelpDialog();
        const help=flat(ctrl.helpDialog);
        ctrl.closeHelpDialog();
        const {CustomValueDialogManager}=await import("/js/dialogs/custom_value_dialog_manager.js");
        const manager=new CustomValueDialogManager(ctrl,{});
        manager.showCustomValueDialog("widthValueArea",{clientX:100,clientY:100});
        const numeric=flat(manager.customInputDialog);
        manager.closeCustomInputDialog();
        return {help,numeric};
    });
    assert.deepEqual(dialogs,{help:true,numeric:true});
    // Exercise both host token families without changing geometry.
    const themeCheck=await page.evaluate(async()=>{
        const {resolveCanvasTheme}=await import("/js/drawing/canvas_theme.js");
        const canvas=document.querySelector("canvas"),ctx=canvas.getContext("2d");
        const root=document.documentElement;
        root.style.setProperty("--input","#e3e9ee");
        root.style.setProperty("--foreground","#152334");
        root.style.setProperty("--primary","#345789");
        root.style.setProperty("--node-widget-radius","3px");
        canvas.style.fontFamily="monospace";
        Object.assign(LiteGraph,{vueNodesMode:false,WIDGET_BGCOLOR:"#123456",WIDGET_TEXT_COLOR:"#cdefff",DEFAULT_FONT:"serif"});
        const classic=resolveCanvasTheme(ctx);
        LiteGraph.vueNodesMode=true;
        const vue=resolveCanvasTheme(ctx);
        root.style.setProperty("--input","#fafafa");
        const changed=resolveCanvasTheme(ctx);
        ctrl.node.properties.mode="Manual";
        render();
        return {classic:[classic.field,classic.text,classic.fontFamily],vue:[vue.field,vue.text,vue.accent,vue.radius,vue.fontFamily],changed:changed.field};
    });
    assert.deepEqual(themeCheck,{classic:["#123456","#cdefff","serif"],vue:["#e3e9ee","#152334","#345789",3,"monospace"],changed:"#fafafa"});
    // Real Canvas rendering of low-contrast custom CSS, including selected
    // state, frame, slider and transparent native shell. No geometry changes.
    const customPaint=await page.evaluate(async()=>{
        const {resolveCanvasTheme,contrastRatio}=await import("/js/drawing/canvas_theme.js");
        const canvas=document.querySelector("canvas");
        const root=document.documentElement;
        const before=JSON.stringify(ctrl.controls);
        root.style.setProperty("--input","#e1e1e1");
        root.style.setProperty("--foreground","#171718");
        root.style.setProperty("--background","#fff");
        root.style.setProperty("--primary","#31b9f4");
        root.style.setProperty("--muted","#d9d9d9");
        root.style.setProperty("--border","#b4b4b4");
        render();
        const t=resolveCanvasTheme(canvas.getContext("2d"));
        const ctx=canvas.getContext("2d");
        const frame=ctrl.formatGeometry.frame;
        const x=Math.floor((frame.x+frame.w*.25)*2),y=Math.floor(frame.y*2);
        const pixel=Array.from(ctx.getImageData(x,y,1,1).data);
        return {stable:before===JSON.stringify(ctrl.controls),frameContrast:contrastRatio(t.frameAccent,t.field,document),sliderContrast:contrastRatio(t.indicator,t.field,document),pixel,expected:t.frameAccent};
    });
    assert.ok(customPaint.stable,"theme changes must not move any hitbox");
    assert.ok(customPaint.frameContrast>=3&&customPaint.sliderContrast>=3);
    assert.equal(customPaint.expected,"#171718");
    assert.ok(customPaint.pixel.slice(0,3).every(v=>v<80),"actual frame stroke must be visible");
    await page.locator("canvas").screenshot({path:"browser-artifacts/custom-light.png"});
    assert.deepEqual(errors,[]);
    console.log("Chromium: all tabs, stable geometry, 25 aspect ratios, 0.1–30 MP, independent format, lock, swap, drag, keyboard and zoom passed.");
} finally {
    await browser.close();
}
