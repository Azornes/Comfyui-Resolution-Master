import assert from "node:assert/strict";
import test from "node:test";
import {installLatentFeedback,promptSignature} from "../../js/node/latent_feedback.js";
import {referenceStatus} from "../../js/drawing/reference_status.js";

const payload={connected:true,model_family:"SD15",format_family:"Flux2",
    channels:128,spatial:16,dimensions:2,temporal:1,requested:[1048,792],represented:[1040,784],batch:1};
const nativePrompt=()=>({
    "1":{class_type:"Model",inputs:{family:"sd15"}},
    "2":{class_type:"Patch",inputs:{model:["1",0],kind:"flux2"}},
    "3":{class_type:"ResolutionMaster",inputs:{model:["2",0],latent_type:"latent_auto",width:1048,height:792,batch_size:1}},
    "4":{class_type:"Sampler",inputs:{latent:["3",4],seed:100}}
});
function fixture(){
    let prompt=nativePrompt(),job,root;
    const c={node:{properties:{autoDetect:false,rescaleValue:1},inputs:[{name:"model",link:0}]},
        widthWidget:{value:1048},heightWidget:{value:792},batchSizeWidget:{value:1},latentTypeWidget:{value:"latent_auto"},
        requestCanvasUpdate(){}};
    const node={id:"3",resolutionMaster:c};c.node.resolutionMaster=c;
    root={nodes:[node],getNodeById:id=>String(id)==="3"?node:null};
    const app={get rootGraph(){return root;},graphToPrompt:async()=>({workflow:{id:"workflow"},output:structuredClone(prompt)})};
    c.app=app;
    const listeners=new Map();
    const api={lookups:0,addEventListener(kind,listener){
        const all=listeners.get(kind)??[];all.push(listener);listeners.set(kind,all);
    },getJobDetail:async()=>{api.lookups++;return job;}};
    const runtime=installLatentFeedback(app,api);
    const emit=async(kind,detail)=>{await Promise.all((listeners.get(kind)??[]).map(fn=>fn({detail})));};
    const stamp={prompt_id:"run",workflow_id:"workflow"};
    const start=async()=>{await emit("promptQueueing");await emit("execution_start",stamp);};
    const finish=async({failed=false,queued=nativePrompt(),data=payload,workflowId="workflow"}={})=>{
        job={id:"run",status:failed?"failed":"completed",workflow_id:workflowId,
            workflow:{prompt:queued},outputs:data?{"3":{resolution_master_latent:[data]}}:{}};
        await emit(failed?"execution_error":"execution_success",stamp);
        await emit("executing",null);
    };
    const status=()=>referenceStatus(c,1048,792).latent;
    return {c,api,runtime,emit,start,finish,status,edit:fn=>fn(prompt),replace:()=>{root={...root,nodes:[node]};}};
}
test("native dependency projection preserves unrelated changes and ignores metadata",()=>{
    const a=nativePrompt(),b=nativePrompt();
    b["4"].inputs.seed++;
    b["1"]._meta={title:"renamed"};
    assert.equal(promptSignature(a,"3"),promptSignature(b,"3"));
    b["2"].inputs.kind="flux";
    assert.notEqual(promptSignature(a,"3"),promptSignature(b,"3"));
    assert.equal(promptSignature(a,"missing"),null);
});
test("matched completed native receipt is shown, presentation and downstream changes retain it",async()=>{
    const f=fixture();await f.start();await f.finish();
    assert.equal(f.status().phase,"success");
    assert.equal(f.status().label,"LAT Auto · 128×16");
    assert.match(f.status().details.join(" "),/represented 1040×784/);
    f.edit(p=>p["4"].inputs.seed++);
    await f.emit("graphChanged");
    await Promise.resolve();
    assert.equal(f.status().phase,"success");
    assert.equal(f.api.lookups,1);
    f.edit(p=>p["2"].inputs.kind="flux");
    await f.emit("graphChanged");await Promise.resolve();
    assert.equal(f.status().phase,"stale");
    f.edit(p=>p["2"].inputs.kind="flux2");
    await f.emit("graphChanged");await Promise.resolve();
    assert.equal(f.status().phase,"stale","a rejected receipt cannot revive");
});
test("obsolete queued upstream inputs never display a successful evaluation",async()=>{
    const f=fixture();await f.start();f.edit(p=>p["2"].inputs.kind="flux");
    await f.finish();assert.equal(f.status().phase,"stale");
    assert.equal(f.api.lookups,1);
});
test("failure, absent metadata, foreign workflow and local changes never retain old success",async()=>{
    const f=fixture();await f.start();await f.finish();
    assert.equal(f.status().phase,"success");
    f.c.widthWidget.value=1056;assert.equal(f.status().phase,"stale");
    f.c.widthWidget.value=1048;
    await f.start();await f.finish({failed:true,data:null});
    assert.equal(f.status().phase,"failed");
    await f.start();await f.finish({data:null});
    assert.equal(f.status().phase,"stale");
    await f.start();await f.finish({workflowId:"other"});
    assert.equal(f.status().phase,"pending");
});
test("replacement, reset and duplicate end event do not deliver an obsolete receipt",async()=>{
    const f=fixture();await f.start();f.replace();await f.finish();
    assert.notEqual(f.status().phase,"success");
    await f.start();f.runtime.reset();await f.finish();
    assert.notEqual(f.status().phase,"success");
    const count=f.api.lookups;await f.emit("executing",null);
    assert.equal(f.api.lookups,count);
});

test("in-flight native job lookup cannot publish after disconnect",async()=>{
    const f=fixture();await f.start();
    const original=f.api.getJobDetail;
    let release,entered;
    const gate=new Promise(resolve=>{release=resolve;});
    const begun=new Promise(resolve=>{entered=resolve;});
    f.api.getJobDetail=async()=>{entered();await gate;return original();};
    const finishing=f.finish();await begun;
    await f.emit("reconnecting");release();await finishing;
    assert.notEqual(f.status().phase,"success");
});

test("upstream closure rather than the whole queued prompt determines freshness",async()=>{
    const f=fixture();await f.start();f.edit(p=>p["4"].inputs.seed++);
    await f.finish();assert.equal(f.status().phase,"success");
});

test("actual completed latent metadata survives a later downstream failure",async()=>{
    const f=fixture();await f.start();await f.finish({failed:true,data:payload});
    assert.equal(f.status().phase,"success");
    assert.match(f.status().details.join(" "),/workflow did not complete successfully/);
});

test("only a matching Auto run owns measured geometry, skipped adoption and downstream failure have priority",async()=>{
    const {workspaceFeedback}=await import("../../js/drawing/reference_status.js");
    const f=fixture(),c=f.c;
    const status=()=>workspaceFeedback(c,1048,792,{lockMode:"ratio",ratio:1048/792,targetMP:.830016,actualMP:.830016});
    assert.equal(status().short,"Preview · model grid pending");
    await f.start();await f.finish();
    assert.equal(status().short,"Run size 1040 × 784 · 16 px grid");
    c.widthWidget.value=1056;
    assert.doesNotMatch(status().details,/Run size/);
    c.widthWidget.value=1048;
    await f.start();await f.finish({data:{...payload,skipped:["Detect"]}});
    assert.equal(status().short,"Ratio locked · Unlock ratio");
    assert.match(status().details,/Run size 1040 × 784/);
    await f.start();await f.finish({failed:true});
    assert.equal(status().short,"Latent created · workflow failed");
    c.latentTypeWidget.value="latent_4x8";
    assert.doesNotMatch(status().details,/Run size/);
});
