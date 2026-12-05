import assert from "node:assert/strict";
import { mock,test } from "node:test";
import { referenceLayout,referenceMinimumHeight,REFERENCE_WIDTH,REFERENCE_MIN_WIDTH,latentLabel } from "../../js/drawing/reference_layout.js";
import { workspaceStatus,isManualControlDisabled } from "../../js/drawing/section_layout.js";
mock.module("../../js/utils/icon_utils.js",{namedExports:{inlineSvgIcons:{}}});
const {interactionMethods}=await import("../../js/interaction/resolution_master_interaction_methods.js");
const {nodeLifecycleMethods}=await import("../../js/node/resolution_master_node_lifecycle.js");

test("format-first geometry keeps the editor, two ratio rows, tabs and one stable content area",()=>{
    for(const width of [REFERENCE_MIN_WIDTH,REFERENCE_WIDTH,720]){
        const l=referenceLayout(width,32);
        assert.ok(l.toolbar.y+l.toolbar.h<l.plot.y);
        assert.equal(l.toolbar.y,l.metrics.y);
        assert.ok(Math.abs(l.plot.y+l.plot.h-l.metrics.y-l.metrics.h)<1e-8);
        assert.ok(l.plot.h>184*l.scale);
        assert.ok(l.plot.x+l.plot.w<l.metrics.x);
        assert.ok(l.plot.y+l.plot.h<l.formats.y);
        assert.ok(l.formats.y+l.formats.h<l.tabs.y);
        assert.ok(l.tabs.y+l.tabs.h<l.panel.y);
        assert.ok(l.panel.y+l.panel.h<l.footer.y);
        assert.ok(l.footer.y+l.footer.h<referenceMinimumHeight(width,32));
        const stretched=referenceLayout(width,32,100);
        for(const key of ["toolbar","plot","metrics","formats","metricRows"])assert.deepEqual(stretched[key],l[key],key);
        assert.ok(Math.abs(stretched.panel.h-l.panel.h-100)<1e-8);
        assert.ok(Math.abs(stretched.footer.y-l.footer.y-100)<1e-8);
    }
});
test("status uses real output state and automation guard",()=>{
    const props={rescaleMode:"resolution",rescaleValue:1.62,autoDetect:true,selectedCategory:"SDXL",autoResizeOnChange:true};
    assert.deepEqual(workspaceStatus(props),{scale:"Output: Resolution · 1.62×",auto:"Auto on · Resize",autoEnabled:true});
    assert.equal(isManualControlDisabled("customCalcCheckbox",{}),true);
    assert.equal(isManualControlDisabled("customCalcCheckbox",props),false);
    assert.equal(latentLabel("latent_128x16"),"LAT 128×16");
});
test("ratio lock, stepper, unlock and bounds operate on real dimension values",()=>{
    const c=Object.assign({},interactionMethods,{
        node:{properties:{valueX:1024,valueY:768,snapValue:64,aspectLock:false}},
        widthWidget:{value:1024},heightWidget:{value:768},
        requestCanvasUpdate(){},
        setDimensions(w,h){this.widthWidget.value=w;this.heightWidget.value=h;}
    });
    c.handleButtonClick("aspectLockBtn");
    assert.equal(c.node.properties.aspectLock,true);
    c.setReferenceDimension("width",1280);
    assert.deepEqual([c.widthWidget.value,c.heightWidget.value],[1280,960]);
    c.setReferenceDimension("height",1024);
    assert.equal(c.widthWidget.value*3,c.heightWidget.value*4);
    c.handleButtonClick("aspectLockBtn");
    c.setReferenceDimension("height",400);
    assert.equal(c.heightWidget.value,400);
    c.setReferenceDimension("height",999999);
    assert.equal(c.heightWidget.value,32768);
});
test("rendered workspace size is independent of requested native node geometry",()=>{
    const c=Object.assign({},nodeLifecycleMethods,{
        node:{size:[600,1600],properties:{mode:"Manual",preferred_expanded_height:1600}},
        _workspaceSize:[580,770]
    });
    const h=c.calculateNeededHeight();
    assert.equal(h,Math.ceil(referenceMinimumHeight(580,2)));
    assert.deepEqual(c.node.size,[600,1600]);
    assert.deepEqual(c.getWorkspaceSize(),[580,770]);
    c.node.properties.section_extraControls_collapsed=true;
    assert.equal(c.calculateNeededHeight(),Math.ceil(referenceMinimumHeight(580,2,true)));
});
test("legacy slot migration repairs names without changing links or slot indexes",()=>{
    const inputs=[{name:"input_image",type:"IMAGE",link:null},{name:"input_image",type:"IMAGE",link:6},{name:"model",type:"MODEL",link:7}];
    const outputs=[{name:"width",pos:[600,99]},{name:"",label:" ",pos:[600,139]},{name:"rescale_factor"}];
    const c=Object.assign({},nodeLifecycleMethods,{node:{inputs,outputs,properties:{}}});
    c.restoreNativeSlotNames();
    assert.equal(c.node.inputs,inputs);
    assert.deepEqual(c.node.inputs.map(i=>i.link),[null,6,7]);
    assert.deepEqual(outputs.map(o=>o.name),["width","height","rescale_factor"]);
    assert.ok(outputs.every(o=>!o.pos));
});

