// Resolve the host's public palette at paint time. No dependency on private Vue
// components or stores. Classic widgets use LiteGraph; Vue uses CSS theme tokens.
// The fallbacks mirror host defaults only for older hosts and headless tests.
// Resolve opaque colors using the browser's own CSS color parser (including
// color-mix/OKLCH). Hex fast path also makes contrast logic testable headlessly.
const colorContexts=new WeakMap();
function rgb(color,doc){
    const hex=/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color??"");
    if(hex){const h=hex[1].length===3?[...hex[1]].map(c=>c+c).join(""):hex[1];return [0,2,4].map(i=>parseInt(h.slice(i,i+2),16));}
    if(!doc?.createElement)return null;
    let ctx=colorContexts.get(doc);
    if(!ctx){const c=doc.createElement("canvas");c.width=c.height=1;ctx=c.getContext("2d",{willReadFrequently:true});if(!ctx)return null;colorContexts.set(doc,ctx);}
    ctx.fillStyle="#010203";ctx.fillStyle=color;
    if(ctx.fillStyle==="#010203"&&color!=="#010203")return null;
    ctx.clearRect(0,0,1,1);ctx.fillRect(0,0,1,1);
    const [r,g,b,a]=ctx.getImageData(0,0,1,1).data;return a===255?[r,g,b]:null;
}
export function contrastRatio(a,b,doc){
    const x=rgb(a,doc),y=rgb(b,doc);if(!x||!y)return 0;
    const luminance=c=>c.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
    const l=luminance(x),m=luminance(y);return (Math.max(l,m)+.05)/(Math.min(l,m)+.05);
}
export function visibleColor(background,candidates,doc,min=3){
    const available=candidates.filter(Boolean);
    return available.find(c=>contrastRatio(c,background,doc)>=min)
        ?? (rgb(background,doc)?["#000","#fff"].sort((a,b)=>contrastRatio(b,background,doc)-contrastRatio(a,background,doc))[0]:available[0]);
}

export function resolveCanvasTheme(ctx, element = ctx?.canvas) {
    const host=globalThis.LiteGraph??{};
    const doc=element?.ownerDocument??globalThis.document;
    const target=element?.isConnected?element:doc?.documentElement;
    const style=target&&doc?.defaultView?.getComputedStyle?.(target);
    const css=(...names)=>names.map(n=>style?.getPropertyValue(n)?.trim()).find(Boolean);
    const vue=host.vueNodesMode===true;
    const color=(key,tokens,fallback)=>vue
        ? css(...tokens)||host[key]||fallback
        : host[key]||css(...tokens)||fallback;
    const field=color("WIDGET_BGCOLOR",["--input","--component-node-widget-background","--comfy-input-bg"],"#222");
    const text=color("WIDGET_TEXT_COLOR",["--node-widget-value","--foreground","--input-text"],"#ddd");
    const muted=color("WIDGET_SECONDARY_TEXT_COLOR",["--node-foreground","--muted-foreground","--descrip-text"],"#999");
    const disabled=color("WIDGET_DISABLED_TEXT_COLOR",["--node-widget-disabled","--muted-foreground","--descrip-text"],"#666");
    const border=color("WIDGET_OUTLINE_COLOR",["--node-border","--border","--border-color"],"#666");
    const surface=color("NODE_DEFAULT_BGCOLOR",["--node","--component-node-background","--secondary"],"#353535");
    const hover=css("--accent","--component-node-widget-background-hovered","--content-hover-bg")||border;
    const accent=css("--primary","--primary-bg")||text;
    const success=css("--success")||text, warning=css("--warning","--error-text")||text;
    const fontFamily=(vue?style?.fontFamily:host.DEFAULT_FONT)||style?.fontFamily||host.DEFAULT_FONT||"Inter, sans-serif";
    const px=raw=>{
        if(/^\d+(\.\d+)?px$/.test(raw??""))return parseFloat(raw);
        if(/^\d+(\.\d+)?rem$/.test(raw??""))return parseFloat(raw)*(parseFloat(doc?.defaultView?.getComputedStyle?.(doc.documentElement)?.fontSize)||16);
        return undefined;
    };
    const radius=px(css("--node-widget-radius"))??(vue?6:(host.NODE_WIDGET_HEIGHT||20)/2);
    const borderWidth=px(css("--node-widget-border-width"))??1;
    const baseFont=vue?(px(css("--text-xs"))??12):Math.max(10,Math.min(14,(host.NODE_WIDGET_HEIGHT||20)*.6));
    const foreground=css("--foreground","--fg-color")||text;
    const background=css("--background","--bg-color")||surface;
    const selected=css("--muted","--interface-panel-selected-surface")||hover;
    const indicator=visibleColor(field,[foreground,text,accent,border],doc);
    const frameAccent=visibleColor(field,[accent,foreground,text],doc);
    const selectedIndicator=visibleColor(selected,[foreground,text,accent,border],doc);
    const switchOn=vue?foreground:indicator;
    const switchOff=vue?css("--border")||border:border;
    const switchThumbOn=visibleColor(switchOn,[background,field,text],doc);
    const switchThumbOff=visibleColor(switchOff,[background,field,text],doc);
    const readable=visibleColor(field,[text,foreground],doc,4.5);
    const labelColor=visibleColor(field,[muted,text,foreground],doc,4.5);
    const selectionText=visibleColor(selected,[text,foreground],doc,4.5);
    const nodeRadius=px(css("--node-radius"))??8;
    return {
        surface, inset:field, control:field, field, fieldBottom:field, panel:null,
        hover, active:selected, border, divider:border, text:readable, muted:labelColor, disabled,
        accent, indicator, frameAccent, selectedIndicator, selectionText, switchOn, switchOff, switchThumbOn, switchThumbOff,
        success, warning, fontFamily, radius, nodeRadius, borderWidth, baseFont,
        font:baseFont+"px "+fontFamily, small:(baseFont-1)+"px "+fontFamily, label:"600 "+baseFont+"px "+fontFamily,
        focus:visibleColor(field,[css("--ring"),indicator,text],doc), shadow:css("--shadow-color")||host.DEFAULT_SHADOW_COLOR||"rgba(0,0,0,.5)"
    };
}

// One observer per document, shared by mounted workspaces. Theme application
// updates root inline CSS variables / classes; never observe graph subtree.
const observers=new WeakMap();
export function subscribeNativeTheme(doc, callback) {
    if(!doc||typeof MutationObserver==="undefined")return ()=>{};
    let state=observers.get(doc);
    if(!state){
        const callbacks=new Set(), notify=()=>{for(const cb of callbacks)cb();};
        const observer=new MutationObserver(notify);
        for(const target of [doc.documentElement,doc.body])if(target)observer.observe(target,{attributes:true,attributeFilter:["class","style","data-theme"]});
        const media=doc.defaultView?.matchMedia?.("(prefers-color-scheme: dark)");
        media?.addEventListener?.("change",notify);
        doc.fonts?.addEventListener?.("loadingdone",notify);
        state={callbacks,observer,media,notify};observers.set(doc,state);
    }
    const subscription=()=>callback();
    state.callbacks.add(subscription);
    let active=true;
    return ()=>{
        if(!active)return;
        active=false;
        state.callbacks.delete(subscription);
        if(!state.callbacks.size){
            state.observer.disconnect();state.media?.removeEventListener?.("change",state.notify);
            doc.fonts?.removeEventListener?.("loadingdone",state.notify);observers.delete(doc);
        }
    };
}
