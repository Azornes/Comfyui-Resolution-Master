import { dimensionIntent } from "./format_model.js";
import { createModuleLogger } from "../log_system/log_funcs.js";
import { performanceDiagnostics } from "../utils/performance_diagnostics.js";

const log = createModuleLogger('resolution_master_canvas_methods');

export const canvasMethods = {
    /**
     * Safely request a canvas update - prevents multiple rapid updates during initialization
     * and graph configuration that can cause ComfyUI freezing issues.
     */
    requestCanvasUpdate(force = false) {
        const diagnosticsToken = performanceDiagnostics.start("requestCanvasUpdate");
        try {
            if (this._disposed) return;
            if (this._isInitializing && !force) {
                this._pendingCanvasUpdate = true;
                return;
            }

            const graph = this.node?.graph ?? this.app?.graph;
            if (!graph) {
                this._pendingCanvasUpdate = true;
                return;
            }

            if (!this._canvasUpdateScheduled) {
                const scheduledAt = performanceDiagnostics.isEnabled() ? performanceDiagnostics.now() : null;
                this._canvasUpdateScheduled = true;
                this._canvasUpdateFrame = requestAnimationFrame(() => {
                    this._canvasUpdateFrame = null;
                    performanceDiagnostics.recordSince("requestCanvasUpdate.frameDelay", scheduledAt);
                    const dirtyToken = performanceDiagnostics.start("requestCanvasUpdate.setDirtyCanvas");
                    try {
                        this._canvasUpdateScheduled = false;
                        this._pendingCanvasUpdate = false;
                        if (this._disposed) return;
                        this.workspaceSurface?.requestDraw();
                        (this.node?.graph ?? this.app?.graph)?.setDirtyCanvas(true);
                    } finally {
                        performanceDiagnostics.end(dirtyToken);
                    }
                });
            }
        } finally {
            performanceDiagnostics.end(diagnosticsToken);
        }
    },

    validateWidgets() {
        return this.widthWidget && this.heightWidget;
    },

    reportMissingDimensionWidgets(context) {
        if (this._loggedMissingDimensionWidgets) return;
        this._loggedMissingDimensionWidgets = true;
        log.warn(`${context}: width/height widgets are unavailable`, {
            nodeId: this.node?.id ?? null,
            hasWidthWidget: !!this.widthWidget,
            hasHeightWidget: !!this.heightWidget
        });
    },

    setDimensions(width, height, options = {}) {
        const diagnosticsToken = performanceDiagnostics.start("setDimensions");
        try {
            if (this._disposed||this.hasLinkedParameter?.()) return false;
            if (!this.validateWidgets()) {
                this.reportMissingDimensionWidgets('setDimensions');
                return false;
            }
            const values=[Number(width),Number(height)];
            if(!values.every(Number.isFinite))return false;
            const minimum=this.latentTypeWidget?.value==="latent_128x16"?16:8;
            const normalized=values.map(v=>Math.max(minimum,Math.min(32768,Math.round(v))));
            [width,height]=normalized;
            this.cancelBackendCalculation?.();
            const p=this.node.properties;
            dimensionIntent(p,width,height,options.formatIntent,!options.formatIntent);
            if(options.exactIntent)p.formatSizing="exact";
            if(!options.formatIntent)this.formatNotice=null;
            if(p.aspectLock&&!options.keepAspectLock)p.aspectLockRatio=p.formatRatio;
            this.node.properties.valueX = width;
            this.node.properties.valueY = height;
            this.widthWidget.value = width;
            this.heightWidget.value = height;
            if (options.updateBackend !== false) {
                this.updateRescaleValue();
            }

            if (options.updateCanvas !== false) {
                this.requestCanvasUpdate();
            }
            return true;
        } finally {
            performanceDiagnostics.end(diagnosticsToken);
        }
    },

    updateCanvasFromWidgets(options = {}) {
        const diagnosticsToken = performanceDiagnostics.start("updateCanvasFromWidgets");
        try {
            if (!this.validateWidgets()) {
                this.reportMissingDimensionWidgets('updateCanvasFromWidgets');
                return;
            }

            const node = this.node;
            const props = node.properties;
            dimensionIntent(props,this.widthWidget.value,this.heightWidget.value);
            props.valueX = this.widthWidget.value;
            props.valueY = this.heightWidget.value;
            if (options.updateBackend !== false) {
                this.updateRescaleValue();
            }
            this.requestCanvasUpdate();
        } finally {
            performanceDiagnostics.end(diagnosticsToken);
        }
    },

    isPointInControl(x, y, control) {
        if (!control) return false;
        return x >= control.x && x <= control.x + control.w &&
               y >= control.y && y <= control.y + control.h;
    }
};
