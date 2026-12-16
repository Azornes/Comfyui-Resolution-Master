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
        check(plane.clientHeight>=298&&plane.clientHeight<=380,"visualization height outside responsive bounds");
        check(near(viewport.height,plane.clientHeight*scale),"visualization height does not follow graph zoom");
        for(const key of ["width","height"])check(!q('[data-metric="'+key+'"] .rm-measure-heading'),key+" redundant visible heading");
        const rotation=new DOMMatrix(getComputedStyle(q('[data-metric="height"]')).transform);
        check(Math.abs(rotation.a)<.001&&Math.abs(rotation.b+1)<.001,"height metric must rotate -90 degrees");
        const lockRotation=rotation.multiply(new DOMMatrix(getComputedStyle(q('[data-control="heightLockBtn"]')).transform));
        check(Math.abs(lockRotation.a-1)<.001&&Math.abs(lockRotation.b)<.001,"height lock must remain upright");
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

// Scaling options are content-sized and left-aligned, not equal-width tabs.
// Use actual label/text rectangles and normalize for native graph zoom.
export async function assertScalingMethodGeometry(group){
    const geometry=await group.evaluate(el=>{
        const box=el.getBoundingClientRect(),scale=box.width/el.offsetWidth;
        const labels=[...el.querySelectorAll("label")].map(label=>{
            const b=label.getBoundingClientRect(),t=label.querySelector("span").getBoundingClientRect();
            return {left:(b.left-box.left)/scale,right:(b.right-box.left)/scale,
                top:(b.top-box.top)/scale,height:b.height/scale,textRight:(t.right-box.left)/scale};
        });
        return {labels,width:box.width/scale};
    });
    const {labels,width}=geometry;
    assert.equal(labels.length,2);
    const near=(a,b)=>Math.abs(a-b)<=1;
    assert.ok(near(labels[0].left,0),"Scaling methods must start at the left edge: "+JSON.stringify(geometry));
    for(let i=0;i<labels.length;i++){
        const label=labels[i];
        assert.ok(near(label.right,label.textRight),"Scaling options must fit their content");
        assert.ok(near(label.top,labels[0].top)&&near(label.height,labels[0].height),"Scaling options must share a row");
        if(i)assert.ok(near(label.left-labels[i-1].right,16),"Scaling options must have a consistent 16px gap");
    }
    assert.ok(labels.at(-1).right<=width+1,"Scaling options must fit the available width");
}

// Host padding and zoom vary. Measure the rendered content and interactive
// bounds in the same coordinate system as the enclosing DOM widget.
export async function assertWorkspaceFit(surface,label){
    const evidence=await surface.evaluate(root=>{
        const content=root.querySelector(".rm-content"),box=root.getBoundingClientRect();
        const controls=[...root.querySelectorAll("[data-control],[data-format-more]")].filter(el=>el.getClientRects().length);
        const issues=[];
        const plot=root.querySelector(".rm-plot");
        if(plot.getClientRects().length){
            if(plot.offsetHeight<300||plot.offsetHeight>380)issues.push("Visualization height outside responsive bounds");
        }
        const tabs=root.querySelector(".rm-tabs");
        if(tabs?.getClientRects().length){
            const items=[...tabs.querySelectorAll('[role="tab"]')],listStyle=getComputedStyle(tabs);
            if(listStyle.display!=="flex"||listStyle.justifyContent!=="flex-start"||parseFloat(listStyle.borderBottomWidth)!==1)issues.push("Tabs must share a left-aligned baseline");
            if(items.length!==2||items.filter(el=>el.getAttribute("aria-selected")==="true").length!==1)issues.push("Expected exactly one selected tab");
            for(const item of items){
                const style=getComputedStyle(item),selected=item.getAttribute("aria-selected")==="true";
                if(style.backgroundColor!=="rgba(0, 0, 0, 0)"||parseFloat(style.borderRadius)!==0||parseFloat(style.borderTopWidth)!==0||parseFloat(style.borderLeftWidth)!==0||parseFloat(style.borderRightWidth)!==0||style.boxShadow!=="none")issues.push("Tab retains action-button styling");
                if(parseFloat(style.borderBottomWidth)!==2||(selected?style.borderBottomColor!==style.color:style.borderBottomColor!=="rgba(0, 0, 0, 0)"))issues.push("Incorrect tab underline");
                const range=document.createRange();range.selectNodeContents(item);
                const textWidth=range.getBoundingClientRect().width,scale=item.getBoundingClientRect().width/item.offsetWidth;
                if(Math.abs(item.offsetWidth-textWidth/scale-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight))>2)issues.push("Tab width must follow its label");
            }
        }
        for(const group of root.querySelectorAll(".rm-format-row")){
            const buttons=[...group.querySelectorAll("button")];
            if(!group.getClientRects().length)continue;
            const rows=new Map();
            for(const button of buttons){const y=Math.round(button.offsetTop);rows.set(y,(rows.get(y)||0)+1);}
            if(buttons.length!==6||rows.size!==1||[...rows.values()].some(count=>count!==6))issues.push("Expected one row of six formats");
        }
        for(const [index,el] of controls.entries()){
            const key=el.dataset.control??"format-more-"+el.dataset.formatMore,b=el.getBoundingClientRect();
            if(b.left<box.left-1||b.right>box.right+1||b.top<box.top-1||b.bottom>box.bottom+1)issues.push(key+" outside widget");
            // Long user names may ellipsize only when the full name is accessible.
            if(el.tagName==="BUTTON"&&el.scrollWidth>el.clientWidth+1&&
                !(key==="presetDropdown"&&el.title.includes(el.textContent.split(" · ")[0])))issues.push(key+" clipped: "+el.textContent);
            for(const other of controls.slice(index+1)){
                const o=other.getBoundingClientRect();
                if(Math.min(b.right,o.right)>Math.max(b.left,o.left)+1&&Math.min(b.bottom,o.bottom)>Math.max(b.top,o.top)+1)
                    issues.push(key+" overlaps "+other.dataset.control);
            }
        }
        if(content.scrollWidth>content.clientWidth+1)issues.push("horizontal overflow");
        return {inner:root.clientWidth,height:content.offsetHeight,issues};
    });
    console.log("WORKSPACE_BOUNDS",label,JSON.stringify(evidence));
    assert.deepEqual(evidence.issues,[],label);
}
