import { createWorkspaceView } from "./workspace_view.js";
import { subscribeNativeTheme } from "../drawing/canvas_theme.js";
import { REFERENCE_WIDTH } from "../drawing/reference_layout.js";

const WORKSPACE_WIDGET_NAME = "resolution_master_ui";
const styles=new WeakMap();
function ensureStyles(doc){
    if(styles.has(doc))return styles.get(doc);
    const link=doc.createElement("link");
    link.rel="stylesheet";
    link.href=new URL("../styles/workspace.css",import.meta.url).href;
    const ready=new Promise(resolve=>{
        link.addEventListener("load",()=>resolve(true),{once:true});
        link.addEventListener("error",()=>{styles.delete(doc);link.remove();resolve(false);},{once:true});
    });
    styles.set(doc,ready);doc.head.append(link);return ready;
}

// The host owns the widget placement, native ports, shell and graph zoom.
export function installWorkspaceWidget(controller){
    const {node}=controller;
    if(typeof node.addDOMWidget!=="function"||typeof document==="undefined")return null;
    const root=document.createElement("div");
    root.dataset.resolutionMasterWorkspace="true";
    const view=createWorkspaceView(controller,root);
    let frame=null,disposed=false,widget,measuredHeight=0,styleReady=false,laidOut=false;
    const content=root.querySelector(".rm-content");
    const width=()=>root.clientWidth||Number(node.size?.[0])||REFERENCE_WIDTH;
    const getHeight=()=>measuredHeight||controller.calculateNeededHeight(width());
    const render=()=>{
        if(disposed||controller._disposed||widget?.hidden)return;
        view.render();
        if(!root.isConnected||!styleReady||widget?.hidden||node.flags?.collapsed)return;
        const h=Math.ceil(content.offsetHeight);
        if(h<=0)return;
        const previous=measuredHeight;
        measuredHeight=h;controller._workspaceSize=[width(),h];
        if(!laidOut||h!==previous){
            laidOut=true;
            const size=node.computeSize?.();
            if(size&&Number.isFinite(size[1])&&size[1]>0){
                node.setSize?.([node.size[0],size[1]]);
                node.updateArea?.();
            }
            controller.requestCanvasUpdate?.(true);
        }
    };
    const requestDraw=()=>{
        if(disposed||controller._disposed||frame!==null)return;
        frame=requestAnimationFrame(()=>{frame=null;render();});
    };
    view.render();
    widget=node.addDOMWidget(WORKSPACE_WIDGET_NAME,WORKSPACE_WIDGET_NAME,root,{
        serialize:false,hideOnZoom:false,margin:0,vueNodeRenderer:"dom",
        getValue:()=>"",setValue:()=>{},getMinHeight:getHeight,getHeight,getMaxHeight:getHeight,
        onDraw:requestDraw,afterResize:requestDraw,onHide:()=>view.cancelGesture()
    });
    if(!widget)return null;
    widget.serialize=false;
    const observer=typeof ResizeObserver==="function"?new ResizeObserver(requestDraw):null;
    observer?.observe(content);
    let unsubscribeTheme=subscribeNativeTheme(root.ownerDocument,requestDraw);
    ensureStyles(root.ownerDocument).then(ok=>{
        if(ok){styleReady=true;requestDraw();}
        else {
            // Preserve the failure even while detached; onAdded synchronizes
            // native visibility from this surface when it resumes.
            surface.available=false;
            if(disposed)return;
            controller.syncNativeWidgetVisibility?.();
            node.setSize?.(node.computeSize?.()??node.size);
            controller.requestCanvasUpdate?.(true);
        }
    });
    requestDraw();
    const surface={
        available:true,widget,root,requestDraw,
        getHeight,
        cancelGesture:()=>view.cancelGesture(),
        resume(){
            if(!disposed)return;
            disposed=false;laidOut=false;
            observer?.observe(content);
            unsubscribeTheme=subscribeNativeTheme(root.ownerDocument,requestDraw);
            requestDraw();
        },
        dispose(){
            if(disposed)return;
            view.cancelGesture();disposed=true;
            if(frame!==null)cancelAnimationFrame(frame);
            frame=null;observer?.disconnect();unsubscribeTheme();
            controller._workspaceSize=null;
        }
    };
    return surface;
}
