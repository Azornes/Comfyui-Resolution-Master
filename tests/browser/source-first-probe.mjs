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
    try{
     const card=page.locator('.localimage-image-card[data-original-name="sf-PNG-1.png"]').filter({visible:true}).first();
     // Actual rendered Gallery card click, not a synthetic event injection.
     await card.waitFor({state:"visible",timeout:20000});
     await clear();await card.click();
     const selected=await page.evaluate(async id=>{
       const n=window.app.graph.getNodeById(id);
       const result={};
       for(const name of ["selected_image","source_folder"]){
         const w=n.widgets.find(w=>w.name===name);
         result[name]={value:w.value,serialized:await w.serializeValue?.()};
       }
       return result;
     },id);
     assert.equal(selected.selected_image.serialized,"sf-PNG-1.png");
     const selectedEvents=await events();
     await clear();await card.click();
     return {selected,selectedEvents,clearEvents:await events()};
    }finally{await remove(id);}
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
