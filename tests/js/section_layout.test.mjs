import assert from "node:assert/strict";
import { mock,test } from "node:test";
import { referenceLayout,referenceMinimumHeight,REFERENCE_WIDTH,REFERENCE_MIN_WIDTH,latentLabel } from "../../js/drawing/reference_layout.js";
import { workspaceStatus,isManualControlDisabled } from "../../js/drawing/section_layout.js";
mock.module("../../js/utils/icon_utils.js",{namedExports:{inlineSvgIcons:{}}});
const {interactionMethods}=await import("../../js/interaction/resolution_master_interaction_methods.js");
const {nodeLifecycleMethods}=await import("../../js/node/resolution_master_node_lifecycle.js");

test("owner reference geometry keeps plot, metrics, three cards and footer together at all supported widths",()=>{
    for(const width of [REFERENCE_MIN_WIDTH,REFERENCE_WIDTH,720]){
        const l=referenceLayout(width,32);
        assert.equal(l.cards.length,3);
        assert.equal(l.plot.y,l.metrics.y);
        assert.equal(l.plot.h,l.metrics.h);
        assert.ok(l.plot.x+l.plot.w<l.metrics.x);
        assert.ok(l.plot.y+l.plot.h<l.cards[0].y);
        for(let i=0;i<3;i++){
            const c=l.cards[i];
            assert.equal(c.y,l.cards[0].y);assert.equal(c.h,l.cards[0].h);
            assert.ok(c.x>=0&&c.x+c.w<=width);
            if(i)assert.ok(l.cards[i-1].x+l.cards[i-1].w<c.x);
        }
        assert.ok(l.cards[2].y+l.cards[2].h<l.footer.y);
        assert.ok(l.footer.y+l.footer.h<referenceMinimumHeight(width,32));
        const stretched=referenceLayout(width,32,100);
        assert.ok(Math.abs(stretched.plot.h-l.plot.h-100)<1e-8);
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
    c.stepReferenceDimension("height",1);
    assert.equal(c.widthWidget.value*3,c.heightWidget.value*4);
    c.handleButtonClick("aspectLockBtn");
    c.setReferenceDimension("height",400);
    assert.equal(c.heightWidget.value,400);
    c.setReferenceDimension("height",999999);
    assert.equal(c.heightWidget.value,32768);
});
test("legacy accordion preferred height does not inflate reference and resize is retained",()=>{
    const c=Object.assign({},nodeLifecycleMethods,{
        node:{size:[600,1600],min_size:[560,200],properties:{mode:"Manual",preferred_expanded_height:1600,preferred_workspace_height:900}},
        collapsedSections:{extraControls:false},isVueNodesMode:()=>false,getManualContentStartY:()=>32
    });
    const h=c.calculateNeededHeight();
    c.ensureMinimumSize();assert.equal(c.node.size[1],h);
    c.storePreferredHeight(h+60,false);c.ensureMinimumSize();
    assert.equal(c.node.size[1],h+60);
    assert.equal(c.node.properties.preferred_reference_height,h+60);
    assert.equal(c.node.properties.preferred_expanded_height,1600);
});
test("presentation changes preserve every native input index and output name",()=>{
    const model={name:"model",type:"MODEL",link:7};
    const image={name:"input_image",type:"IMAGE",link:6};
    const inputs=[{name:"input_image",type:"IMAGE",link:null},image,model];
    const outputs=[{name:"width"},{name:""},{name:"rescale_factor"}];
    const c=Object.assign({},nodeLifecycleMethods,{node:{inputs,outputs,properties:{}},collapsedSections:{}});
    c.applyCompactSlotLabels();
    assert.equal(c.node.inputs,inputs);
    assert.deepEqual(c.node.inputs.map(i=>i.link),[null,6,7]);
    assert.deepEqual(outputs.map(o=>o.name),["width","height","rescale_factor"]);
});

test("metric row anchors map only real outputs, not ratio or megapixels",()=>{
    for(const width of [560,600,720]){
        const l=referenceLayout(width,32);
        assert.deepEqual(l.outputs.map(r=>r.key),["width","height","rescale_factor","batch_size","latent"]);
        for(const row of l.outputs)assert.equal(row.y,l.metricRows.find(r=>r.key===row.key).y);
    }
});
test("coprime sizes can grow under persistent lock without ratio drift",async()=>{
    const {editDimensions}=await import("../../js/canvas/reference_dimensions.js");
    const ratio=1025/769;
    const next=editDimensions({width:1025,height:769,axis:"width",value:1089,locked:true,ratio});
    assert.equal(next.width,1089);
    assert.ok(Math.abs(next.height-next.width/ratio)<=0.5);
    const bounded=editDimensions({...next,axis:"width",value:8192,locked:true,ratio,canvas:true,props:{canvas_max_x:2048,canvas_max_y:1024}});
    assert.ok(bounded.width<=2048&&bounded.height<=1024);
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
    assert.equal(activateControl(c,"baseWidthValueArea"),true);
    assert.equal(activateControl(c,"notAControl"),false);
    assert.deepEqual(calls,["aspectLockBtn","resolutionRadio","widthValueArea"]);
});
