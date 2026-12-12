// One transient native job receipt for the active editor. No serialized
// state, model inference, polling, queue interception or private host store.
function canonical(value){
    if(Array.isArray(value))return value.map(canonical);
    if(value&&typeof value==="object")return Object.fromEntries(
        Object.keys(value).sort().map(key=>[key,canonical(value[key])]));
    return value;
}
export function promptSignature(prompt,rootId){
    if(!prompt||!Object.hasOwn(prompt,rootId))return null;
    // Use the native API prompt's own resolved links. Unrelated downstream
    // controls (including auto-incremented sampler seeds) cannot affect
    // the ResolutionMaster result. Native literal arrays are wrapped.
    const relevant=Object.create(null),pending=[rootId];
    while(pending.length){
        const id=String(pending.pop());
        if(Object.hasOwn(relevant,id)||!Object.hasOwn(prompt,id))continue;
        const {class_type,inputs}=prompt[id];
        relevant[id]={class_type,inputs};
        for(const value of Object.values(inputs??{})){
            if(Array.isArray(value)&&value.length===2&&Number.isInteger(value[1])&&Object.hasOwn(prompt,String(value[0])))
                pending.push(String(value[0]));
        }
    }
    return JSON.stringify(canonical(relevant));
}
function controllers(graph,result=new Map(),ancestors=new Set()){
    if(!graph||ancestors.has(graph))return result;
    ancestors.add(graph);
    for(const node of graph.nodes??[]){
        if(node.resolutionMaster)result.set(node.resolutionMaster,(result.get(node.resolutionMaster)??0)+1);
        if(node.subgraph)controllers(node.subgraph,result,ancestors);
    }
    ancestors.delete(graph);
    return result;
}
function resolveController(graph,id){
    // Native execution IDs use parent:child paths. Follow the actual
    // subgraph instance, not a local node ID in the currently visible canvas.
    for(let i=id.indexOf(":");i!==-1;i=id.indexOf(":",i+1)){
        const sub=graph.getNodeById(id.slice(0,i))?.subgraph;
        const controller=sub&&resolveController(sub,id.slice(i+1));
        if(controller)return controller;
    }
    return graph.getNodeById(id)?.resolutionMaster;
}
function validPayload(value){
    return value&&typeof value.connected==="boolean"&&
        (value.skipped===undefined||Array.isArray(value.skipped)&&value.skipped.every(step=>["Detect","Fit","Resize"].includes(step)))&&
        ["channels","spatial","dimensions","temporal","batch"].every(key=>Number.isSafeInteger(value[key])&&value[key]>0)&&
        ["requested","represented"].every(key=>Array.isArray(value[key])&&value[key].length===2&&
            value[key].every(n=>Number.isSafeInteger(n)&&n>=(key==="requested"?0:1)))&&
        (!value.connected||(typeof value.model_family==="string"&&typeof value.format_family==="string"));
}
// Reuse the one existing transient receipt. A local native widget edit
// must invalidate even before the graph transaction reconciliation arrives.
export function currentLatentReceipt(controller){
    const result=controller.latentExecutionFeedback;
    if(!result||result.root!==controller.app?.rootGraph)return null;
    const widgets=controller.node?.widgets??[];
    const local={width:controller.widthWidget,height:controller.heightWidget,
        batch_size:controller.batchSizeWidget,latent_type:controller.latentTypeWidget,
        resolution_intent:controller.resolutionIntentWidget};
    for(const [key,value] of Object.entries(result.inputs??{})){
        if(Array.isArray(value))continue;
        const widget=local[key]??widgets.find(w=>w.name===key);
        if(widget&&widget.value!==value)return null;
    }
    return result;
}
function update(controller,result){
    if(controller._disposed)return;
    controller.latentExecutionFeedback=result;
    controller.syncNativeResolutionStep?.();
    controller.requestCanvasUpdate?.(true);
}
export function installLatentFeedback(app,api){
    const root=()=>app.rootGraph;
    let scope=null,run=null,receipt=null,generation=0,revision=0;
    const discard=(phase="stale")=>{
        revision++;
        if(receipt){
            for(const controller of receipt.entries.keys())update(controller,{root:receipt.root,phase});
            receipt=null;
        }
    };
    const reset=()=>{
        generation++;run=null;scope=null;discard();
    };
    // A native graph transaction may be purely presentational (e.g. Compact).
    // Remove the success claim while comparing the actual native prompt, and
    // restore only an unchanged receipt. A changed receipt cannot revive.
    const reconcile=async candidate=>{
        const ticket=++revision;
        for(const controller of candidate.entries.keys())update(controller,{root:candidate.root,phase:"stale"});
        let current=null;
        try{
            if(root()===candidate.root)current=await app.graphToPrompt(candidate.root);
        }catch{/* Unsupported/unavailable native snapshot: do not claim success. */}
        if(ticket!==revision||receipt!==candidate)return;
        if(root()!==candidate.root||current?.workflow?.id!==candidate.workflowId){discard();return;}
        const liveControllers=controllers(candidate.root);
        for(const [controller,entry] of candidate.entries){
            if(liveControllers.get(controller)===1&&resolveController(candidate.root,entry.id)===controller&&!controller._disposed&&
                promptSignature(current.output,entry.id)===entry.signature)update(controller,entry.result);
            else candidate.entries.delete(controller);
        }
        if(!candidate.entries.size)receipt=null;
    };
    api.addEventListener("promptQueueing",()=>{
        generation++;run=null;discard();
        const graph=root();
        scope=graph?{root:graph,controllers:controllers(graph)}:null;
        for(const controller of scope?.controllers.keys()??[])update(controller,null);
    });
    api.addEventListener("execution_start",({detail})=>{
        generation++;discard();run=null;
        if(!scope||root()!==scope.root||!detail?.prompt_id||!detail.workflow_id)return;
        run={scope,generation,promptId:detail.prompt_id,workflowId:detail.workflow_id,terminal:null};
    });
    for(const kind of ["execution_success","execution_error","execution_interrupted"]){
        api.addEventListener(kind,({detail})=>{
            if(run&&detail?.prompt_id===run.promptId&&detail.workflow_id===run.workflowId)run.terminal=kind;
        });
    }
    // The pinned host commits job history before the final executing(null)
    // event. The public frontend event carries only node/null; the preceding
    // stamped terminal event supplies the exact native prompt ID.
    api.addEventListener("executing",async({detail})=>{
        if(detail!==null||!run?.terminal)return;
        const finished=run;run=null;
        try{
            const job=await api.getJobDetail(finished.promptId);
            const graph=finished.scope.root;
            if(generation!==finished.generation||root()!==graph||!job||
                job.id!==finished.promptId||job.workflow_id!==finished.workflowId||!job.workflow?.prompt)return;
            const prompt=job.workflow.prompt,entries=new Map(),ambiguous=new Set();
            for(const [id,node] of Object.entries(prompt)){
                if(node.class_type!=="ResolutionMaster"||node.inputs?.latent_type!=="latent_auto")continue;
                const controller=resolveController(graph,id);
                if(!controller||!finished.scope.controllers.has(controller)||controller._disposed)continue;
                // Shared definitions can have multiple editor instances even
                // if only one path is executable. Do not select one arbitrarily.
                if(finished.scope.controllers.get(controller)!==1||entries.has(controller)){
                    ambiguous.add(controller);continue;
                }
                const payload=job.outputs?.[id]?.resolution_master_latent;
                const data=Array.isArray(payload)&&payload.length===1&&validPayload(payload[0])?payload[0]:null;
                const success=finished.terminal==="execution_success"&&job.status==="completed";
                const failed=finished.terminal!=="execution_success"&&["failed","cancelled"].includes(job.status);
                // The backend emits UI data only after allocation. A later
                // downstream failure does not undo that actual node result.
                const ownError=failed&&String(job.execution_error?.node_id)===id;
                const phase=data&&!ownError&&(success||failed)?"evaluated":failed?"failed":"stale";
                entries.set(controller,{id,signature:promptSignature(prompt,id),
                    result:{root:graph,phase,data:phase==="evaluated"?data:null,
                        incompleteRun:failed,inputs:node.inputs}});
            }
            for(const controller of ambiguous){
                entries.delete(controller);update(controller,{root:graph,phase:"stale"});
            }
            if(!entries.size)return;
            receipt={root:graph,workflowId:finished.workflowId,entries};
            await reconcile(receipt);
        }catch{/* No reliable ownership/evaluation evidence: leave pending or stale. */}
    });
    api.addEventListener("graphChanged",()=>{
        if(scope&&scope.root!==root()){reset();return;}
        if(receipt)return reconcile(receipt);
    });
    api.addEventListener("graphCleared",reset);
    api.addEventListener("reconnecting",reset);
    return {reset};
}