test("metric row anchors map only real outputs, not ratio or megapixels",()=>{
    for(const width of [560,600,720]){
        const l=referenceLayout(width,32);
        assert.deepEqual(l.outputs.map(r=>r.key),["width","height","rescale_factor","batch_size"]);
        for(const row of l.outputs)assert.equal(row.y,l.metricRows.find(r=>r.key===row.key).y);
    }
});
test("coprime sizes can grow under persistent lock without ratio drift",async()=>{
    const {editDimensions}=await import("../../js/canvas/reference_dimensions.js");
    const ratio=1025/769;
    const next=editDimensions({width:1025,height:769,axis:"width",value:1089,locked:true,ratio});
    assert.equal(next.width,1089);
    assert.ok(Math.abs(next.height-next.width/ratio)<=0.5);
    const bounded=editDimensions({...next,axis:"width",value:40000,locked:true,ratio});
    assert.ok(bounded.width<=32768&&bounded.height<=32768);
    assert.ok(Math.abs(bounded.height-bounded.width/ratio)<=1);
});
test("status is not ready for stale detection or unverified connected model",async()=>{
    const {referenceStatus}=await import("../../js/drawing/reference_status.js");
    const c={node:{properties:{autoDetect:true,rescaleValue:1},inputs:[]},detectedDimensions:{width:1024,height:768},getAutoDetectLiveStatus:()=>({code:"disconnected",text:"irrelevant"})};
    assert.equal(referenceStatus(c,1024,768).available,false);
    c.node.inputs=[{name:"model",link:0}];
    assert.equal(referenceStatus(c,1024,768).footer,"Model unchecked");
    c.node.inputs=[{name:"input_image",link:0}];c.getAutoDetectLiveStatus=()=>({code:"cached",text:"localized label"});
    assert.equal(referenceStatus(c,1024,768).label,"Cached");
    assert.equal(referenceStatus(c,1024,768).live,false);
});

test("odd image dimensions keep their output values but report latent flooring",async()=>{
    const {referenceStatus}=await import("../../js/drawing/reference_status.js");
    const c={node:{properties:{autoDetect:false,rescaleValue:1},inputs:[]},latentTypeWidget:{value:"latent_128x16"}};
    assert.equal(referenceStatus(c,1025,769).footer,"Latent floor");
    assert.equal(referenceStatus(c,1025,769).green,false);
    assert.equal(referenceStatus(c,8,8).valid,false);
});

