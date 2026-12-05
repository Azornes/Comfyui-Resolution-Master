import { syncReferenceAccessibility, removeReferenceAccessibility } from "./reference_accessibility.js";
import { subscribeNativeTheme } from "../drawing/canvas_theme.js";
import { REFERENCE_WIDTH } from "../drawing/reference_layout.js";

export const WORKSPACE_WIDGET_NAME = "resolution_master_ui";

// Only this extension's own element is modified. ComfyUI owns all outer
// node chrome, socket geometry, clipping, mounting and graph interaction.
export function installWorkspaceWidget(controller) {
    const { node } = controller;
    if (typeof node.addDOMWidget !== "function" || typeof document === "undefined") return null;
    const root = document.createElement("div");
    root.dataset.resolutionMasterWorkspace = "true";
    root.style.cssText = "position:relative;width:100%;min-width:0;box-sizing:border-box;overflow:hidden";
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "display:block;width:100%;touch-action:none;user-select:none";
    canvas.setAttribute("aria-hidden", "true");
    root.append(canvas);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    let frame = null;
    let disposed = false;
    let pointerId = null;
    let width = REFERENCE_WIDTH, height = 0;
    const requestedWidth = () => Math.max(1, Number(node.size?.[0]) || REFERENCE_WIDTH);
    const currentWidth = () => root.clientWidth || requestedWidth();
    const getHeight = () => Math.ceil(controller.calculateNeededHeight(currentWidth()));
    const point = e => {
        const rect = canvas.getBoundingClientRect();
        if (!(rect.width > 0 && rect.height > 0)) return null;
        return {
            canvasX: node.pos[0] + (e.clientX-rect.left)*width/rect.width,
            canvasY: node.pos[1] + (e.clientY-rect.top)*height/rect.height,
            clientX:e.clientX,clientY:e.clientY,shiftKey:e.shiftKey,ctrlKey:e.ctrlKey,
            buttons:e.buttons,button:e.button,
            preventDefault:()=>e.preventDefault(),stopPropagation:()=>e.stopPropagation()
        };
    };
    const render = () => {
        frame = null;
        if (disposed || controller._disposed || !root.isConnected || node.flags?.collapsed || widget.hidden) return;
        width = currentWidth();
        height = getHeight();
        const scale = Math.max(1, Math.min(3, globalThis.devicePixelRatio || 1));
        const pixelWidth = Math.max(1, Math.ceil(width*scale));
        const pixelHeight = Math.max(1, Math.ceil(height*scale));
        if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
        if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
        if (root.style.height !== height+"px") root.style.height = height+"px";
        if (canvas.style.height !== height+"px") canvas.style.height = height+"px";
        ctx.setTransform(scale,0,0,scale,0,0);
        ctx.clearRect(0,0,width,height);
        controller._workspaceSize = [width,height];
        controller.drawInterface(ctx);
        syncReferenceAccessibility(controller,canvas,width,height,0);
    };
    const requestDraw = () => {
        if (disposed || controller._disposed || frame !== null) return;
        frame = requestAnimationFrame(render);
    };
    const onDown = e => {
        if (e.button !== 0 || pointerId !== null) return;
        const p = point(e);
        if (!p || !controller.handleMouseDown(p,null,null)) return;
        e.preventDefault(); e.stopPropagation();
        if (controller.activeDrag) {
            pointerId = e.pointerId;
            canvas.setPointerCapture?.(pointerId);
        }
        requestDraw();
    };
    const onMove = e => {
        const p = point(e);
        if (!p) return;
        if (pointerId === e.pointerId && controller.activeDrag) {
            e.stopPropagation();
            controller.handleMouseMove(p,null,null);
        } else if (pointerId === null) {
            controller.handleMouseHover(p,null,null);
            canvas.title = controller.hoverElement==="workspaceStatusBtn"?controller.workspaceFeedback?.details||"":controller.tooltips?.[controller.hoverElement] || "";
        }
    };
    const finish = (e, applyFinal = false) => {
        if (pointerId === null || (e && pointerId !== e.pointerId)) return;
        const id = pointerId;
        pointerId = null;
        if (applyFinal) {
            const p=point(e);
            if (p && controller.activeDrag) controller.handleMouseMove({...p,buttons:1},null,null);
        }
        controller.handleMouseUp();
        if (canvas.hasPointerCapture?.(id)) canvas.releasePointerCapture(id);
        requestDraw();
    };
    const onUp = e => finish(e,true);
    const onCancel = e => finish(e);
    const onLeave = () => {
        if (pointerId !== null) return;
        controller.hoverElement = null;
        canvas.title = "";
        requestDraw();
    };
    const listeners={pointerdown:onDown,pointermove:onMove,pointerup:onUp,pointercancel:onCancel,lostpointercapture:onCancel,pointerleave:onLeave};
    for(const [type,handler] of Object.entries(listeners))canvas.addEventListener(type,handler);
    root.style.height = getHeight()+"px";
    const widget = node.addDOMWidget(WORKSPACE_WIDGET_NAME,WORKSPACE_WIDGET_NAME,root,{
        serialize:false, hideOnZoom:true, margin:0, vueNodeRenderer:"dom",
        getValue:()=>"", setValue:()=>{}, getMinHeight:getHeight, getHeight,
        getMaxHeight:getHeight, onDraw:requestDraw, afterResize:requestDraw,
        onHide:()=>{finish(null);removeReferenceAccessibility(controller);}
    });
    if (!widget) return null;
    widget.serialize = false;
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(requestDraw) : null;
    observer?.observe(root);
    let unsubscribeTheme=subscribeNativeTheme(root.ownerDocument,requestDraw);
    requestDraw();
    return {
        widget,root,requestDraw,
        cancelGesture:()=>finish(null),
        resume() {
            if(!disposed)return;
            disposed=false;
            for(const [type,handler] of Object.entries(listeners))canvas.addEventListener(type,handler);
            observer?.observe(root);
            unsubscribeTheme=subscribeNativeTheme(root.ownerDocument,requestDraw);
            requestDraw();
        },
        dispose() {
            if (disposed) return;
            finish(null);
            disposed=true;
            if (frame !== null) cancelAnimationFrame(frame);
            frame=null;
            observer?.disconnect();
            unsubscribeTheme();
            for(const [type,handler] of Object.entries(listeners))canvas.removeEventListener(type,handler);
            removeReferenceAccessibility(controller);
            controller._workspaceSize=null;
        }
    };
}
