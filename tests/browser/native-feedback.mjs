import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { assertOwnedRendering } from "./rendering-contract.mjs";

// Real host regression: the native job snapshot is independent evidence
// for the actual product selector and its stale-result rejection.
export async function probeNativeFeedback(page,dpr,dismissTemplates){
    const observations=[];
    const save=()=>writeFile("regression-artifacts/host/native-feedback.json",JSON.stringify({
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
                await page.evaluate(async dimensions=>{
                    const {api}=await import("/scripts/api.js");
                    const app=window.app,g=app.rootGraph,lg=window.LiteGraph;
                    const state={events:[],completions:[],listeners:[],graph:g,terminal:null};
                    window.__nativeFeedbackProbe=state;
                    const kinds=["execution_start","executing","execution_cached","executed","execution_error","execution_interrupted","execution_success"];
                    for(const kind of kinds){
                        const listener=async({detail:d})=>{
                            state.events.push({kind,promptId:d?.prompt_id,workflowId:d?.workflow_id,
                                node:kind==="executing"?d:d?.node??d?.node_id,displayNode:d?.display_node,
                                nodes:d?.nodes??null,payload:d?.output?.resolution_master_latent??null});
                            if(["execution_success","execution_error","execution_interrupted"].includes(kind))
                                state.terminal={promptId:d.prompt_id,workflowId:d.workflow_id,kind};
                            // Pinned host main.py emits this native end marker only
                            // after task_done stores the completed prompt/history.
                            // The frontend's executing event projects just node/null,
                            // so pair it with the preceding stamped terminal event.
                            if(kind==="executing"&&d===null&&state.terminal){
                                const terminal=state.terminal;state.terminal=null;
                                try{
                                    const job=await api.getJobDetail(terminal.promptId);
                                    const current=await app.graphToPrompt(app.rootGraph);
                                    state.completions.push({terminal,job:job&&{id:job.id,status:job.status,
                                        workflowId:job.workflow_id,prompt:job.workflow?.prompt,
                                        outputs:job.outputs,meta:job.execution_meta},
                                        current:{workflowId:current.workflow?.id,prompt:current.output}});
                                }catch(error){state.completions.push({terminal,error:String(error)});}
                            }
                        };
                        api.addEventListener(kind,listener);state.listeners.push([kind,listener]);
                    }
                    state.dispose=()=>{for(const [kind,listener] of state.listeners)api.removeEventListener(kind,listener);};
                    g.clear();
                    const model=lg.createNode("MLIContractModel"),patch=lg.createNode("MLIContractPatch"),
                        rm=lg.createNode("ResolutionMaster"),sink=lg.createNode("MLIContractLatentSink");
                    for(const node of [model,patch,rm,sink]){
                        if(!node)throw Error("Missing native feedback fixture");g.add(node);
                    }
                    state.set=(node,key,value)=>{
                        const w=node.widgets.find(w=>w.name===key);
                        if(!w)throw Error("Missing fixture widget "+key);
                        w.value=value;w.callback?.(value);
                    };
                    state.set(model,"family","sd15");state.set(patch,"kind","flux2");
                    model.pos=[40,100];patch.pos=[40,350];rm.pos=[430,100];sink.pos=[1150,100];
                    app.canvas.ds.scale=.85;app.canvas.ds.offset=[0,0];
                    const c=rm.resolutionMaster;
                    if(!c.changeLatentFormat("latent_auto")||!c.setDimensions(...dimensions))throw Error("Cannot configure the real ResolutionMaster");
                    model.connect(0,patch,patch.inputs.findIndex(s=>s.name==="model"));
                    patch.connect(0,rm,rm.inputs.findIndex(s=>s.name==="model"));
                    rm.connect(4,sink,sink.inputs.findIndex(s=>s.name==="samples"));
                    Object.assign(state,{model,patch,rm,sink});
                },mode?[1064,808]:[1048,792]);
                const submit=async(label,channels,spatial,{cached,error=false,changed=false,downstreamFailed=false,expectedPair=null}={})=>{
                    const pending=page.waitForResponse(response=>response.request().method()==="POST"&&new URL(response.url()).pathname.endsWith("/prompt"),{timeout:30000});
                    assert.equal(await page.evaluate(async()=>await window.app.queuePrompt(0,1,[String(window.__nativeFeedbackProbe.sink.id)])),true,label);
                    const response=await pending;assert.ok(response.ok(),label);
                    const body=response.request().postDataJSON(),prompt=body.prompt;
                    const rmEntries=Object.entries(prompt).filter(([,n])=>n.class_type==="ResolutionMaster");
                    assert.equal(rmEntries.length,1,label);
                    const [rmId,rm]=rmEntries[0],{prompt_id:promptId}=await response.json();
                    const evidence={label,promptId,rmId,submittedWorkflowId:body.extra_data?.extra_pnginfo?.workflow?.id,
                        submitted:prompt};
                    record.cases.push(evidence);
                    try{
                        await page.waitForFunction(id=>window.__nativeFeedbackProbe.completions.some(e=>e.terminal.promptId===id),promptId,{timeout:120000});
                    }finally{
                        Object.assign(evidence,await page.evaluate(id=>{
                            const s=window.__nativeFeedbackProbe;
                            return {events:s.events.filter(e=>e.promptId===id),completion:s.completions.find(e=>e.terminal.promptId===id)};
                        },promptId));
                        await save();
                    }
                    const completion=evidence.completion,job=completion?.job;
                    assert.ok(job,JSON.stringify(completion));
                    assert.equal(job.id,promptId,label);
                    assert.deepEqual(job.prompt,prompt,label+" native queued snapshot");
                    assert.ok(evidence.submittedWorkflowId,label+" missing serialized workflow identity");
                    assert.equal(job.workflowId,evidence.submittedWorkflowId,label);
                    assert.equal(completion.terminal.workflowId,job.workflowId,label);
                    assert.equal(completion.current.workflowId,job.workflowId,label);
                    // Ignore descriptive _meta. Native prompt inputs/class_type
                    // are the actual execution contract, not screen coordinates.
                    const project=p=>Object.fromEntries(Object.entries(p).map(([id,node])=>[id,{class_type:node.class_type,inputs:node.inputs}]));
                    const queued=project(job.prompt),current=project(completion.current.prompt);
                    if(changed)assert.notDeepEqual(current,queued,label+" obsolete queued graph must be distinguishable");
                    else assert.deepEqual(current,queued,label+" unchanged current graph");
                    const payload=job.outputs?.[rmId]?.resolution_master_latent;
                    const delivered=evidence.events.filter(e=>e.kind==="executed"&&String(e.node)===rmId&&e.payload!==null);
                    const cacheIds=evidence.events.filter(e=>e.kind==="execution_cached").flatMap(e=>e.nodes??[]).map(String);
                    if(error){
                        assert.equal(job.status,"failed",label);
                        assert.equal(completion.terminal.kind,"execution_error",label);
                        assert.equal(delivered.length,0,label);
                        assert.equal(payload,undefined,label);
                    }else{
                        assert.equal(job.status,downstreamFailed?"failed":"completed",label);
                        assert.equal(completion.terminal.kind,downstreamFailed?"execution_error":"execution_success",label);
                        if(downstreamFailed){
                            const failure=evidence.events.find(e=>e.kind==="execution_error");
                            assert.notEqual(String(failure?.node),rmId,label+" failure must be downstream");
                        }
                        const connected=rm.inputs.model!==undefined;
                        const intent=rm.inputs.resolution_intent?JSON.parse(rm.inputs.resolution_intent):null;
                        const snap=v=>{const lo=Math.floor(v/spatial)*spatial;return Math.max(spatial,v-lo<=spatial/2?lo:lo+spatial);};
                        const action=intent?.action;
                        const represented=expectedPair??(action?.kind==="pair"?
                            [snap(action.width),snap(action.height)]:[snap(rm.inputs.width),snap(rm.inputs.height)]);
                        const expected=[{connected,model_family:connected?"SD15":null,
                            format_family:connected?(channels===128?"Flux2":"Flux"):null,
                            channels,spatial,dimensions:2,temporal:1,
                            requested:[rm.inputs.width,rm.inputs.height],
                            represented,
                            batch:rm.inputs.batch_size}];
                        assert.deepEqual(payload,expected,label+" authoritative allocation metadata");
                        if(!downstreamFailed){
                            const sinkId=await page.evaluate(()=>String(window.__nativeFeedbackProbe.sink.id));
                            const latent=JSON.parse(job.outputs[sinkId].mli[0]);
                            assert.deepEqual(latent.shape,[rm.inputs.batch_size,channels,represented[1]/spatial,represented[0]/spatial],label+" downstream tensor geometry");
                        }
                        assert.ok(delivered.length>0,label+" native metadata event missing");
                        for(const e of delivered)assert.deepEqual(e.payload,payload,label);
                        if(cached!==undefined)assert.equal(cacheIds.includes(rmId),cached,label+" cache classification");
                    }
                    const expectedPhase=changed?"stale":error?"failed":"evaluated";
                    await page.waitForFunction(phase=>window.__nativeFeedbackProbe.rm.resolutionMaster.latentExecutionFeedback?.phase===phase,expectedPhase);
                    if(label!=="subgraph"){
                        const expectedLabel=changed?"LAT Auto · stale":error?"LAT Auto · run failed":payload[0].connected
                            ?"LAT Auto · "+channels+"×"+spatial:"LAT Auto · no MODEL";
                        await page.waitForFunction(label=>window.__nativeFeedbackProbe.rm.resolutionMaster.workspaceSurface.root
                            .querySelector('[data-control="headerLatValueArea"]').dataset.latentLabel===label,expectedLabel);
                        evidence.selector=await page.evaluate(()=>{
                            const button=window.__nativeFeedbackProbe.rm.resolutionMaster.workspaceSurface.root.querySelector('[data-control="headerLatValueArea"]');
                            return {label:button.dataset.latentLabel,phase:button.dataset.latentState,tooltip:button.title,
                                glyph:button.querySelector("[data-rm-glyph]")?.dataset.rmGlyph??null};
                        });
                        if(!changed&&!error&&payload[0].connected){
                            assert.equal(evidence.selector.glyph,"success",label);
                            assert.ok(evidence.selector.tooltip.includes(payload[0].model_family),label);
                            assert.ok(evidence.selector.tooltip.includes(payload[0].represented.join("×")),label);
                            if(downstreamFailed)assert.match(evidence.selector.tooltip,/workflow did not complete successfully/,label);
                        }else assert.notEqual(evidence.selector.glyph,"success",label);
                        if(expectedPair&&!changed&&!error){
                            assert.deepEqual(payload[0].represented,expectedPair);
                            console.log("NATIVE_SIZING_INTENT",JSON.stringify({inputs:rm.inputs,metadata:payload[0],selector:evidence.selector}));
                        }
                        if(error)await assertOwnedRendering(page.locator('[data-resolution-master-workspace="true"]').filter({visible:true}),
                            "real failed Auto selector");
                    }
                    await save();
                };
                await submit("fresh",128,16);
                // Capture the actually evaluated Auto state, not a mockup or
                // manual selector. Preserve state while changing only the view.
                await page.evaluate(async()=>{
                    const app=window.app;
                    if(app.extensionManager?.setting?.set)await app.extensionManager.setting.set("Comfy.ColorPalette","dark");
                    else await app.ui.settings.setSettingValue("Comfy.ColorPalette","dark");
                });
                const surface=page.locator('[data-resolution-master-workspace="true"]').filter({visible:true});
                const autoSnapshot=()=>page.evaluate(()=>{
                    const c=window.__nativeFeedbackProbe.rm.resolutionMaster;
                    return {format:c.getFormatState(),latent:c.latentTypeWidget.value,
                        result:c.latentExecutionFeedback?.data,label:c.workspaceSurface.root.querySelector('[data-control="headerLatValueArea"]').dataset.latentLabel,
                        batch:c.batchSizeWidget.value,scale:c.node.properties.rescaleValue};
                });
                const prefix="regression-artifacts/host/native-feedback-auto-"+(mode?"vue":"classic");
                const before=await autoSnapshot();
                assert.equal(before.label,"LAT Auto · 128×16");
                await assertOwnedRendering(surface,"real evaluated Auto selector in Compact");
                await page.mouse.move(1500,1250);
                await surface.screenshot({path:prefix+"-compact.png",animations:"disabled"});
                await surface.locator('[data-control="compactToggleBtn"]').click();
                await page.waitForFunction(()=>!window.__nativeFeedbackProbe.rm.resolutionMaster.isCompactWorkspace());
                await page.waitForFunction(()=>window.__nativeFeedbackProbe.rm.resolutionMaster.workspaceSurface.root
                    .querySelector('[data-control="headerLatValueArea"]').dataset.latentState==="success");
                await assertOwnedRendering(surface,"real evaluated Auto selector in Expanded");
                await page.mouse.move(1500,1250);
                const after=await autoSnapshot();
                assert.deepEqual(after,before,"Auto view transition changed execution settings");
                await writeFile(prefix+"-evidence.json",JSON.stringify({
                    commit:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,dpr,renderer:record.renderer,
                    before,after,promptId:record.cases[0].promptId
                },null,2));
                await surface.locator('[data-control="compactToggleBtn"]').click();
                await page.waitForFunction(()=>window.__nativeFeedbackProbe.rm.resolutionMaster.isCompactWorkspace());
                await submit("cached",128,16,{cached:true});
                // Shared native prompt/receipt semantics need one exhaustive pass.
                // Both renderers still exercise actual execution, cache, stale,
                // failure, reload and subgraph feedback in their own host.
                if(mode){
                    // Exercise the real product's native declared intent, not
                    // the M01 temporary serializeValue projection. Invalidate the
                    // exact receipt via a real upstream change before the edit.
                    await page.evaluate(()=>{
                        const s=window.__nativeFeedbackProbe,c=s.rm.resolutionMaster;
                        s.urcIntentRestore=[c.widthWidget.value,c.heightWidget.value];
                        c.withWorkspaceChange(()=>s.set(s.patch,"kind","flux"));
                    });
                    await page.waitForFunction(()=>window.__nativeFeedbackProbe.rm.resolutionMaster.latentExecutionFeedback?.phase==="stale");
                    record.urcIntentTransport=await page.evaluate(async()=>{
                        const app=window.app,s=window.__nativeFeedbackProbe,c=s.rm.resolutionMaster;
                        c.withWorkspaceChange(()=>{
                            s.set(s.patch,"kind","flux2");
                            if(c.getResolutionGrid()!==8||!c.setDimensions(960,640)||!c.toggleResolutionLock("ratio")||
                                !c.setReferenceDimension("width",1003))throw Error("URC product intent setup failed");
                        });
                        const {workflow,output}=await app.graphToPrompt();
                        const saved=workflow.nodes.find(n=>String(n.id)===String(s.rm.id));
                        return {width:c.widthWidget.value,height:c.heightWidget.value,grid:c.getResolutionGrid(),
                            inputs:output[String(s.rm.id)].inputs,workflowValues:saved.widgets_values,
                            named:saved.widgets_values_named??null};
                    });
                    assert.deepEqual([record.urcIntentTransport.width,record.urcIntentTransport.height],[1000,664]);
                    assert.equal(record.urcIntentTransport.grid,8);
                    assert.deepEqual(JSON.parse(record.urcIntentTransport.inputs.resolution_intent),
                        {v:1,lock:"ratio",target:1.5,action:{kind:"width",value:1003}});
                    await save();
                    await submit("urc-product-raw-intent",128,16,{cached:false,expectedPair:[1008,672]});
                    await page.evaluate(()=>{
                        const s=window.__nativeFeedbackProbe,c=s.rm.resolutionMaster;
                        c.withWorkspaceChange(()=>{
                            c.toggleResolutionLock("ratio");
                            if(!c.setDimensions(...s.urcIntentRestore))throw Error("URC intent restore failed");
                        });
                    });
                    // URC-M01: equal upstream API prompt inputs do NOT imply equal
                    // native MODEL output. The fixture uses the host's supported
                    // IS_CHANGED mechanism to alternate effective latent formats.
                    const modelIdentity=async()=>page.evaluate(async()=>{
                        const s=window.__nativeFeedbackProbe,app=window.app;
                        const {promptSignature}=await import("/extensions/ResolutionMaster/node/latent_feedback.js");
                        const {output}=await app.graphToPrompt();
                        const id=String(s.rm.id),link=output[id].inputs.model;
                        return {root:promptSignature(output,id),model:promptSignature(output,String(link[0])),
                            width:output[id].inputs.width,height:output[id].inputs.height,
                            phase:s.rm.resolutionMaster.latentExecutionFeedback?.phase??null};
                    });
                    await page.evaluate(()=>{
                        const s=window.__nativeFeedbackProbe,c=s.rm.resolutionMaster;
                        s.urcDimensions=[c.widthWidget.value,c.heightWidget.value];
                        const n=window.LiteGraph.createNode("MLIContractVolatilePatch");
                        if(!n)throw Error("Missing URC volatile native MODEL fixture");
                        s.graph.add(n);s.volatile=n;
                        s.model.connect(0,n,n.inputs.findIndex(x=>x.name==="model"));
                        n.connect(0,s.rm,s.rm.inputs.findIndex(x=>x.name==="model"));
                    });
                    await submit("urc-volatile-first",128,16,{cached:false});
                    record.urcModelIdentity={first:await modelIdentity(),edits:[]};
                    for(const delta of [16,32]){
                        await page.evaluate(delta=>{
                            const s=window.__nativeFeedbackProbe;
                            const c=s.rm.resolutionMaster;
                            c.withWorkspaceChange(()=>{
                                if(!c.setDimensions(s.urcDimensions[0]+delta,s.urcDimensions[1]))
                                    throw Error("URC dimension edit failed");
                            });
                        },delta);
                        await page.waitForFunction(()=>window.__nativeFeedbackProbe.rm.resolutionMaster.latentExecutionFeedback?.phase==="stale");
                        const snapshot=await modelIdentity();
                        record.urcModelIdentity.edits.push(snapshot);
                        await save();
                        assert.equal(snapshot.model,record.urcModelIdentity.first.model,"dimension edit leaves MODEL prompt closure unchanged");
                        assert.notEqual(snapshot.root,record.urcModelIdentity.first.root,"full result receipt must change");
                    }
                    await submit("urc-volatile-second",16,8,{cached:false});
                    record.urcModelIdentity.second=await modelIdentity();
                    console.log("EFFECTIVE_MODEL_IDENTITY",JSON.stringify(record.urcModelIdentity));
                    assert.equal(record.urcModelIdentity.second.model,record.urcModelIdentity.first.model,"same MODEL prompt, different effective format");
                    await save();
                    await page.evaluate(()=>{
                        const s=window.__nativeFeedbackProbe;
                        s.graph.remove(s.volatile);
                        s.patch.connect(0,s.rm,s.rm.inputs.findIndex(x=>x.name==="model"));
                        if(!s.rm.resolutionMaster.setDimensions(...s.urcDimensions))throw Error("URC diagnostic restore failed");
                    });
                    await page.evaluate(()=>{
                        const s=window.__nativeFeedbackProbe,c=s.rm.resolutionMaster;
                        s.originalDimensions=[c.widthWidget.value,c.heightWidget.value];
                        // Each renderer uses a distinct uncached allocation.
                        if(!c.setDimensions(s.originalDimensions[0]+80,s.originalDimensions[1]+64))
                            throw Error("Cannot set downstream failure fixture size");
                        s.set(s.sink,"fail",true);
                    });
                    await submit("downstream-error-after-latent",128,16,{downstreamFailed:true});
                    await page.evaluate(()=>{
                        const s=window.__nativeFeedbackProbe;
                        if(!s.rm.resolutionMaster.setDimensions(...s.originalDimensions))throw Error("Cannot restore fixture dimensions");
                        s.set(s.sink,"fail",false);
                    });
                    await submit("restored-after-downstream-error",128,16);
                }
                // A real native graph transaction that changes only the
                // presentation must keep a matching successful receipt.
                await page.evaluate(()=>{
                    const c=window.__nativeFeedbackProbe.rm.resolutionMaster;
                    c.setFocusMode(!c.isCompactWorkspace());
                });
                await page.waitForFunction(()=>window.__nativeFeedbackProbe.rm.resolutionMaster.workspaceSurface.root
                    .querySelector('[data-control="headerLatValueArea"]').dataset.latentState==="success");
                // Unrelated native prompt changes must not invalidate an
                // upstream model receipt (e.g. sampler control-after-generate).
                await page.evaluate(()=>{
                    const s=window.__nativeFeedbackProbe;
                    s.rm.resolutionMaster.withWorkspaceChange(()=>{
                        const n=window.LiteGraph.createNode("MLIContractModel");
                        if(!n)throw Error("Missing independent model fixture");
                        s.graph.add(n);s.set(n,"family","flux");s.unrelated=n;
                    });
                });
                await page.waitForFunction(()=>window.__nativeFeedbackProbe.rm.resolutionMaster.workspaceSurface.root
                    .querySelector('[data-control="headerLatValueArea"]').dataset.latentState==="success");
                await page.evaluate(()=>{
                    const s=window.__nativeFeedbackProbe;
                    s.rm.resolutionMaster.withWorkspaceChange(()=>s.set(s.patch,"kind","flux"));
                });
                await page.waitForFunction(()=>window.__nativeFeedbackProbe.rm.resolutionMaster.workspaceSurface.root
                    .querySelector('[data-control="headerLatValueArea"]').dataset.latentState==="stale");
                await submit("effective-patch",16,8,{cached:false});
                // A native workflow load must clear transient feedback even
                // when the saved node IDs and execution inputs are identical.
                await page.evaluate(async()=>{
                    const app=window.app,s=window.__nativeFeedbackProbe;
                    const old=s.rm.resolutionMaster,ids=Object.fromEntries(
                        ["model","patch","rm","sink"].map(key=>[key,s[key].id]));
                    const workflow=structuredClone(app.rootGraph.serialize());
                    await app.loadGraphData(workflow);
                    s.graph=app.rootGraph;
                    for(const [key,id] of Object.entries(ids)){
                        s[key]=s.graph.getNodeById(id);
                        if(!s[key])throw Error("Native reload lost "+key);
                    }
                    if(s.rm.resolutionMaster===old)throw Error("Native reload did not replace the node instance");
                });
                await dismissTemplates();
                await page.waitForFunction(()=>window.__nativeFeedbackProbe.rm.resolutionMaster.workspaceSurface.root
                    .querySelector('[data-control="headerLatValueArea"]').dataset.latentState==="pending");
                assert.equal(await page.evaluate(()=>window.__nativeFeedbackProbe.rm.resolutionMaster.latentExecutionFeedback??null),null);
                await submit("reloaded-workflow",16,8);
                // The native positional roundtrip must preserve the appended
                // intent as well as native values. Reduced-schema migration is
                // exercised separately and finalized in M04.
                record.urcLegacyWorkflow=await page.evaluate(async()=>{
                    const app=window.app,s=window.__nativeFeedbackProbe;
                    const {workflow,output}=await app.graphToPrompt();
                    const saved=structuredClone(workflow);
                    const legacy=saved.nodes.find(n=>String(n.id)===String(s.rm.id));
                    if(!legacy||!Array.isArray(legacy.widgets_values))throw Error("Missing native legacy widget array");
                    const widgetNames=s.rm.widgets.filter(w=>w.serialize!==false).map(w=>w.name);
                    const before={names:widgetNames,values:legacy.widgets_values,named:legacy.widgets_values_named??null,
                        inputs:output[String(s.rm.id)].inputs};
                    delete legacy.widgets_values_named;
                    const ids=Object.fromEntries(["model","patch","rm","sink"].map(key=>[key,s[key].id]));
                    await app.loadGraphData(saved);
                    s.graph=app.rootGraph;
                    for(const [key,id] of Object.entries(ids)){
                        s[key]=s.graph.getNodeById(id);
                        if(!s[key])throw Error("Legacy restore lost "+key);
                    }
                    const restored=await app.graphToPrompt();
                    return {before,after:restored.output[String(s.rm.id)].inputs};
                });
                await save();
                assert.deepEqual(record.urcLegacyWorkflow.after,record.urcLegacyWorkflow.before.inputs,"legacy positional workflow restores native prompt values");
                console.log("NATIVE_POSITIONAL_WORKFLOW",JSON.stringify(record.urcLegacyWorkflow));
                await dismissTemplates();
                // Load the historical v1 native widget order into the actual
                // reduced ResolutionMaster schema in each host renderer.
                record.urcSchema=await page.evaluate(async()=>{
                    const app=window.app,s=window.__nativeFeedbackProbe;
                    const {workflow}=await app.graphToPrompt();
                    const ids=Object.fromEntries(["model","patch","rm","sink"].map(key=>[key,s[key].id]));
                    const previous=structuredClone(workflow);
                    const oldNames=["mode","latent_type","width","height","auto_detect","auto_detect_source","auto_detect_width","auto_detect_height","auto_fit_on_change","auto_resize_on_change","auto_snap_on_change","smart_fit","use_custom_calc","preserve_scaling_ratio","selected_category","snap_value","upscale_value","target_resolution","target_megapixels","auto_detect_presets_json","rescale_mode","rescale_value","batch_size","preserve_scaling_snap"];
                    const oldValues=["Manual","latent_auto",1000,664,false,"backend",0,0,false,false,true,true,true,true,"Flux",64,.5,720,2,"{}","megapixels",.5,2,true];
                    const old=Object.fromEntries(oldNames.map((name,i)=>[name,oldValues[i]]));
                    const retired=["auto_snap_on_change","smart_fit","use_custom_calc","preserve_scaling_ratio","selected_category","snap_value","preserve_scaling_snap"];
                    const migrate=async(named,mp,ratio)=>{
                        const saved=structuredClone(previous),node=saved.nodes.find(n=>String(n.id)===String(ids.rm));
                        Object.assign(node.properties,{resolutionMasterWorkspaceVersion:1,megapixelLock:mp,aspectLock:ratio,
                            aspectLockRatio:1000/664,baseTargetMegapixels:.664,baseAlignment:64,selectedCategory:"Flux",smartFit:true,
                            customPresetsJSON:JSON.stringify({customPresets:{Personal:{Example:{width:1024,height:768}}},hiddenBuiltInPresets:{}})});
                        delete node.properties.selectedPresetGroup;
                        node.widgets_values=[...oldValues];
                        if(named)node.widgets_values_named=old;else delete node.widgets_values_named;
                        await app.loadGraphData(saved);
                        s.graph=app.rootGraph;
                        for(const [key,id] of Object.entries(ids))s[key]=s.graph.getNodeById(id);
                        const restored=await app.graphToPrompt(),inputs=restored.output[String(ids.rm)].inputs;
                        const actual=s.rm.resolutionMaster,props=s.rm.properties;
                        return {inputs,intent:JSON.parse(inputs.resolution_intent),group:props.selectedPresetGroup,
                            retired:retired.filter(name=>Object.hasOwn(inputs,name)),version:props.resolutionMasterWorkspaceVersion,
                            custom:JSON.parse(props.customPresetsJSON),model:inputs.model};
                    };
                    const positional=await migrate(false,true,true),named=await migrate(true,false,true);
                    // Restore the original native workflow for the subsequent
                    // asynchronous/obsolete receipt regression cases.
                    await app.loadGraphData(previous);
                    s.graph=app.rootGraph;
                    for(const [key,id] of Object.entries(ids))s[key]=s.graph.getNodeById(id);
                    return {positional,named,ids};
                });
                await save();
                for(const migrated of [record.urcSchema.positional,record.urcSchema.named]){
                    assert.deepEqual([migrated.inputs.width,migrated.inputs.height,migrated.inputs.batch_size],[1000,664,2]);
                    assert.deepEqual([migrated.inputs.upscale_value,migrated.inputs.target_resolution,migrated.inputs.target_megapixels],[.5,720,2]);
                    assert.equal(migrated.inputs.latent_type,"latent_auto");
                    assert.equal(migrated.inputs.rescale_mode,"megapixels");
                    assert.equal(migrated.version,2);
                    assert.deepEqual(migrated.retired,[]);
                    assert.equal(migrated.group,"Flux");
                    assert.equal(String(migrated.model[0]),String(record.urcSchema.ids.patch));
                    assert.deepEqual(migrated.custom.customPresets.Personal.Example,{width:1024,height:768});
                }
                assert.equal(record.urcSchema.positional.intent.lock,"mp","old explicit MP lock wins over old ratio flag");
                assert.equal(record.urcSchema.named.intent.lock,"ratio");
                console.log("NATIVE_SCHEMA_MIGRATION",JSON.stringify(record.urcSchema));
                await dismissTemplates();
                // Change the real editor after native prompt serialization
                // but before its original POST reaches the backend. The old
                // execution remains real, while the current patch is different.
                await page.route("**/prompt",async route=>{
                    try{
                        await page.evaluate(()=>{const s=window.__nativeFeedbackProbe;s.set(s.patch,"kind","flux2");});
                        await route.continue();
                    }catch(error){await route.abort();throw error;}
                },{times:1});
                await submit("obsolete-queued-patch",16,8,{changed:true});
                await page.evaluate(()=>{const s=window.__nativeFeedbackProbe;s.set(s.patch,"kind","throw");});
                await submit("resolver-error",null,null,{error:true});
                await page.evaluate(()=>{
                    const s=window.__nativeFeedbackProbe;s.set(s.patch,"kind","flux2");
                    s.rm.disconnectInput(s.rm.inputs.findIndex(i=>i.name==="model"));
                });
                await submit("disconnected-fallback",4,8);
                await page.evaluate(()=>{
                    const s=window.__nativeFeedbackProbe;
                    s.patch.connect(0,s.rm,s.rm.inputs.findIndex(i=>i.name==="model"));
                    const result=s.graph.convertToSubgraph(new Set([s.rm]));
                    const inner=result.subgraph.nodes.find(n=>n.type==="ResolutionMaster");
                    if(!inner)throw Error("Missing native subgraph ResolutionMaster");
                    s.rm=inner;
                });
                await submit("subgraph",128,16);
            }catch(error){
                record.error=String(error?.stack??error);throw error;
            }finally{
                await save();
                await page.evaluate(()=>{
                    const s=window.__nativeFeedbackProbe;
                    if(s){s.dispose?.();s.graph.clear();delete window.__nativeFeedbackProbe;}
                });
            }
        }
    }finally{
        await save();
        await setRenderer(originalRenderer);
    }
}
