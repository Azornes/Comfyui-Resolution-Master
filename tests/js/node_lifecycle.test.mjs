import assert from "node:assert/strict";
import { test } from "node:test";
import { nodeLifecycleMethods } from "../../js/node/resolution_master_node_lifecycle.js";

function fixture(overrides={}) {
    const node={id:5,size:[600,800],pos:[0,0],properties:{},flags:{},inputs:[],outputs:[],
        widgets:[{name:"width",value:1024},{name:"height",value:768},{name:"mode",value:"Manual"},
            {name:"auto_detect",value:false},{name:"target_resolution",value:720}],
        setSize(size){this.size=[...size];},
        ...overrides};
    const c=Object.assign({},nodeLifecycleMethods,{node,collapsedSections:{extraControls:false},
        requestCanvasUpdate(){},stopAutoDetect(){},cancelBackendCalculation(){}});
    c.initializeProperties();
    return c;
}

test("initialization keeps saved properties and canonical package metadata",()=>{
    const c=fixture({properties:{valueX:900}});
    assert.equal(c.node.properties.valueX,900);
    assert.equal(c.node.properties.valueY,512);
    assert.equal(c.node.properties.aux_id,"Azornes/Comfyui-Resolution-Master");
    c.node.properties={cnr_id:"registry-node"};
    const saved={properties:{cnr_id:"registry-node"}};
    c.ensureCanonicalPackageMetadata(saved);
    assert.equal(saved.properties.aux_id,undefined);
    assert.equal(c.node.properties.aux_id,undefined);
});

test("native fallback does not hide schema widgets or replace existing callbacks",()=>{
    const calls=[];
    const c=fixture({onConfigure(){calls.push("configure");},onSerialize(data){data.original=true;},onRemoved(){calls.push("removed");}});
    c.setupNode(); // No DOM available in Node.js: native fallback.
    assert.equal(c.workspaceSurface,null);
    assert.ok(c.node.widgets.every(w=>!w.hidden));
    c.node.widgets[0].value=2048;
    c.node.onConfigure({});
    assert.equal(c.node.properties.valueX,2048);
    const data={properties:{}};
    c.node.onSerialize(data);
    assert.equal(data.original,true);
    assert.equal(data.properties.aux_id,"Azornes/Comfyui-Resolution-Master");
    c.node.onRemoved();
    assert.deepEqual(calls,["configure","removed"]);
    assert.equal(c._disposed,true);
});

test("linked schema parameters use native controls and preserve unrelated extension widgets",()=>{
    const unrelated={name:"third_party",hidden:false};
    const c=fixture({inputs:[{name:"input_image",type:"IMAGE",link:1},{name:"model",type:"MODEL",link:2},{name:"width",link:null}]});
    c.node.widgets.push(unrelated);
    c.bindBackendWidgets();
    const custom={name:"resolution_master_ui",hidden:false};
    c.workspaceSurface={widget:custom};
    let cancelled=0;
    c.cancelBackendCalculation=()=>cancelled++;
    c.syncNativeWidgetVisibility();
    assert.equal(custom.hidden,false);
    assert.equal(c.widthWidget.hidden,true);
    assert.equal(unrelated.hidden,false);
    c.node.inputs[2].link=3;
    c.syncNativeWidgetVisibility();
    assert.equal(custom.hidden,true);
    assert.equal(c.widthWidget.hidden,false);
    assert.equal(cancelled,1);
    c.node.inputs[2].link=null;
    c.syncNativeWidgetVisibility();
    assert.equal(custom.hidden,false);
    assert.equal(c.widthWidget.hidden,true);
});

test("mode and focus controls request native sizing only on explicit changes",()=>{
    const c=fixture();
    c.bindBackendWidgets();
    let draws=0;
    c.workspaceSurface={requestDraw(){draws++;}};
    c.controls={compactToggleBtn:{x:1},tab_scaling:{x:2},baseMPSlider:{x:3}};
    c.sliderKnobAreas={baseMPSlider:{}};
    c.activeFormatTab="scaling";
    const before=[c.widthWidget.value,c.heightWidget.value,c.node.properties.rescaleMode];
    c.setFocusMode(true);
    assert.deepEqual([c.widthWidget.value,c.heightWidget.value,c.node.properties.rescaleMode],before);
    assert.deepEqual(Object.keys(c.controls),["compactToggleBtn"]);
    assert.deepEqual(c.sliderKnobAreas,{});
    assert.equal(c.activeFormatTab,"scaling");
    c.setFocusMode(true);
    assert.equal(c.node.properties.section_extraControls_collapsed,true);
    assert.deepEqual(c.node.size,[600,474]);
    c.setWorkspaceMode("Manual Sliders");
    assert.equal(c.modeWidget.value,"Manual Sliders");
    assert.deepEqual(c.node.size,[600,145]);
    c.setWorkspaceMode("Manual");
    c.setFocusMode(false);
    assert.equal(c.node.size[1],796);
    assert.equal(draws,4);
});

test("cleanup is idempotent and stops async work before releasing the DOM surface",()=>{
    const calls=[];
    const c=fixture();
    c.stopAutoDetect=()=>calls.push("stop");
    c.cancelBackendCalculation=()=>calls.push("cancel");
    c.workspaceSurface={dispose:()=>calls.push("dispose")};
    c.disposeWorkspace();
    c.disposeWorkspace();
    assert.deepEqual(calls,["stop","cancel","dispose"]);
});
