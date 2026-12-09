import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";

// Diagnostic, not product acceptance: exercise the native V3 intermediate
// output transport and observe callback ownership/arguments on the real host.
// The actual model, patch, ResolutionMaster and latent sink are existing MLI fixtures.
export async function probeWwrNativeFeedback(page,dpr,dismissTemplates){
    const observations=[];
    const save=()=>writeFile("host-artifacts/wwr-native-feedback.json",JSON.stringify({
        dpr,commit:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,observations
    },null,2));
    const setRenderer=async enabled=>{
        await page.evaluate(async enabled=>{
            const app=window.app;
            if(app.extensionManager?.setting?.set)await app.extensionManager.setting.set("Comfy.VueNodes.Enabled",enabled);
            else await app.ui.settings.setSettingValue("Comfy.VueNodes.Enabled",enabled);
        },enabled);
        await page.waitForFunction(enabled=>Boolean(window.LiteGraph.vueNodesMode)===enabled,enabled,{timeout:30000});
        await dismissTemplates();
    };
    const originalRenderer=await page.evaluate(()=>Boolean(window.LiteGraph.vueNodesMode));
    try{
        for(const mode of [false,true]){
            await setRenderer(mode);
            const record={renderer:mode?"Vue":"Classic",cases:[]};
            observations.push(record);
            try{
                await page.evaluate(async marker=>{
                    const {api}=await import("/scripts/api.js");
                    const app=window.app,g=app.graph,lg=window.LiteGraph;
                    const state={events:[],callbacks:[],starts:[],listeners:[],graph:g};
                    window.__wwrNativeProbe=state;
                    const kinds=["execution_start","executing","execution_cached","executed","execution_error","execution_interrupted","execution_success"];
                    for(const kind of kinds){
                        const listener=({detail:d})=>state.events.push({
                            kind,promptId:d?.prompt_id,node:d?.node??d?.node_id,displayNode:d?.display_node,
                            nodes:d?.nodes??null,payload:d?.output?.wwr_probe??null,error:d?.exception_message
                        });
                        api.addEventListener(kind,listener);state.listeners.push([kind,listener]);
                    }
                    state.dispose=()=>{for(const [kind,listener] of state.listeners)api.removeEventListener(kind,listener);};
                    state.attach=node=>{
                        const start=node.onExecutionStart,executed=node.onExecuted;
                        node.onExecutionStart=function(...args){
                            state.starts.push({node:String(this.id),argCount:args.length});
                            return start?.apply(this,args);
                        };
                        node.onExecuted=function(...args){
                            state.callbacks.push({node:String(this.id),argCount:args.length,payload:args[0]?.wwr_probe??null});
                            return executed?.apply(this,args);
                        };
                    };
                    g.clear();
                    const model=lg.createNode("MLIContractModel"),patch=lg.createNode("MLIContractPatch"),
                        rm=lg.createNode("ResolutionMaster"),probe=lg.createNode("WWRFeedbackProbe"),
                        sink=lg.createNode("MLIContractLatentSink");
                    for(const node of [model,patch,rm,probe,sink]){
                        if(!node)throw Error("Missing native feedback fixture");g.add(node);
                    }
                    state.set=(node,key,value)=>{
                        const w=node.widgets.find(w=>w.name===key);
                        if(!w)throw Error("Missing fixture widget "+key);
                        w.value=value;w.callback?.(value);
                    };
                    state.set(model,"family","sd15");state.set(patch,"kind","flux2");state.set(probe,"marker",marker);
                    const c=rm.resolutionMaster;
                    if(!c.changeLatentFormat("latent_auto")||!c.setDimensions(64,48))throw Error("Cannot configure the real ResolutionMaster");
                    model.connect(0,patch,patch.inputs.findIndex(s=>s.name==="model"));
                    patch.connect(0,rm,rm.inputs.findIndex(s=>s.name==="model"));
                    rm.connect(4,probe,probe.inputs.findIndex(s=>s.name==="latent"));
                    probe.connect(0,sink,sink.inputs.findIndex(s=>s.name==="samples"));
                    Object.assign(state,{model,patch,rm,probe,sink});state.attach(probe);
                },mode?200:100);
                const submit=async(label,shape,spatial,{cached=false,error=false}={})=>{
                    const cursors=await page.evaluate(()=>{const s=window.__wwrNativeProbe;return {callbacks:s.callbacks.length,starts:s.starts.length};});
                    const pending=page.waitForResponse(response=>response.request().method()==="POST"&&new URL(response.url()).pathname.endsWith("/prompt"),{timeout:30000});
                    assert.equal(await page.evaluate(async()=>await window.app.queuePrompt(0,1,[String(window.__wwrNativeProbe.sink.id)])),true,label);
                    const response=await pending;assert.ok(response.ok(),label);
                    const prompt=response.request().postDataJSON().prompt;
                    const probeEntries=Object.entries(prompt).filter(([,n])=>n.class_type==="WWRFeedbackProbe");
                    const rmEntries=Object.entries(prompt).filter(([,n])=>n.class_type==="ResolutionMaster");
                    assert.equal(probeEntries.length,1,label);assert.equal(rmEntries.length,1,label);
                    const [probeId,probe]=probeEntries[0],rmId=rmEntries[0][0];
                    const {prompt_id:promptId}=await response.json();
                    const evidence={label,promptId,probeId,rmId,marker:probe.inputs.marker};
                    record.cases.push(evidence);
                    try{
                        await page.waitForFunction(id=>window.__wwrNativeProbe.events.some(e=>e.promptId===id&&["execution_success","execution_error","execution_interrupted"].includes(e.kind)),promptId,{timeout:120000});
                    }finally{
                        Object.assign(evidence,await page.evaluate(({id,cursors})=>{
                            const s=window.__wwrNativeProbe;
                            return {events:s.events.filter(e=>e.promptId===id),callbacks:s.callbacks.slice(cursors.callbacks),starts:s.starts.slice(cursors.starts)};
                        },{id:promptId,cursors}));
                        await save();
                    }
                    const messages=evidence.events;
                    const terminal=messages.find(e=>["execution_success","execution_error","execution_interrupted"].includes(e.kind));
                    const delivered=messages.filter(e=>e.kind==="executed"&&String(e.node)===probeId&&e.payload!==null);
                    const cacheIds=messages.filter(e=>e.kind==="execution_cached").flatMap(e=>e.nodes??[]).map(String);
                    if(error){
                        assert.equal(terminal?.kind,"execution_error",label);
                        assert.equal(String(terminal.node),rmId,label);
                        assert.equal(delivered.length,0,label+" must not report a new successful allocation");
                        assert.ok(!evidence.callbacks.some(c=>c.payload!==null),label+" must not deliver successful probe metadata");
                    }else{
                        assert.equal(terminal?.kind,"execution_success",label);
                        assert.ok(delivered.length>0,label+" native intermediate metadata missing");
                        for(const e of delivered)assert.deepEqual(e.payload,[{marker:probe.inputs.marker,shape,spatial,temporal:null}],label);
                        assert.equal(cacheIds.includes(probeId),cached,label+" cache classification");
                        // Callback delivery and start arguments are observations,
                        // not assumptions about sufficient prompt correlation.
                        evidence.callbackMatches=evidence.callbacks.some(c=>JSON.stringify(c.payload)===JSON.stringify(delivered[0].payload));
                    }
                    await save();
                };
                await submit("fresh",[1,128,3,4],16);
                await submit("cached",[1,128,3,4],16,{cached:true});
                await page.evaluate(()=>{const s=window.__wwrNativeProbe;s.set(s.patch,"kind","flux");});
                await submit("effective-patch",[1,16,6,8],8);
                await page.evaluate(()=>{const s=window.__wwrNativeProbe;s.set(s.patch,"kind","throw");});
                await submit("resolver-error",null,null,{error:true});
                await page.evaluate(()=>{
                    const s=window.__wwrNativeProbe;s.set(s.patch,"kind","flux2");
                    s.rm.disconnectInput(s.rm.inputs.findIndex(i=>i.name==="model"));
                });
                await submit("disconnected-fallback",[1,4,6,8],8);
                await page.evaluate(()=>{
                    const s=window.__wwrNativeProbe;
                    s.patch.connect(0,s.rm,s.rm.inputs.findIndex(i=>i.name==="model"));
                    const result=s.graph.convertToSubgraph(new Set([s.rm,s.probe]));
                    const inner=result.subgraph.nodes.find(n=>n.type==="WWRFeedbackProbe");
                    if(!inner)throw Error("Missing native subgraph probe");
                    s.set(inner,"marker",Number(inner.widgets.find(w=>w.name==="marker").value)+1);
                    s.attach(inner);s.probe=inner;
                });
                await submit("subgraph",[1,128,3,4],16);
            }catch(error){
                record.error=String(error?.stack??error);throw error;
            }finally{
                await save();
                await page.evaluate(()=>{
                    const s=window.__wwrNativeProbe;
                    if(s){s.dispose?.();s.graph.clear();delete window.__wwrNativeProbe;}
                });
            }
        }
    }finally{
        await save();
        await setRenderer(originalRenderer);
    }
}
