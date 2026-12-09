import assert from "node:assert/strict";
import { test } from "node:test";
import { latentLabel } from "../../js/drawing/reference_layout.js";
import { workspaceStatus,isManualControlDisabled } from "../../js/drawing/section_layout.js";
const {interactionMethods}=await import("../../js/interaction/resolution_master_interaction_methods.js");
const {nodeLifecycleMethods}=await import("../../js/node/resolution_master_node_lifecycle.js");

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
    assert.match(referenceStatus(c,1024,768).latent.label,/unchecked/);
    assert.match(referenceStatus(c,1024,768).latent.details.join(" "),/compatibility is checked by the backend/);
    assert.equal(referenceStatus(c,1024,768).footer,"Waiting for image");
    c.node.inputs=[{name:"input_image",link:0}];c.getAutoDetectLiveStatus=()=>({code:"waiting",text:"localized label"});
    assert.equal(referenceStatus(c,1024,768).label,"Waiting for image");
    assert.equal(referenceStatus(c,1024,768).live,false);
    assert.equal(referenceStatus(c,1024,768).available,false);
});

test("odd image dimensions keep their output values but report latent flooring",async()=>{
    const {referenceStatus}=await import("../../js/drawing/reference_status.js");
    const c={node:{properties:{autoDetect:false,rescaleValue:1},inputs:[]},latentTypeWidget:{value:"latent_128x16"}};
    assert.match(referenceStatus(c,1025,769).latent.details.join(" "),/rounded down/);
    assert.equal(referenceStatus(c,1025,769).footer,"Size configured");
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



test("compact status preserves full warnings and automation separately",async()=>{
    const {workspaceFeedback}=await import("../../js/drawing/reference_status.js");
    const c={node:{properties:{autoDetect:true,autoResizeOnChange:true,rescaleValue:1},inputs:[]},formatNotice:"Incompatible target / alignment — reduce alignment or change target",latentTypeWidget:{value:"latent_4x8"}};
    const f=workspaceFeedback(c,1024,768,{ratio:4/3,targetMP:.786432,actualMP:.786432});
    assert.equal(f.short,"Target rejected");assert.match(f.auto,/Auto on · Resize/);
    assert.match(f.details,/Incompatible target/);assert.match(f.details,/No image input/);
});
test("model info menu expands hidden content without changing base resolution",()=>{
    const p={selectedCategory:"Standard",mode:"Manual",showCalcInfo:false,section_extraControls_collapsed:true,valueX:1024,valueY:768};
    const c=Object.assign({},interactionMethods,{node:{properties:p},isCompactWorkspace:()=>p.section_extraControls_collapsed,withWorkspaceChange:fn=>fn(),setFocusMode(value){p.section_extraControls_collapsed=value;},resizeWorkspace(){},requestCanvasUpdate(){}});
    c.handleToggleClick("calcInfoToggle");assert.equal(p.showCalcInfo,true);assert.equal(p.section_extraControls_collapsed,false);
    c.handleToggleClick("calcInfoToggle");assert.equal(p.showCalcInfo,false);
    assert.deepEqual([p.valueX,p.valueY],[1024,768]);
});

test("tab changes cancel active gesture without changing dimensions",()=>{
    const p={valueX:1024,valueY:768};
    const c=Object.assign({},interactionMethods,{
        node:{properties:p},widthWidget:{value:1024},heightWidget:{value:768},
        workspaceSurface:{cancelGesture(){c.cancelled=true;}},
        requestCanvasUpdate(){c.redraws=(c.redraws||0)+1;}
    });
    c.selectWorkspaceTab("resolution");
    assert.equal(c.redraws,undefined);
    c.selectWorkspaceTab("scaling");
    assert.equal(c.activeFormatTab,"scaling");
    assert.equal(c.cancelled,true);
    assert.equal(c.redraws,1);
    assert.deepEqual([p.valueX,p.valueY,c.widthWidget.value,c.heightWidget.value],[1024,768,1024,768]);
});

test("Auto status leaves the effective connected minimum to native execution",async()=>{
    const {referenceStatus}=await import("../../js/drawing/reference_status.js");
    const c={node:{properties:{autoDetect:false,rescaleValue:1},inputs:[{name:"model",link:0}]},latentTypeWidget:{value:"latent_auto"}};
    const connected=referenceStatus(c,4,32);
    assert.equal(connected.valid,true);
    assert.equal(connected.latent.label,"LAT Auto · pending");
    assert.equal(connected.footer,"Size configured");
    assert.equal(connected.green,false);
    assert.equal(referenceStatus(c,0,32).valid,false);
    c.node.inputs=[];
    assert.equal(referenceStatus(c,4,32).valid,false);
    c.node.properties.autoDetect=true;
    c.node.properties.autoDetectSource="frontend-automated";
    assert.equal(referenceStatus(c,1,1).latent.label,"LAT Auto · no MODEL");
    assert.match(referenceStatus(c,1,1).latent.details.join(" "),/bounded by the effective latent divisor/);
    assert.equal(referenceStatus(c,1,1).green,false);
    c.latentTypeWidget.value="latent_4x8";
    assert.equal(referenceStatus(c,4,32).valid,false);
});
