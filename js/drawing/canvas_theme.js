// Resolve the host's public palette at paint time. No dependency on private Vue
// components or stores. Classic widgets use LiteGraph; Vue uses CSS theme tokens.
// The fallbacks mirror host defaults only for older hosts and headless tests.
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
    const radius=px(css("--node-widget-radius"))??(vue?6:10);
    const nodeRadius=px(css("--node-radius"))??8;
    return {
        surface, inset:field, control:field, field, fieldBottom:field, panel:null,
        hover, active:hover, border, divider:border, text, muted, disabled,
        accent, success, warning, fontFamily, radius, nodeRadius,
        font:"12px "+fontFamily, small:"11px "+fontFamily, label:"600 12px "+fontFamily,
        focus:css("--ring")||accent, shadow:css("--shadow-color")||host.DEFAULT_SHADOW_COLOR||"rgba(0,0,0,.5)"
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
    state.callbacks.add(callback);
    return ()=>{
        state.callbacks.delete(callback);
        if(!state.callbacks.size){
            state.observer.disconnect();state.media?.removeEventListener?.("change",state.notify);
            doc.fonts?.removeEventListener?.("loadingdone",state.notify);observers.delete(doc);
        }
    };
}
