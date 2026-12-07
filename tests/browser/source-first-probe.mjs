// Temporary read-only event observations and native source/export probes.
import {chromium} from "playwright";
import {writeFile} from "node:fs/promises";
import assert from "node:assert/strict";
const report={run:process.env.GITHUB_RUN_ID,head:process.env.NMR_PR_HEAD,dpr:process.env.NMR_DPR,cases:[]};
const browser=await chromium.launch({headless:true});
async function record(mode,label,work){
  let row={mode,label};
  try{row.result=await work();}catch(e){row.error=String(e.stack||e);}
  report.cases.push(row);
  console.log("SOURCE_FIRST_BROWSER",JSON.stringify(row));
  await writeFile("host-artifacts/source-first-browser.json",JSON.stringify(report,null,2));
}
try{
 for(const mode of [false,true]){
  const page=await browser.newPage({viewport:{width:1600,height:1300},deviceScaleFactor:Number(process.env.NMR_DPR||1)});
  try{
   await page.goto("http://127.0.0.1:8189",{waitUntil:"domcontentloaded"});
   await page.waitForFunction(()=>window.app?.graph&&window.LiteGraph?.registered_node_types?.LoadImage,{},{timeout:120000});
   await page.keyboard.press("Escape");
   const close=page.getByRole("button",{name:/^close$/i});
   if(await close.count()===1&&await close.isVisible())await close.click();
   await page.evaluate(async enabled=>{
      const app=window.app;
      if(app.extensionManager?.setting?.set)await app.extensionManager.setting.set("Comfy.VueNodes.Enabled",enabled);
      else await app.ui.settings.setSettingValue("Comfy.VueNodes.Enabled",enabled);
   },mode);
   await page.waitForFunction(enabled=>Boolean(window.LiteGraph.vueNodesMode)===enabled,mode,{timeout:30000});
   await page.evaluate(async()=>{
     const {api}=await import("/scripts/api.js");
     window.sfEvents=[];
     for(const name of ["graphChanged","autoQueueGraphChanged","graphCleared","executed","execution_success"]){
       api.addEventListener(name,()=>window.sfEvents.push({name,at:performance.now()}));
     }
     window.app.graph.clear();
   });
   const add=async type=>page.evaluate(type=>{
     const node=window.LiteGraph.createNode(type);
     if(!node)throw Error("Missing registered node: "+type);
     node.pos=[100,100];window.app.graph.add(node);
     return node.id;
   },type);
   const clear=async()=>page.evaluate(()=>{window.sfEvents.length=0;});
   const events=async()=>{await page.waitForTimeout(1200);return page.evaluate(()=>window.sfEvents.slice());};
   const remove=async id=>page.evaluate(id=>window.app.graph.remove(window.app.graph.getNodeById(id)),id);
   for(const [type,names] of [["LoadImage",["sf-PNG-1.png","sf-large.png"]],["LoadImageOutput",["sf-output.png [output]"]]]){
    await record(mode,type,async()=>{
      const id=await add(type),rows=[];
      try{
       for(const name of names){
        await clear();
        const value=await page.evaluate(({id,name})=>{
          const n=window.app.graph.getNodeById(id),w=n.widgets.find(x=>x.name==="image");
          if(Array.isArray(w.options?.values)&&!w.options.values.includes(name))w.options.values.push(name);
          w.value=name;w.callback?.(name);window.app.graph.setDirtyCanvas(true,true);
          return w.value;
        },{id,name});
        assert.equal(value,name);
        rows.push({selection:name,events:await events(),observation:"native widget callback; not pointer interaction"});
       }
       return rows;
      }finally{await remove(id);}
    });
   }
   await record(mode,"EmptyImage",async()=>{
    const id=await add("EmptyImage");
    try{
     await clear();
     const dims=await page.evaluate(id=>{
       const n=window.app.graph.getNodeById(id);
       for(const [name,value] of [["width",112],["height",72]]){
        const w=n.widgets.find(w=>w.name===name);w.value=value;w.callback?.(value);
       }
       window.app.graph.setDirtyCanvas(true,true);
       return n.widgets.filter(w=>["width","height"].includes(w.name)).map(w=>[w.name,w.value]);
     },id);
     assert.deepEqual(Object.fromEntries(dims),{width:112,height:72});
     const literalEvents=await events();
     const linked=await page.evaluate(id=>{
       const n=window.app.graph.getNodeById(id),src=window.LiteGraph.createNode("PrimitiveNode");
       if(!src)throw Error("PrimitiveNode unavailable");
       window.app.graph.add(src);
       src.connect(0,n,n.inputs.findIndex(x=>x.name==="width"));
       const result={connected:n.inputs.find(x=>x.name==="width")?.link!=null};
       window.app.graph.remove(src);return result;
     },id).catch(e=>({error:String(e)}));
     return {dims,literalEvents,linked};
    }finally{await remove(id);}
   });
   await record(mode,"LocalImageGallery",async()=>{
    const id=await add("LocalImageGallery");
    let sink;
    const observed=[];
    try{
     await page.evaluate(id=>{
       const a=window.app,n=a.graph.getNodeById(id);
       a.canvas.ds.scale=.85;a.canvas.ds.offset=[0,0];
       n.setSize([650,600]);a.graph.setDirtyCanvas(true,true);
     },id);
     const folder=page.locator(".localimage-container-wrapper .source-folder-select").filter({visible:true}).first();
     await folder.waitFor({state:"visible",timeout:20000});
     await page.waitForFunction(id=>{
       const g=window.app.graph.getNodeById(id)?._gallery;
       return !g?.isLoading&&g?.availableSourceFolders?.some(f=>f.name==="A")&&g?.availableSourceFolders?.some(f=>f.name==="B")&&g?.availableImages?.length>0;
     },id,{timeout:20000});
     const roots=await page.evaluate(id=>window.app.graph.getNodeById(id)._gallery.availableSourceFolders.filter(f=>["A","B"].includes(f.name)),id);
     sink=await add("SaveImage");
     await page.evaluate(({id,sink})=>{
       const g=window.app.graph,n=g.getNodeById(id),out=g.getNodeById(sink);
       out.pos=[1000,100];n.connect(0,out,out.inputs.findIndex(i=>i.type==="IMAGE"));g.setDirtyCanvas(true,true);
     },{id,sink});
     const snapshot=()=>page.evaluate(async id=>{
       const n=window.app.graph.getNodeById(id),p=await window.app.graphToPrompt();
       const fields={};
       for(const name of ["selected_image","source_folder"]){
         const w=n.widgets.find(w=>w.name===name);
         fields[name]={value:w.value,serialized:await w.serializeValue?.()};
       }
       return {fields,properties:{selected_image:n.properties.selected_image,source_folder:n.properties.source_folder,actual_source:n.properties.actual_source},prompt:p.output?.[String(id)]?.inputs??null};
     },id);
     for(const root of roots.sort((a,b)=>a.name.localeCompare(b.name))){
       await folder.selectOption(root.path);
       await page.waitForFunction(({id,root})=>{
         const g=window.app.graph.getNodeById(id)?._gallery;
         return g?.currentSourceFolder===root&&!g.isLoading&&g.availableImages?.some(i=>i.original_name==="same.jpg"||i.name==="same.jpg");
       },{id,root:root.path},{timeout:20000});
       const card=page.locator('.localimage-image-card[data-original-name="same.jpg"]').filter({visible:true}).first();
       await card.waitFor({state:"visible",timeout:15000});
       assert.equal(await card.getAttribute("data-image-source"),root.path);
       await clear();await card.click();
       const selected=await snapshot(),selectedEvents=await events();
       observed.push({root:root.name,selected,selectedEvents});
       assert.equal(selected.fields.selected_image.serialized,"same.jpg");
       assert.equal(selected.fields.source_folder.serialized,root.path);
       assert.equal(selected.prompt?.selected_image,"same.jpg");
       assert.equal(selected.prompt?.source_folder,root.path);
       await clear();await card.click();
       const deselected=await snapshot();
       observed.push({root:root.name,deselected,events:await events()});
       assert.equal(deselected.fields.selected_image.serialized,"");
     }
     // All Folders may expose a different serialized root than the visible selection.
     await folder.selectOption("__ALL__");
     await page.waitForFunction(id=>{
       const g=window.app.graph.getNodeById(id)?._gallery;
       return g?.currentSourceFolder==="__ALL__"&&!g.isLoading&&g.availableImages?.some(i=>i.original_name==="same.jpg");
     },id,{timeout:20000});
     const search=page.locator(".localimage-container-wrapper .search-input").filter({visible:true}).first();
     await search.fill("same.jpg");
     const card=page.locator('.localimage-image-card[data-original-name="same.jpg"]').filter({visible:true}).first();
     await card.waitFor({state:"visible",timeout:15000});
     const cardRoot=await card.getAttribute("data-image-source");
     await clear();await card.click();
     observed.push({root:"__ALL__",cardRoot,selected:await snapshot(),events:await events()});
     return observed;
    }catch(e){
     const state=await page.evaluate(id=>{
       const n=window.app.graph.getNodeById(id),g=n?._gallery;
       return {source:g?.currentSourceFolder,loading:g?.isLoading,images:g?.availableImages?.map(i=>({name:i.name,source:i.source})).slice(0,20),cards:[...document.querySelectorAll(".localimage-image-card")].map(c=>c.dataset.originalName),wrappers:[...document.querySelectorAll(".localimage-container-wrapper")].map(e=>({width:e.clientWidth,height:e.clientHeight,text:e.innerText.slice(0,500)}))};
     },id).catch(e=>({error:String(e)}));
     console.log("SOURCE_FIRST_GALLERY_CONTEXT",JSON.stringify({mode,observed,state}));
     await page.screenshot({path:"host-artifacts/source-first-gallery-"+(mode?"vue":"classic")+".png"}).catch(()=>{});
     throw e;
    }finally{if(sink!==undefined)await remove(sink);await remove(id);}
   });
   await record(mode,"LayerForge",async()=>{
    const id=await add("LayerForgeNode");
    try{
     await page.waitForFunction(id=>!!window.app.graph.getNodeById(id)?.canvasWidget?.canvas?.canvasLayers,id,{timeout:30000});
     await clear();
     const geometry=await page.evaluate(async id=>{
       const n=window.app.graph.getNodeById(id),c=n.canvasWidget.canvas;
       const rows=[];
       for(const [width,height] of [[112,72],[123.9,91.9]]){
         c.outputAreaBounds={...c.outputAreaBounds,width,height};
         const blob=await c.canvasLayers.getFlattenedCanvasAsBlob();
         if(!blob)throw Error("Actual LayerForge export unavailable");
         const bitmap=await createImageBitmap(blob);
         rows.push({bounds:[width,height],png:[bitmap.width,bitmap.height]});bitmap.close();
       }
       return rows;
     },id);
     assert.deepEqual(geometry.map(x=>x.png),[[112,72],[123,91]]);
     return {geometry,events:await events(),observation:"direct real Canvas property + actual export; not pointer resize"};
    }finally{await remove(id);}
   });
  }catch(e){await record(mode,"setup",()=>{throw e;});}
  finally{await page.close();}
 }
}finally{await browser.close();}
if(report.cases.some(x=>x.error))process.exitCode=1;