test("semantic control actions do not require mouse coordinates or hit testing",async()=>{
    const {activateControl}=await import("../../js/interaction/reference_controls.js");
    const calls=[];
    const c={handleButtonClick:key=>calls.push(key),handleRadioClick:key=>calls.push(key),customValueDialogManager:{showCustomValueDialog:key=>calls.push(key)}};
    assert.equal(activateControl(c,"aspectLockBtn"),true);
    assert.equal(activateControl(c,"resolutionRadio"),true);
    assert.equal(activateControl(c,"widthValueArea"),true);
    assert.equal(activateControl(c,"notAControl"),false);
    c.showLatentTypeSelector=anchor=>assert.equal(anchor,"anchor");
    assert.equal(activateControl(c,"headerLatValueArea","anchor"),true);
    assert.equal(activateControl(c,"latValueArea","anchor"),false);
    assert.deepEqual(calls,["aspectLockBtn","resolutionRadio","widthValueArea"]);
});

 test("tab reselection is idempotent and switching removes only inactive panel hitboxes",()=>{
    const c=Object.assign({},interactionMethods,{controls:{swapBtn:{x:1},baseMPSlider:{tab:"resolution"}},sliderKnobAreas:{baseMPSlider:{}},requestCanvasUpdate(){this.redraws=(this.redraws||0)+1;}});
    c.selectWorkspaceTab("resolution");assert.ok(c.controls.baseMPSlider);assert.equal(c.redraws,undefined);
    c.selectWorkspaceTab("scaling");assert.equal(c.activeFormatTab,"scaling");assert.equal(c.controls.baseMPSlider,undefined);assert.ok(c.controls.swapBtn);assert.equal(c.redraws,1);
});

test("compact geometry retains essential regions and shares the same upper area and saves at least 35% of workspace height",()=>{
    for(const width of [560,600,720]){
        const full=referenceLayout(width,2),short=referenceLayout(width,2,0,true);
        assert.ok(short.height/full.height<.65);
        for(const key of ["toolbar","plot","metrics","formats","metricRows","metricStep"])assert.deepEqual(short[key],full[key],key);
        assert.equal(short.toolbar.y,short.metrics.y);
        assert.ok(short.toolbar.y+short.toolbar.h<short.plot.y);
        assert.ok(Math.abs(short.plot.y+short.plot.h-short.metrics.y-short.metrics.h)<1e-8);
        assert.ok(short.plot.h>184*short.scale);
        assert.equal(short.metricRows.length,6);
        assert.ok(!short.metricRows.some(row=>row.key==="latent"));
        for(const [a,b] of [[short.plot,short.formats],[short.formats,short.mp],[short.mp,short.footer]])assert.ok(a.y+a.h<b.y);
        assert.ok(short.footer.y+short.footer.h<2+short.height);
        assert.equal(short.tabs,undefined);
    }
});

test("compact status preserves full warnings and automation separately",async()=>{
    const {workspaceFeedback}=await import("../../js/drawing/reference_status.js");
    const c={node:{properties:{autoDetect:true,autoResizeOnChange:true,rescaleValue:1},inputs:[]},formatNotice:"Incompatible target / alignment — reduce alignment or change target",latentTypeWidget:{value:"latent_4x8"}};
    const f=workspaceFeedback(c,1024,768,{ratio:4/3,targetMP:.786432,actualMP:.786432});
    assert.equal(f.short,"Target rejected");assert.match(f.auto,/Auto on · Resize/);
    assert.match(f.details,/Incompatible target/);assert.match(f.details,/No image input/);
});
test("pointer dispatch forwards Shift to shared format gesture",()=>{
    const c=Object.assign({},interactionMethods,{node:{pos:[10,20]},activeDrag:"format",moveFormatDrag(...args){this.received=args;}});
    c.handleMouseMove({canvasX:30,canvasY:40,buttons:1,shiftKey:true});
    assert.deepEqual(c.received,[20,20,true]);
});
test("model info menu expands hidden content without changing base resolution",()=>{
    const p={selectedCategory:"Standard",mode:"Manual",showCalcInfo:false,section_extraControls_collapsed:true};
    const c=Object.assign({},interactionMethods,{node:{properties:p},isCompactWorkspace:()=>p.section_extraControls_collapsed,withWorkspaceChange:fn=>fn(),setFocusMode(value){p.section_extraControls_collapsed=value;},resizeWorkspace(){},requestCanvasUpdate(){}});
    c.handleToggleClick("calcInfoToggle");assert.equal(p.showCalcInfo,true);assert.equal(p.section_extraControls_collapsed,false);
    c.handleToggleClick("calcInfoToggle");assert.equal(p.showCalcInfo,false);
});
