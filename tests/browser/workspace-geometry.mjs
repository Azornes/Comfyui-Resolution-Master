import assert from "node:assert/strict";

// Shared DOM evidence: check the actual rendered rectangles, never approximate
// the production geometry with another layout implementation.
export async function assertWorkspaceGeometry(surface){
    const result=await surface.evaluate(root=>{
        const q=selector=>root.querySelector(selector);
        const rect=el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
        const plane=q(".rm-frame"),frame=rect(q("[data-frame]")),viewport=rect(plane);
        const scale=viewport.width/plane.offsetWidth,tol=.5*scale+.1;
        const issues=[];
        const check=(ok,message)=>{if(!ok)issues.push(message);};
        const near=(a,b)=>Math.abs(a-b)<=tol;
        const overlap=(a,b)=>a.left<b.right-tol&&a.right>b.left+tol&&a.top<b.bottom-tol&&a.bottom>b.top+tol;
        const inside=(a,b)=>a.left>=b.left-tol&&a.right<=b.right+tol&&a.top>=b.top-tol&&a.bottom<=b.bottom+tol;
        const cx=r=>(r.left+r.right)/2,cy=r=>(r.top+r.bottom)/2;
        const center=q(".rm-center"),measures={center:rect(center)};
        for(const key of ["width","height","output","batch"]){
            const el=q('[data-metric="'+key+'"]');
            measures[key]=rect(el);
            check(el.scrollWidth<=el.clientWidth+1,key+" text overflow");
            const button=el.querySelector("button");
            if(button)check(button.scrollWidth<=button.clientWidth+1,key+" value overflow");
        }
        check(!q(".rm-metrics"),"separate metrics table");
        check(root.querySelectorAll('[data-value="ratio"]').length===1,"duplicate ratio");
        const ratio=Number(q('[data-handle="formatHandleX"]').getAttribute("aria-valuenow"));
        check(Number.isFinite(ratio)&&Math.abs(frame.width/frame.height/ratio-1)<.01,"incorrect frame ratio");
        check(inside(frame,viewport),"frame outside viewport");
        const entries=Object.entries(measures);
        const handles=[...plane.querySelectorAll("[data-handle]")].filter(el=>el.getClientRects().length).map(el=>({...rect(el),name:el.dataset.handle}));
        for(let i=0;i<handles.length;i++){
            const handle=handles[i];
            check(inside(handle,viewport),handle.name+" outside viewport");
            for(const other of handles.slice(i+1))check(!overlap(handle,other),handle.name+" overlaps "+other.name);
        }
        check(handles.some(h=>["formatHandleX","formatHandleLeft"].includes(h.name)),"missing horizontal handle");
        check(handles.some(h=>["formatHandleY","formatHandleBottom"].includes(h.name)),"missing vertical handle");
        for(let i=0;i<entries.length;i++){
            const [key,box]=entries[i];
            check(inside(box,viewport),key+" outside viewport");
            for(const [other,next] of entries.slice(i+1))check(!overlap(box,next),key+" overlaps "+other);
            for(const handle of handles)check(!overlap(box,handle),key+" overlaps handle");
            if(key!=="center")check(!overlap(box,frame),key+" overlaps frame");
        }
        check(near(cx(measures.width),cx(frame))&&measures.width.top>=frame.bottom-tol,"width not centered below frame");
        check(near(cy(measures.height),cy(frame))&&measures.height.left>=frame.right-tol,"height not centered right of frame");
        check(near(measures.output.left,viewport.left+8*scale)&&near(measures.output.bottom,viewport.bottom-8*scale),"scale not at lower left");
        check(near(measures.batch.right,viewport.right-8*scale)&&near(measures.batch.bottom,viewport.bottom-8*scale),"batch not at lower right");
        const c=measures.center;
        switch(center.dataset.placement){
            case "inside":check(inside(c,frame)&&near(cx(c),cx(frame))&&near(cy(c),cy(frame)),"inside group not centered");break;
            case "left":check(c.right<=frame.left+tol&&near(cy(c),cy(frame)),"left group not clear of frame");break;
            case "above":check(c.bottom<=frame.top+tol&&near(cx(c),cx(frame)),"above group not clear of frame");break;
            default:check(false,"missing central group placement");
        }
        const actions=["ratio","size"].map((name,i)=>{
            const value=q('[data-value="'+name+'"]'),button=q('[data-control="'+(i?"megapixelLockBtn":"swapBtn")+'"]');
            const group=value.parentElement,v=rect(value),b=rect(button);
            check(group.matches(".rm-center-row")&&group.parentElement===center&&value.nextElementSibling===button,"misplaced "+name+" action");
            check(value.scrollWidth<=value.clientWidth+1&&button.scrollWidth<=button.clientWidth+1,name+" action overflow");
            check(b.left>v.right&&near(b.left-v.right,parseFloat(getComputedStyle(group).columnGap)*scale),name+" action gap");
            check(near(cy(b),cy(v)),name+" action vertical alignment");
            return b;
        });
        check(actions[0].y<actions[1].y&&near(actions[0].width,actions[1].width)&&near(actions[0].height,actions[1].height),"central action order/size");
        return {issues,ratio,viewport,frame,measures,a:actions[0],b:actions[1]};
    });
    assert.deepEqual(result.issues,[],JSON.stringify(result));
    return {a:result.a,b:result.b};
}
