import { referenceLayout } from "../drawing/reference_layout.js";

// Integrate the host's real sockets without creating disconnected decorative dots.
// Every changed inline property is restored on focus mode, renderer switch or disposal.
export function restoreReferenceHost(c){
    const state=c._referenceHost;
    if(!state)return;
    for(const [el,style] of state.styles)for(const [key,value] of Object.entries(style))el.style[key]=value;
    c._referenceHost=null;
}
export function syncReferenceHost(c,canvas,width,height,translateY=0){
    const host=c._vueCompatLayout, node=host?.nodeElement;
    if(!node||!canvas?.getBoundingClientRect||!c.controls?.menuBtn||c.node.flags?.collapsed){
        restoreReferenceHost(c);return;
    }
    let state=c._referenceHost;
    if(state?.node!==node){restoreReferenceHost(c);state=c._referenceHost={node,styles:new Map()};}
    const set=(el,key,value)=>{
        if(!el?.style)return;
        let old=state.styles.get(el);if(!old){old={};state.styles.set(el,old);}
        if(!(key in old))old[key]=el.style[key];
        if(el.style[key]!==value)el.style[key]=value;
    };
    // Retain a thin native drag/selection header; the workspace supplies the title.
    const header=node.querySelector(".lg-node-header");
    if(header){
        set(header,"minHeight","12px");set(header,"height","12px");
        set(header,"overflow","hidden");
        set(header,"opacity","0");
    }
    const frame=node.querySelector('[data-testid="node-inner-wrapper"]');
    const body=node.querySelector('[data-part="node-body"]');
    set(frame,"background","transparent");set(body,"background","transparent");
    set(node,"background","transparent");
    set(node,"borderColor","transparent");
    const rect=canvas.getBoundingClientRect(), sx=rect.width/width,sy=rect.height/height;
    if(!(sx>0&&sy>0))return;
    const layout=referenceLayout(width,c.getManualContentStartY());
    state.geometry={width,height,translateY};
    const dots=Array.from(host.slotsElement?.querySelectorAll('[data-testid="slot-connection-dot"]')||[]);
    const ports=dots.map(el=>({el,rect:el.getBoundingClientRect()})).filter(p=>p.rect.width>0&&p.rect.height>0);
    const center=rect.left+rect.width/2;
    const left=ports.filter(p=>p.rect.left+p.rect.width/2<center).sort((a,b)=>a.rect.top-b.rect.top);
    const right=ports.filter(p=>p.rect.left+p.rect.width/2>=center).sort((a,b)=>a.rect.top-b.rect.top);
    // Do not guess when connected widget sockets add extra native ports.
    const place=(items,rows)=>{
        if(items.length!==rows.length)return;
        items.forEach(({el},i)=>{
            // Move the entire native slot row so its label, hit target and dot stay together.
            const target=el.closest?.(".lg-slot")||el;
            const old=state.styles.get(target)?.translate??target.style.translate??"";
            set(target,"translate",old);
            const base=el.getBoundingClientRect();
            const dy=(rect.top+(rows[i].y+translateY)*sy-(base.top+base.height/2))/sy;
            set(target,"translate","0px "+dy+"px");
        });
    };
    place(left,layout.inputs);place(right,layout.outputs);
}
