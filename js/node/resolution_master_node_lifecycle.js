import { createModuleLogger } from "../log_system/log_funcs.js";
import { DEFAULT_NODE_PROPERTIES } from "./default_node_properties.js";
import {
    findImageInputSlot,
    isImageInputSlot,
    suppressHiddenWidgetInputSlots
} from "./input_slot_utils.js";

const log = createModuleLogger('resolution_master_node_lifecycle');
const RESOLUTION_MASTER_AUX_ID = "Azornes/Comfyui-Resolution-Master";
const VUE_COMPAT_WIDGET_NAME = "resolution_master_ui";

export const nodeLifecycleMethods = {
    initializeProperties() {
        Object.entries(DEFAULT_NODE_PROPERTIES).forEach(([key, defaultValue]) => {
            this.node.properties[key] = this.node.properties[key] ?? defaultValue;
        });
        this.ensureCanonicalPackageMetadata();
    },

    ensureCanonicalPackageMetadata(serializedNode = null) {
        const applyAuxId = properties => {
            if (!properties || typeof properties !== "object" || properties.cnr_id) return;
            properties.aux_id = RESOLUTION_MASTER_AUX_ID;
        };

        this.node.properties = this.node.properties || {};
        applyAuxId(this.node.properties);

        if (serializedNode && typeof serializedNode === "object") {
            serializedNode.properties = serializedNode.properties || {};
            applyAuxId(serializedNode.properties);
        }
    },

    isVueNodesMode() {
        return globalThis.LiteGraph?.vueNodesMode === true;
    },

    isVueCompatPrimaryCanvas(canvasElement) {
        const nodeElement = canvasElement?.closest?.(".lg-node");
        if (!nodeElement) return false;

        const domNodeId = nodeElement.dataset?.nodeId;
        return domNodeId == null || String(domNodeId) === String(this.node.id);
    },

    getVueCompatWidgetHeight() {
        const neededHeight = Math.ceil(Number(this.calculateNeededHeight()) || 0);
        return Math.max(neededHeight, this.node.min_size?.[1] || 200);
    },

    getVueCompatRenderedWidgetHeight() {
        const minimumHeight = this.getVueCompatWidgetHeight();
        if (!this.collapsedSections?.extraControls) return minimumHeight;

        const nodeHeight = Number(this.node.size?.[1]);
        const computedHeight = Number(this.vueCompatWidget?.computedHeight);
        const candidateHeight = Number.isFinite(nodeHeight) && nodeHeight > 0
            ? nodeHeight
            : computedHeight;
        return Number.isFinite(candidateHeight) && candidateHeight > 0
            ? Math.max(minimumHeight, candidateHeight)
            : minimumHeight;
    },

    getVueCompatMinimumWidth() {
        return Math.max(0, Number(this.node.min_size?.[0]) || 330);
    },

    applyVueCompatMinimumWidth() {
        if (!this.isVueNodesMode()) return false;

        const minimumWidth = this.getVueCompatMinimumWidth();
        const currentWidth = Number(this.node.size?.[0]) || 0;
        const minimumHeight = this.getVueCompatWidgetHeight();
        const currentHeight = Number(this.node.size?.[1]) || 0;
        const targetWidth = Math.max(currentWidth, minimumWidth);
        const targetHeight = Math.max(currentHeight, minimumHeight);

        if (currentWidth >= minimumWidth && currentHeight >= minimumHeight) return false;

        this._isApplyingAutoSize = true;
        try {
            if (typeof this.node.setSize === "function") {
                this.node.setSize([targetWidth, targetHeight]);
            } else {
                this.node.size = [targetWidth, targetHeight];
            }
        } finally {
            this._isApplyingAutoSize = false;
        }
        return true;
    },

    getVueCompatBottomBadgeClearance() {
        return 0;
    },

    scheduleVueCompatHeightRedraw() {
        if (this._vueCompatHeightRedrawFrame != null) return;

        const redraw = () => {
            this._vueCompatHeightRedrawFrame = null;
            this.vueCompatWidget?.triggerDraw?.();
        };
        if (typeof requestAnimationFrame === 'function') {
            this._vueCompatHeightRedrawFrame = requestAnimationFrame(redraw);
        } else {
            this._vueCompatHeightRedrawFrame = setTimeout(redraw, 0);
        }
    },

    applyVueCompatAutoSize(widgetHeight = this.getVueCompatWidgetHeight()) {
        if (!this.isVueNodesMode()) return;

        const targetHeight = Math.max(
            Math.ceil(Number(widgetHeight) || 0),
            this.node.min_size?.[1] || 200
        );
        const targetWidth = Math.max(
            Number(this.node.size?.[0]) || 0,
            this.getVueCompatMinimumWidth()
        );
        const widthMatches = Math.abs((Number(this.node.size?.[0]) || 0) - targetWidth) <= 1;
        const heightMatches = Math.abs((Number(this.node.size?.[1]) || 0) - targetHeight) <= 1;
        if (this._vueCompatAutoSizedContentHeight === targetHeight && widthMatches && heightMatches) return;

        this._vueCompatAutoSizedContentHeight = targetHeight;
        if (widthMatches && heightMatches) return;

        this._isApplyingAutoSize = true;
        try {
            if (typeof this.node.setSize === 'function') {
                this.node.setSize([targetWidth, targetHeight]);
            } else {
                this.node.size = [targetWidth, targetHeight];
            }
        } finally {
            this._isApplyingAutoSize = false;
        }
    },

    withVueCompatWidgetSize(callback, widthOverride = null, heightOverride = null) {
        if (!this.isVueNodesMode() || !Array.isArray(this.node.size)) {
            return callback();
        }

        const originalWidth = this.node.size[0];
        const originalHeight = this.node.size[1];
        const widgetWidth = Number(widthOverride) || Number(this._vueCompatWidgetWidth) || originalWidth;
        const widgetHeight = Number(heightOverride) || Number(this._vueCompatWidgetHeight) || originalHeight;

        this.node.size[0] = widgetWidth;
        this.node.size[1] = widgetHeight;
        try {
            return callback();
        } finally {
            this.node.size[0] = originalWidth;
            this.node.size[1] = originalHeight;
        }
    },

    requestVueCompatWidgetDraw(updateHeight = false) {
        const widget = this.vueCompatWidget;
        if (!widget || !this.isVueNodesMode()) return;

        if (updateHeight) {
            const height = this.getVueCompatRenderedWidgetHeight();
            this._vueCompatWidgetHeight = height;
            if (this.collapsedSections?.extraControls) {
                this._vueCompatAutoSizedContentHeight = null;
                this.applyVueCompatMinimumWidth();
            } else {
                this.applyVueCompatAutoSize(height);
            }
        }
        widget.triggerDraw?.();
        this.requestVueCompatSurfaceDraws();
    },

    requestVueCompatSurfaceDraws() {
        const secondarySurfaces = this._vueCompatSecondarySurfaceStates;
        const primarySurface = this._vueCompatPrimarySurface;
        if ((!primarySurface && !secondarySurfaces?.size) || this._vueCompatSurfaceDrawFrame != null) return;

        const redraw = () => {
            this._vueCompatSurfaceDrawFrame = null;
            const surfaces = [
                ...(this._vueCompatPrimarySurface ? [this._vueCompatPrimarySurface] : []),
                ...(this._vueCompatSecondarySurfaceStates || [])
            ];
            for (const surface of surfaces) {
                if (surface.canvasElement?.isConnected === false || surface.redraw?.() === false) {
                    if (surface === this._vueCompatPrimarySurface) {
                        this._vueCompatPrimarySurface = null;
                    } else {
                        this._vueCompatSecondarySurfaceStates?.delete?.(surface);
                    }
                }
            }
        };
        if (typeof requestAnimationFrame === "function") {
            this._vueCompatSurfaceDrawFrame = requestAnimationFrame(redraw);
        } else {
            this._vueCompatSurfaceDrawFrame = setTimeout(redraw, 0);
        }
    },

    resolveVueCompatEventCanvas(e) {
        const candidates = [
            e?.currentTarget,
            e?.target,
            ...(e?.composedPath?.() || [])
        ];
        for (const candidate of candidates) {
            if (!candidate) continue;
            if (candidate === this._vueCompatCanvasElement
                || this._vueCompatSecondarySurfaces?.has?.(candidate)) {
                return candidate;
            }
        }
        if (this._vueCompatActiveEventCanvas?.isConnected === false) {
            this._vueCompatActiveEventCanvas = null;
        }
        return this._vueCompatActiveEventCanvas || null;
    },

    measureVueCompatOutputSlotCentersIfNeeded(canvasElement, force = false) {
        const layout = this._vueCompatLayout;
        if (!layout || !canvasElement) return;

        const outputCount = this.node.outputs?.length || 0;
        const needsSlotCenters = force
            || !this._vueCompatOutputSlotCenters
            || (outputCount > 0 && this._vueCompatOutputSlotCenters.length < outputCount);
        if (!needsSlotCenters) return;

        const slotDots = layout.slotDots?.length
            ? layout.slotDots
            : Array.from(layout.slotsElement?.querySelectorAll?.('[data-testid="slot-connection-dot"]') || []);
        if (slotDots.length === 0) return;

        layout.slotDots = slotDots;
        for (const slotDot of slotDots) {
            if (slotDot?.style) {
                if (!layout.slotDotPointerEvents.has(slotDot)) {
                    layout.slotDotPointerEvents.set(slotDot, slotDot.style.pointerEvents);
                }
                slotDot.style.pointerEvents = "auto";
            }
        }
        if (force) {
            this._vueCompatOutputSlotCenters = null;
            this._vueCompatOutputSlotLayoutSignature = null;
        }
        this.updateVueCompatOutputSlotCenters(canvasElement, slotDots);
    },

    prepareVueCompatCanvasDraw(ctx, width, height, widget) {
        const minWidth = this.getVueCompatMinimumWidth();
        const fallbackWidth = Math.max(minWidth, Number(this.node.size?.[0]) || minWidth);
        const fallbackHeight = this.getVueCompatWidgetHeight();

        if (!this.isVueNodesMode()) {
            return { ctx, width: fallbackWidth, height, layoutChanged: false };
        }

        const canvasElement = ctx?.canvas;
        const canvasHost = canvasElement?.parentElement;
        if (!canvasElement || !canvasHost) {
            return { ctx, width: fallbackWidth, height: height || fallbackHeight, layoutChanged: false };
        }

        const isCompact = Boolean(this.collapsedSections?.extraControls);
        const minimumHeight = this.getVueCompatWidgetHeight();
        const currentHeight = Number(height) || minimumHeight;
        const nodeHeight = Number(this.node.size?.[1]) || minimumHeight;
        const drawingHeight = Math.max(
            minimumHeight,
            isCompact ? nodeHeight : minimumHeight
        );
        if (!Number.isFinite(drawingHeight)) {
            return { ctx, width: fallbackWidth, height: currentHeight, layoutChanged: false };
        }

        let layoutChanged = false;
        const layoutHeightChanged = Math.abs((Number(widget.computedHeight) || 0) - minimumHeight) > 1;
        if (layoutHeightChanged) {
            widget.computedHeight = minimumHeight;
            layoutChanged = true;
        }

        const graphWidth = Math.max(
            minWidth,
            Number(this.node.size?.[0]) || minWidth
        );

        if (canvasHost.style) {
            if (canvasHost.style.width !== "calc(100% + 24px)") {
                canvasHost.style.width = "calc(100% + 24px)";
                layoutChanged = true;
            }
            if (isCompact) {
                const targetMinHeight = `${minimumHeight}px`;
                if (canvasHost.style.minHeight !== targetMinHeight) {
                    canvasHost.style.minHeight = targetMinHeight;
                    layoutChanged = true;
                }
                if (canvasHost.style.height !== "") {
                    canvasHost.style.height = "";
                    layoutChanged = true;
                }
            } else {
                const targetDrawingHeight = `${drawingHeight}px`;
                if (canvasHost.style.minHeight !== targetDrawingHeight) {
                    canvasHost.style.minHeight = targetDrawingHeight;
                    layoutChanged = true;
                }
                if (canvasHost.style.height !== targetDrawingHeight) {
                    canvasHost.style.height = targetDrawingHeight;
                    layoutChanged = true;
                }
            }
        }
        if (canvasElement.style) {
            if (canvasElement.style.width !== "100%") {
                canvasElement.style.width = "100%";
                layoutChanged = true;
            }
            const targetCanvasHeight = `${drawingHeight}px`;
            if (canvasElement.style.height !== targetCanvasHeight) {
                canvasElement.style.height = targetCanvasHeight;
                layoutChanged = true;
            }
        }

        let zoom = Number(globalThis.app?.canvas?.ds?.scale);
        if (!Number.isFinite(zoom) || zoom <= 0) {
            const screenWidth = Number(canvasElement?.getBoundingClientRect?.().width) || Number(width) || graphWidth;
            const layoutWidth = Math.max(1, Number(canvasHost.clientWidth) || graphWidth);
            zoom = (screenWidth > 0 && layoutWidth > 0) ? (screenWidth / layoutWidth) : 1;
        }

        const dpr = Math.max(1, Number(globalThis.devicePixelRatio) || 1);
        const effectiveZoom = Math.max(1, Number.isFinite(zoom) && zoom > 0 ? zoom : 1);
        const backingScale = Math.max(2, Math.min(3, Math.round(effectiveZoom * dpr * 100) / 100));
        const backingWidth = Math.max(1, Math.ceil(graphWidth * backingScale));
        const backingHeight = Math.max(1, Math.ceil((drawingHeight + 2) * backingScale));

        const widthMatches = Math.abs((Number(canvasElement.width) || 0) - backingWidth) <= 1;
        const heightMatches = Math.abs((Number(canvasElement.height) || 0) - backingHeight) <= 1;

        const applyContextHints = (c) => {
            if (!c) return;
            try {
                c.imageSmoothingQuality = 'high';
                c.imageSmoothingEnabled = true;
            } catch {}
            try {
                c.textRendering = 'optimizeLegibility';
            } catch {}
        };

        if (widthMatches && heightMatches) {
            if (typeof ctx?.setTransform === "function") {
                ctx.setTransform(backingScale, 0, 0, backingScale, 0, 0);
            }
            applyContextHints(ctx);
            if (layoutHeightChanged && !this._isUserResizing) this.scheduleVueCompatHeightRedraw();
            return { ctx, width: graphWidth, height: drawingHeight, layoutChanged };
        }

        canvasElement.width = backingWidth;
        canvasElement.height = backingHeight;
        const resizedContext = canvasElement.getContext?.("2d") || ctx;
        if (typeof resizedContext?.setTransform === "function") {
            resizedContext.setTransform(backingScale, 0, 0, backingScale, 0, 0);
        } else if (typeof resizedContext?.scale === "function") {
            resizedContext.scale(backingScale, backingScale);
        }
        applyContextHints(resizedContext);
        if (layoutHeightChanged && !this._isUserResizing) this.scheduleVueCompatHeightRedraw();
        return { ctx: resizedContext, width: graphWidth, height: drawingHeight, layoutChanged: true };
    },

    normalizeVueCompatPointerEvent(e, pos = null) {
        if (!e || !this.isVueNodesMode()) return e;

        let localX = Number.isFinite(e.offsetX) ? e.offsetX : pos?.[0];
        let localY = Number.isFinite(e.offsetY) ? e.offsetY : pos?.[1];

        const canvasElement = this.resolveVueCompatEventCanvas(e) || this._vueCompatCanvasElement;
        const secondarySurface = canvasElement
            ? this._vueCompatSecondarySurfaces?.get?.(canvasElement)
            : null;
        const targetWidth = secondarySurface?.width
            || Math.max(this.getVueCompatMinimumWidth(), Number(this.node.size?.[0]) || 330);
        const targetHeight = secondarySurface?.height
            || this._vueCompatWidgetHeight
            || this.getVueCompatWidgetHeight();
        const rect = canvasElement?.getBoundingClientRect?.();
        if (rect && rect.width > 0 && rect.height > 0 && Number.isFinite(e.clientX) && Number.isFinite(e.clientY)) {
            const computedX = (e.clientX - rect.left) * (targetWidth / rect.width);
            const computedY = (e.clientY - rect.top) * (targetHeight / rect.height);
            if (Number.isFinite(computedX) && Number.isFinite(computedY)) {
                localX = computedX;
                localY = computedY;
            }
        }

        if (!Number.isFinite(localX) || !Number.isFinite(localY)) return e;

        const values = {
            canvasX: this.node.pos[0] + localX,
            canvasY: this.node.pos[1] + localY
        };
        for (const [key, value] of Object.entries(values)) {
            try {
                Object.defineProperty(e, key, { value, configurable: true });
            } catch {
                try {
                    e[key] = value;
                } catch {
                    // Ignore read-only event implementations.
                }
            }
        }
        return e;
    },

    forwardVueCompatNodePointerEvent(e) {
        if (!this.isVueNodesMode() || !e?.type) return false;

        const nodeElement = this._vueCompatCanvasElement?.closest?.('[data-node-id]');
        const EventConstructor = e.type.startsWith('pointer')
            ? globalThis.PointerEvent
            : globalThis.MouseEvent;
        if (!nodeElement?.dispatchEvent || typeof EventConstructor !== 'function') return false;

        const forwardedEvent = new EventConstructor(e.type, {
            bubbles: true,
            cancelable: true,
            composed: true,
            view: globalThis.window,
            detail: e.detail ?? 0,
            screenX: e.screenX ?? 0,
            screenY: e.screenY ?? 0,
            clientX: e.clientX ?? 0,
            clientY: e.clientY ?? 0,
            ctrlKey: Boolean(e.ctrlKey),
            shiftKey: Boolean(e.shiftKey),
            altKey: Boolean(e.altKey),
            metaKey: Boolean(e.metaKey),
            button: e.button ?? 0,
            buttons: e.buttons ?? 0,
            relatedTarget: e.relatedTarget ?? null,
            pointerId: e.pointerId ?? 1,
            width: e.width ?? 1,
            height: e.height ?? 1,
            pressure: e.pressure ?? 0,
            tangentialPressure: e.tangentialPressure ?? 0,
            tiltX: e.tiltX ?? 0,
            tiltY: e.tiltY ?? 0,
            twist: e.twist ?? 0,
            pointerType: e.pointerType || 'mouse',
            isPrimary: e.isPrimary ?? true
        });
        nodeElement.dispatchEvent(forwardedEvent);
        return true;
    },

    updateVueCompatCanvasLayout(canvasElement, { deferSlotMeasurement = false } = {}) {
        if (!this.isVueCompatPrimaryCanvas(canvasElement)) return;

        const widgetsGrid = canvasElement?.closest?.('[data-testid="node-widgets"]');
        const slotsElement = widgetsGrid?.previousElementSibling;
        const bodyElement = widgetsGrid?.parentElement;
        if (!widgetsGrid || !slotsElement || !bodyElement) return;

        const isNewLayout = this._vueCompatLayout?.widgetsGrid !== widgetsGrid;
        if (isNewLayout) {
            this.teardownVueCompatCanvasLayout();
            const canvasHost = canvasElement.parentElement;
            const nodeElement = widgetsGrid.closest?.(".lg-node") || null;
            this._vueCompatLayout = {
                bodyElement,
                widgetsGrid,
                slotsElement,
                canvasHost,
                canvasElement,
                nodeElement,
                slotDots: null,
                bodyPosition: bodyElement.style.position,
                canvasHostMinHeight: canvasHost?.style?.minHeight ?? '',
                canvasHostHeight: canvasHost?.style?.height ?? '',
                canvasHostWidth: canvasHost?.style?.width ?? '',
                canvasElementWidth: canvasElement?.style?.width ?? '',
                canvasElementHeight: canvasElement?.style?.height ?? '',
                nodeMinWidth: nodeElement?.style?.minWidth ?? '',
                gridMarginTop: widgetsGrid.style.marginTop,
                gridPosition: widgetsGrid.style.position,
                gridZIndex: widgetsGrid.style.zIndex,
                slotsPosition: slotsElement.style.position,
                slotsTop: slotsElement.style.top,
                slotsLeft: slotsElement.style.left,
                slotsRight: slotsElement.style.right,
                slotsWidth: slotsElement.style.width,
                slotsZIndex: slotsElement.style.zIndex,
                slotsPointerEvents: slotsElement.style.pointerEvents,
                slotDotPointerEvents: new Map(),
                appliedMinWidth: null
            };

            if (this._vueCompatLayout.canvasHost?.style) {
                this._vueCompatLayout.canvasHost.style.width = "calc(100% + 24px)";
            }

            bodyElement.style.position = "relative";
            widgetsGrid.style.marginTop = "";
            widgetsGrid.style.position = "relative";
            widgetsGrid.style.zIndex = "1";
            slotsElement.style.position = "absolute";
            slotsElement.style.top = "0";
            slotsElement.style.left = "0";
            slotsElement.style.right = "0";
            slotsElement.style.width = "100%";
            slotsElement.style.zIndex = "2";
            slotsElement.style.pointerEvents = "none";
        }

        const minWidthStr = `${this.getVueCompatMinimumWidth()}px`;
        if (this._vueCompatLayout.nodeElement && this._vueCompatLayout.appliedMinWidth !== minWidthStr) {
            this._vueCompatLayout.nodeElement.style.minWidth = minWidthStr;
            this._vueCompatLayout.appliedMinWidth = minWidthStr;
        }

        if (!deferSlotMeasurement) {
            this.measureVueCompatOutputSlotCentersIfNeeded(canvasElement, false);
        }

        this.ensureVueCompatHeaderControls(widgetsGrid);
    },

    updateVueCompatOutputSlotCenters(canvasElement, slotDots, slotHeight = 0) {
        const outputCount = this.node.outputs?.length || 0;
        if (this._vueCompatOutputSlotCenters?.length && (outputCount === 0 || this._vueCompatOutputSlotCenters.length >= outputCount)) {
            return;
        }

        const canvasRect = canvasElement?.getBoundingClientRect?.();
        if (!canvasRect || canvasRect.width <= 0 || canvasRect.height <= 0) {
            this._vueCompatOutputSlotCenters = null;
            this._vueCompatOutputSlotLayoutSignature = null;
            return;
        }

        const canvasHeight = Math.max(0, Number(canvasElement?.clientHeight) || 0);
        // Use the canvas element's actual rendered scale so measurements stay accurate
        // even before TransformPane applies app.canvas.ds.scale on initial mode switch.
        let zoom = canvasHeight > 0 ? canvasRect.height / canvasHeight : 0;
        if (!Number.isFinite(zoom) || zoom <= 0) {
            const dsScale = Number(globalThis.app?.canvas?.ds?.scale);
            zoom = Number.isFinite(dsScale) && dsScale > 0 ? dsScale : 1;
        }
        const canvasCenterX = canvasRect.left + canvasRect.width / 2;
        const centers = slotDots
            .map(slotDot => slotDot.getBoundingClientRect?.())
            .filter(rect => rect && rect.width >= 0 && rect.height >= 0)
            .filter(rect => rect.left + rect.width / 2 >= canvasCenterX)
            .map(rect => ((rect.top + rect.height / 2) - canvasRect.top) / zoom)
            .filter(Number.isFinite)
            .sort((first, second) => first - second);

        if (centers.length > 0) {
            this._vueCompatOutputSlotCenters = outputCount > 0
                ? centers.slice(0, outputCount)
                : centers;
            this._vueCompatOutputSlotLayoutSignature = "valid";
        }
    },

    ensureVueCompatHeaderControls(widgetsGrid) {
        if (typeof document === "undefined") return;

        if (this._vueCompatHeaderControls?.headerElement?.isConnected) {
            this.syncVueCompatHeaderControls();
            return;
        }

        const nodeElement = widgetsGrid?.closest?.('.lg-node');
        const headerElement = nodeElement?.querySelector?.('.lg-node-header');
        if (!headerElement) return;

        if (this._vueCompatHeaderControls?.headerElement === headerElement) {
            this.syncVueCompatHeaderControls();
            return;
        }

        this.teardownVueCompatHeaderControls();

        const container = document.createElement('div');
        container.dataset.resolutionMasterHeaderControls = 'true';
        container.style.cssText = [
            'position:absolute',
            'top:50%',
            'right:9px',
            'transform:translateY(-50%)',
            'display:flex',
            'align-items:center',
            'gap:6px',
            'z-index:20',
            'pointer-events:auto'
        ].join(';');

        const createButton = (name, label, title) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.dataset.resolutionMasterControl = name;
            button.textContent = label;
            button.title = title;
            button.setAttribute('aria-label', title);
            button.style.cssText = [
                'width:18px',
                'height:18px',
                'min-width:18px',
                'padding:0',
                'border-radius:5px',
                'border:1px solid rgba(255,255,255,0.25)',
                'background:rgba(255,255,255,0.08)',
                'color:#cfcfcf',
                'display:flex',
                'align-items:center',
                'justify-content:center',
                'box-sizing:border-box',
                'font-family:Arial,sans-serif',
                'font-size:13px',
                'font-weight:700',
                'line-height:1',
                'cursor:pointer',
                'pointer-events:auto'
            ].join(';');
            button.addEventListener('pointerdown', event => event.stopPropagation());
            button.addEventListener('dblclick', event => event.stopPropagation());
            button.addEventListener('pointerenter', () => {
                button.style.borderColor = 'rgba(255,255,255,0.65)';
                button.style.color = '#fff';
            });
            button.addEventListener('pointerleave', () => {
                if (this._vueCompatHeaderControls) {
                    delete this._vueCompatHeaderControls._lastIsCompact;
                }
                this.syncVueCompatHeaderControls();
            });
            return button;
        };

        const helpButton = createButton('help', '?', 'Resolution Master help');
        const toggleButton = createButton('toggle', '−', 'Minimize Resolution Master controls');
        helpButton.addEventListener('click', event => {
            event.stopPropagation();
            this.showHelpDialog();
        });
        toggleButton.addEventListener('click', event => {
            event.stopPropagation();
            this.handleSectionHeaderClick('extraControlsHeader');
            if (this._vueCompatHeaderControls) {
                delete this._vueCompatHeaderControls._lastIsCompact;
            }
            this.syncVueCompatHeaderControls();
        });

        container.append(helpButton, toggleButton);
        this._vueCompatHeaderControls = {
            container,
            headerElement,
            headerPosition: headerElement.style.position,
            headerPaddingRight: headerElement.style.paddingRight,
            helpButton,
            toggleButton
        };
        headerElement.style.position = 'relative';
        headerElement.style.paddingRight = '62px';
        headerElement.append(container);
        this.syncVueCompatHeaderControls();
    },

    syncVueCompatHeaderControls() {
        const controls = this._vueCompatHeaderControls;
        if (!controls) return;

        const isCompact = Boolean(this.collapsedSections?.extraControls);
        if (controls._lastIsCompact === isCompact) return;
        controls._lastIsCompact = isCompact;

        controls.helpButton.style.background = 'rgba(255,255,255,0.08)';
        controls.helpButton.style.borderColor = 'rgba(255,255,255,0.25)';
        controls.helpButton.style.color = '#cfcfcf';
        controls.toggleButton.textContent = isCompact ? '+' : '−';
        controls.toggleButton.title = isCompact
            ? 'Expand Resolution Master controls'
            : 'Minimize Resolution Master controls';
        controls.toggleButton.setAttribute('aria-label', controls.toggleButton.title);
        controls.toggleButton.style.background = isCompact
            ? 'rgba(90,170,255,0.45)'
            : 'rgba(255,255,255,0.08)';
        controls.toggleButton.style.borderColor = isCompact
            ? 'rgba(120,190,255,0.85)'
            : 'rgba(255,255,255,0.25)';
        controls.toggleButton.style.color = isCompact ? '#fff' : '#cfcfcf';
    },

    teardownVueCompatHeaderControls() {
        const controls = this._vueCompatHeaderControls;
        if (!controls) return;

        controls.container.remove();
        controls.headerElement.style.position = controls.headerPosition;
        controls.headerElement.style.paddingRight = controls.headerPaddingRight;
        this._vueCompatHeaderControls = null;
    },

    teardownVueCompatCanvasLayout() {
        const layout = this._vueCompatLayout;
        if (layout) {
            if (layout.bodyElement) {
                layout.bodyElement.style.position = layout.bodyPosition ?? "";
            }
            if (layout.canvasHost?.style) {
                layout.canvasHost.style.minHeight = layout.canvasHostMinHeight ?? "";
                layout.canvasHost.style.height = layout.canvasHostHeight ?? "";
                layout.canvasHost.style.width = layout.canvasHostWidth ?? "";
            }
            if (layout.canvasElement?.style) {
                layout.canvasElement.style.width = layout.canvasElementWidth ?? "";
                layout.canvasElement.style.height = layout.canvasElementHeight ?? "";
            }
            if (layout.nodeElement) {
                layout.nodeElement.style.minWidth = layout.nodeMinWidth ?? "";
            }
            layout.widgetsGrid.style.marginTop = layout.gridMarginTop;
            layout.widgetsGrid.style.position = layout.gridPosition;
            layout.widgetsGrid.style.zIndex = layout.gridZIndex;
            layout.slotsElement.style.position = layout.slotsPosition;
            layout.slotsElement.style.top = layout.slotsTop ?? "";
            layout.slotsElement.style.left = layout.slotsLeft ?? "";
            layout.slotsElement.style.right = layout.slotsRight ?? "";
            layout.slotsElement.style.width = layout.slotsWidth ?? "";
            layout.slotsElement.style.zIndex = layout.slotsZIndex;
            layout.slotsElement.style.pointerEvents = layout.slotsPointerEvents;
            for (const [slotDot, pointerEvents] of layout.slotDotPointerEvents) {
                slotDot.style.pointerEvents = pointerEvents;
            }
        }
        this.teardownVueCompatHeaderControls();
        this._vueCompatLayout = null;
        this._vueCompatSlotOffset = 0;
        this._vueCompatOutputSlotCenters = null;
        this._vueCompatOutputSlotLayoutSignature = null;
        this._vueCompatAutoSizedContentHeight = null;
        if (this._endResizeHandler && typeof window !== "undefined") {
            window.removeEventListener("pointerup", this._endResizeHandler, true);
            window.removeEventListener("pointercancel", this._endResizeHandler, true);
            window.removeEventListener("mouseup", this._endResizeHandler, true);
            window.removeEventListener("blur", this._endResizeHandler, true);
            this._endResizeHandler = null;
        }
        if (this._resizeDebounceTimer != null) {
            clearTimeout(this._resizeDebounceTimer);
            this._resizeDebounceTimer = null;
        }
        this._isUserResizing = false;
        this.flushPendingPreferredHeight();
        if (this._vueCompatResizeRaf != null) {
            if (typeof cancelAnimationFrame === "function") {
                cancelAnimationFrame(this._vueCompatResizeRaf);
            } else {
                clearTimeout(this._vueCompatResizeRaf);
            }
            this._vueCompatResizeRaf = null;
        }
    },

    bindVueCompatCanvasEvents(canvasElement) {
        if (!this.isVueCompatPrimaryCanvas(canvasElement)) return;
        if (!canvasElement?.addEventListener || this._vueCompatCanvasElement === canvasElement) return;
        this.teardownVueCompatCanvasEvents();

        const handlePointerMove = (e) => {
            if (this.node.capture) return;
            this._vueCompatActiveEventCanvas = canvasElement;
            this.normalizeVueCompatPointerEvent(e);
            this.withVueCompatWidgetSize(() => this.handleMouseHover(e, null, this.app?.canvas));
        };
        const handlePointerDown = () => {
            this._vueCompatActiveEventCanvas = canvasElement;
            this._vueCompatForwardingNodePointer = false;
        };
        const handlePointerLeave = () => {
            if (this.node.capture) return;
            if (this.tooltipTimer) {
                clearTimeout(this.tooltipTimer);
                this.tooltipTimer = null;
            }
            this.hideVueCompatTooltip();
            if (this._vueCompatActiveEventCanvas === canvasElement) {
                this._vueCompatActiveEventCanvas = null;
            }
            this._vueCompatTooltipPointerPosition = null;
            this.hoverElement = null;
            this.tooltipElement = null;
            this.showTooltip = false;
            this.requestCanvasUpdate(true);
        };

        canvasElement.addEventListener("pointerdown", handlePointerDown, true);
        canvasElement.addEventListener("pointermove", handlePointerMove);
        canvasElement.addEventListener("pointerleave", handlePointerLeave);
        this._vueCompatCanvasElement = canvasElement;
        this._vueCompatCanvasHandlers = { handlePointerDown, handlePointerMove, handlePointerLeave };
    },

    showVueCompatTooltip(element, pointerPosition) {
        const text = this.tooltips?.[element];
        const clientX = Number(pointerPosition?.clientX);
        const clientY = Number(pointerPosition?.clientY);
        if (!text || !Number.isFinite(clientX) || !Number.isFinite(clientY) || typeof document === "undefined") {
            return;
        }

        if (!this._vueCompatTooltip) {
            const tooltip = document.createElement("div");
            tooltip.dataset.resolutionMasterTooltip = "true";
            tooltip.style.cssText = [
                "position:fixed",
                "z-index:100000",
                "pointer-events:none",
                "box-sizing:border-box",
                "max-width:266px",
                "padding:8px 8px 4px",
                "border:1px solid rgba(200,200,200,0.3)",
                "border-radius:6px",
                "background:linear-gradient(180deg, rgba(45,45,45,0.95), rgba(35,35,35,0.95))",
                "box-shadow:2px 2px 0 rgba(0,0,0,0.3)",
                "color:#fff",
                "font:12px Arial, sans-serif",
                "line-height:16px",
                "white-space:normal"
            ].join(";");
            document.body.appendChild(tooltip);
            this._vueCompatTooltip = tooltip;
        }

        const tooltip = this._vueCompatTooltip;
        tooltip.textContent = text;
        tooltip.style.display = "block";
        tooltip.style.visibility = "hidden";
        tooltip.style.left = "0px";
        tooltip.style.top = "0px";

        this.positionVueCompatTooltip(pointerPosition);
        tooltip.style.visibility = "visible";
    },

    positionVueCompatTooltip(pointerPosition) {
        const tooltip = this._vueCompatTooltip;
        const clientX = Number(pointerPosition?.clientX);
        const clientY = Number(pointerPosition?.clientY);
        if (!tooltip || !Number.isFinite(clientX) || !Number.isFinite(clientY) || typeof document === "undefined") {
            return;
        }

        const tooltipRect = tooltip.getBoundingClientRect();
        const viewportWidth = document.documentElement?.clientWidth || globalThis.innerWidth || 0;
        const viewportHeight = document.documentElement?.clientHeight || globalThis.innerHeight || 0;
        const viewportMargin = 8;
        let left = clientX + 15;
        let top = clientY - tooltipRect.height - 10;

        if (viewportWidth > 0 && left + tooltipRect.width > viewportWidth - viewportMargin) {
            left = clientX - tooltipRect.width - 15;
        }
        if (top < viewportMargin) {
            top = clientY + 20;
        }
        if (viewportWidth > 0) {
            left = Math.max(viewportMargin, Math.min(left, viewportWidth - tooltipRect.width - viewportMargin));
        }
        if (viewportHeight > 0) {
            top = Math.max(viewportMargin, Math.min(top, viewportHeight - tooltipRect.height - viewportMargin));
        }

        tooltip.style.left = `${Math.round(left)}px`;
        tooltip.style.top = `${Math.round(top)}px`;
    },

    hideVueCompatTooltip() {
        if (this._vueCompatTooltip) {
            this._vueCompatTooltip.style.display = "none";
        }
    },

    teardownVueCompatTooltip() {
        this._vueCompatTooltip?.remove?.();
        this._vueCompatTooltip = null;
        this._vueCompatTooltipPointerPosition = null;
    },

    teardownVueCompatCanvasEvents() {
        if (this._vueCompatHeightRedrawFrame != null) {
            if (typeof cancelAnimationFrame === 'function') {
                cancelAnimationFrame(this._vueCompatHeightRedrawFrame);
            } else {
                clearTimeout(this._vueCompatHeightRedrawFrame);
            }
            this._vueCompatHeightRedrawFrame = null;
        }
        const element = this._vueCompatCanvasElement;
        const handlers = this._vueCompatCanvasHandlers;
        if (element && handlers) {
            element.removeEventListener("pointerdown", handlers.handlePointerDown, true);
            element.removeEventListener("pointermove", handlers.handlePointerMove);
            element.removeEventListener("pointerleave", handlers.handlePointerLeave);
        }
        this._vueCompatCanvasElement = null;
        this._vueCompatCanvasHandlers = null;
        this._vueCompatForwardingNodePointer = false;
        this._vueCompatActiveEventCanvas = null;
        this.teardownVueCompatTooltip();
        this.teardownVueCompatCanvasLayout();
    },

    bindVueCompatSecondarySurfaceEvents(surface) {
        const canvasElement = surface?.canvasElement;
        if (!canvasElement?.addEventListener || surface.pointerHandlers) return;

        const markActive = () => {
            this._vueCompatActiveEventCanvas = canvasElement;
            this._vueCompatForwardingNodePointer = false;
        };
        const handleHover = (e) => {
            markActive();
            if (this.node.capture) return;

            this.normalizeVueCompatPointerEvent(e);
            const previousControls = this.controls;
            const previousSliderKnobAreas = this.sliderKnobAreas;
            this.controls = surface.controls;
            this.sliderKnobAreas = surface.sliderKnobAreas;
            try {
                this.withVueCompatWidgetSize(
                    () => this.handleMouseHover(e, null, this.app?.canvas),
                    surface.width,
                    surface.height
                );
            } finally {
                this.controls = previousControls;
                this.sliderKnobAreas = previousSliderKnobAreas;
            }
        };
        const clearActive = () => {
            if (this.node.capture) return;
            if (this._vueCompatActiveEventCanvas !== canvasElement) return;
            this._vueCompatActiveEventCanvas = null;
            this._vueCompatForwardingNodePointer = false;
            if (this.tooltipTimer) {
                clearTimeout(this.tooltipTimer);
                this.tooltipTimer = null;
            }
            this.hideVueCompatTooltip();
            this._vueCompatTooltipPointerPosition = null;
            this.hoverElement = null;
            this.tooltipElement = null;
            this.showTooltip = false;
            this.requestCanvasUpdate(true);
        };
        const activeEventTypes = ["pointerdown", "pointerup", "pointercancel", "mousedown", "mouseup"];
        const hoverEventTypes = ["pointermove", "mousemove"];
        activeEventTypes.forEach(type => canvasElement.addEventListener(type, markActive, true));
        hoverEventTypes.forEach(type => canvasElement.addEventListener(type, handleHover, true));
        canvasElement.addEventListener("pointerleave", clearActive, true);
        canvasElement.addEventListener("mouseleave", clearActive, true);
        surface.pointerHandlers = {
            activeEventTypes,
            hoverEventTypes,
            markActive,
            handleHover,
            clearActive
        };
    },

    teardownVueCompatSecondarySurfaces() {
        if (this._vueCompatSurfaceDrawFrame != null) {
            if (typeof cancelAnimationFrame === "function") {
                cancelAnimationFrame(this._vueCompatSurfaceDrawFrame);
            } else {
                clearTimeout(this._vueCompatSurfaceDrawFrame);
            }
            this._vueCompatSurfaceDrawFrame = null;
        }
        for (const surface of this._vueCompatSecondarySurfaceStates || []) {
            const handlers = surface.pointerHandlers;
            if (handlers && surface.canvasElement?.removeEventListener) {
                handlers.activeEventTypes.forEach(type => {
                    surface.canvasElement.removeEventListener(type, handlers.markActive, true);
                });
                handlers.hoverEventTypes.forEach(type => {
                    surface.canvasElement.removeEventListener(type, handlers.handleHover, true);
                });
                surface.canvasElement.removeEventListener("pointerleave", handlers.clearActive, true);
                surface.canvasElement.removeEventListener("mouseleave", handlers.clearActive, true);
            }
        }
        this._vueCompatSecondarySurfaceStates?.clear?.();
        this._vueCompatSecondarySurfaces = new WeakMap();
        this._vueCompatPrimarySurface = null;
        this._vueCompatActiveEventCanvas = null;
        this._vueCompatForwardingNodePointer = false;
    },

    installVueNodesCompatibilityWidget() {
        if (this.vueCompatWidget || !this.node.addCustomWidget) return;

        const self = this;
        const widget = {
            name: VUE_COMPAT_WIDGET_NAME,
            type: VUE_COMPAT_WIDGET_NAME,
            value: null,
            serialize: false,
            options: {},
            computeLayoutSize() {
                if (!self.isVueNodesMode()) {
                    return { minWidth: 0, minHeight: 0, maxHeight: 0 };
                }
                const height = self.getVueCompatWidgetHeight();
                return {
                    minWidth: self.getVueCompatMinimumWidth(),
                    minHeight: height,
                    maxHeight: self.collapsedSections?.extraControls ? 100000 : height
                };
            },
            draw(ctx, _node, width, y, height) {
                if (!self.isVueNodesMode()) return;

                const canvasElement = ctx.canvas;
                const isPrimaryCanvas = self.isVueCompatPrimaryCanvas(canvasElement);
                let drawingWidth = width;
                let drawingHeight = height;
                if (isPrimaryCanvas) {
                    self.bindVueCompatCanvasEvents(canvasElement);
                    self.updateVueCompatCanvasLayout(canvasElement, { deferSlotMeasurement: true });
                    const preparedDraw = self.prepareVueCompatCanvasDraw(ctx, width, height, widget);
                    ctx = preparedDraw.ctx;
                    drawingWidth = preparedDraw.width ?? width;
                    drawingHeight = preparedDraw.height ?? height;
                    self._vueCompatWidgetWidth = drawingWidth;
                    widget.width = drawingWidth;
                    self.measureVueCompatOutputSlotCentersIfNeeded(
                        canvasElement,
                        Boolean(preparedDraw.layoutChanged) && !self._isUserResizing
                    );
                }
                const minimumHeight = self.getVueCompatWidgetHeight();
                const renderedCanvasHeight = Number(drawingHeight)
                    || Number(widget.computedHeight)
                    || minimumHeight;
                const contentHeight = self.collapsedSections?.extraControls
                    ? Math.max(minimumHeight, renderedCanvasHeight)
                    : minimumHeight;
                if (isPrimaryCanvas) {
                    self._vueCompatWidgetHeight = contentHeight;
                    if (!self._isUserResizing) {
                        if (self.collapsedSections?.extraControls) {
                            self._vueCompatAutoSizedContentHeight = null;
                            self.applyVueCompatMinimumWidth();
                        } else {
                            self.applyVueCompatAutoSize(minimumHeight);
                        }
                    }
                }

                const previousControls = self.controls;
                const previousSliderKnobAreas = self.sliderKnobAreas;
                const previousSecondaryDrawState = self._drawingVueCompatSecondarySurface;
                if (!isPrimaryCanvas) {
                    self.controls = {};
                    self.sliderKnobAreas = {};
                    self._drawingVueCompatSecondarySurface = true;
                }
                try {
                    self.withVueCompatWidgetSize(() => {
                        ctx.save();
                        try {
                            ctx.translate(0, 1 - y);
                            self.drawInterface(ctx);
                        } finally {
                            ctx.restore();
                        }
                    }, isPrimaryCanvas ? drawingWidth : width, contentHeight);

                    self._vueCompatSecondarySurfaces = self._vueCompatSecondarySurfaces || new WeakMap();
                    self._vueCompatSecondarySurfaceStates = self._vueCompatSecondarySurfaceStates || new Set();
                    const surface = isPrimaryCanvas
                        ? (self._vueCompatPrimarySurface || { canvasElement })
                        : (self._vueCompatSecondarySurfaces.get(canvasElement) || { canvasElement });
                    Object.assign(surface, {
                        canvasElement,
                        controls: self.controls,
                        sliderKnobAreas: self.sliderKnobAreas,
                        width: isPrimaryCanvas ? drawingWidth : width,
                        height: contentHeight,
                        redraw() {
                            if (canvasElement.isConnected === false) return false;
                            const redrawContext = canvasElement.getContext?.("2d") || ctx;
                            if (!redrawContext) return false;
                            redrawContext.save?.();
                            try {
                                if (typeof redrawContext.setTransform === "function") {
                                    redrawContext.setTransform(1, 0, 0, 1, 0, 0);
                                }
                                redrawContext.clearRect?.(0, 0, canvasElement.width || (isPrimaryCanvas ? drawingWidth : width), canvasElement.height || contentHeight);
                            } finally {
                                redrawContext.restore?.();
                            }
                            widget.draw(redrawContext, _node, isPrimaryCanvas ? drawingWidth : width, y, contentHeight);
                            return true;
                        }
                    });
                    if (isPrimaryCanvas) {
                        self._vueCompatPrimarySurface = surface;
                    } else {
                        self._vueCompatSecondarySurfaces.set(canvasElement, surface);
                        self._vueCompatSecondarySurfaceStates.add(surface);
                        self.bindVueCompatSecondarySurfaceEvents(surface);
                    }
                } finally {
                    if (!isPrimaryCanvas) {
                        self.controls = previousControls;
                        self.sliderKnobAreas = previousSliderKnobAreas;
                        self._drawingVueCompatSecondarySurface = previousSecondaryDrawState;
                    }
                }
            },
            mouse(e, pos, node) {
                if (!self.isVueNodesMode()) return false;

                self.normalizeVueCompatPointerEvent(e, pos);

                const eventCanvas = self.resolveVueCompatEventCanvas(e);
                const secondarySurface = eventCanvas
                    ? self._vueCompatSecondarySurfaces?.get?.(eventCanvas)
                    : null;
                const previousControls = self.controls;
                const previousSliderKnobAreas = self.sliderKnobAreas;
                if (secondarySurface) {
                    self.controls = secondarySurface.controls;
                    self.sliderKnobAreas = secondarySurface.sliderKnobAreas;
                    self._vueCompatForwardingNodePointer = false;
                }

                const isPointerDown = e.type === "pointerdown" || e.type === "mousedown";
                const isPointerEnd = e.type === "pointerup"
                    || e.type === "mouseup"
                    || e.type === "pointercancel"
                    || e.buttons === 0;
                if (isPointerDown && self._vueCompatForwardingNodePointer) {
                    self._vueCompatForwardingNodePointer = false;
                }
                if (!secondarySurface && self._vueCompatForwardingNodePointer) {
                    const forwarded = self.forwardVueCompatNodePointerEvent(e);
                    if (isPointerEnd) self._vueCompatForwardingNodePointer = false;
                    if (secondarySurface) {
                        self.controls = previousControls;
                        self.sliderKnobAreas = previousSliderKnobAreas;
                    }
                    return forwarded;
                }

                const canvas = self.app?.canvas
                    || node.graph?.list_of_graphcanvas?.[0]
                    || globalThis.LGraphCanvas?.active_canvas
                    || null;

                try {
                    return self.withVueCompatWidgetSize(() => {
                        if (node.capture && isPointerDown) {
                            self.handleMouseUp(e);
                        }
                        if (node.capture && (e.type === "pointerup" || e.type === "mouseup" || e.buttons === 0)) {
                            return self.handleMouseUp(e);
                        }
                        if (node.capture) {
                            return self.handleMouseMove(e, null, canvas);
                        }
                        if (isPointerDown) {
                            const handled = node.onMouseDown?.(e, pos, canvas) ?? false;
                            if (handled) return handled;
                            if (secondarySurface) return false;
                            self._vueCompatForwardingNodePointer = true;
                            const forwarded = self.forwardVueCompatNodePointerEvent(e);
                            if (!forwarded) self._vueCompatForwardingNodePointer = false;
                            return forwarded;
                        }
                        return false;
                    }, secondarySurface?.width, secondarySurface?.height);
                } finally {
                    if (secondarySurface) {
                        self.controls = previousControls;
                        self.sliderKnobAreas = previousSliderKnobAreas;
                    }
                    self.requestVueCompatWidgetDraw(false);
                }
            }
        };

        this.vueCompatWidget = this.node.addCustomWidget(widget) || widget;
        log.debug('Installed ResolutionMaster Nodes 2.0 compatibility widget', {
            nodeId: this.node.id ?? null
        });
    },

    ensureMinimumSize() {
        if (this.node.size[0] < 330) {
            this.node.size[0] = 330;
        }
        const neededHeight = this.calculateNeededHeight();
        const preferredHeight = this.userPreferredHeight ?? this.getStoredPreferredHeight() ?? 0;
        const targetHeight = Math.max(neededHeight, preferredHeight, this.node.min_size[1]);

        if (Math.abs(this.node.size[1] - targetHeight) > 1) {
            this._isApplyingAutoSize = true;
            this.node.size[1] = targetHeight;
            this._isApplyingAutoSize = false;
        }
    },

    calculateNeededHeight() {
        const props = this.node.properties;
        if (!props || props.mode !== "Manual") return 0;

        let currentY = this.getManualContentStartY();
        const spacing = this.getManualSpacing();
        const canvasHeight = this.getManualCanvasHeight(currentY, false);
        currentY += canvasHeight + this.getCanvasInfoGap();
        currentY += 15 + spacing;
        if (this.collapsedSections?.extraControls) {
            return currentY + 20;
        }
        const sectionHeights = {
            actions: this.collapsedSections?.actions ? 25 : 55,
            scaling: this.collapsedSections?.scaling ? 25 : 155,
            autoDetect: this.collapsedSections?.autoDetect ? 25 : 135,
            presets: this.collapsedSections?.presets ? 25 : 55
        };
        Object.values(sectionHeights).forEach(height => {
            currentY += height + spacing;
        });
        if (props.showCalcInfo && props.selectedCategory) {
            currentY += this.measureCalcInfoMessage().boxHeight + spacing;
        }

        return currentY + 20;
    },

    getManualContentStartY() {
        return this.collapsedSections?.extraControls ? 2 : LiteGraph.NODE_TITLE_HEIGHT + 2;
    },

    getManualSpacing() {
        return this.collapsedSections?.extraControls ? 4 : 8;
    },

    getCanvasInfoGap() {
        return this.collapsedSections?.extraControls ? 4 : this.getManualSpacing();
    },

    getManualBottomPadding() {
        return this.collapsedSections?.extraControls ? 8 : 20;
    },

    getVueCompatBottomOverlayClearance() {
        return this.isVueNodesMode() && this.collapsedSections?.extraControls ? 25 : 0;
    },

    getManualCanvasHeight(currentY = this.getManualContentStartY(), useAvailableHeight = true) {
        if (!this.collapsedSections?.extraControls) {
            return 200;
        }

        if (!useAvailableHeight) {
            return 200;
        }

        const spacing = this.getManualSpacing();
        const bottomContentHeight = this.collapsedSections?.extraControls
            ? 15 + this.getManualBottomPadding() + this.getVueCompatBottomOverlayClearance()
            : this.getCanvasInfoGap() + 15 + spacing + this.getManualBottomPadding();
        const availableHeight = this.node.size[1] - currentY - bottomContentHeight;
        return Math.max(200, availableHeight);
    },

    normalizeInputSlots() {
        const inputs = this.node?.inputs;
        if (!Array.isArray(inputs) || inputs.length === 0) {
            return;
        }

        const imageIndices = [];
        for (let index = 0; index < inputs.length; index++) {
            if (isImageInputSlot(inputs[index])) {
                imageIndices.push(index);
            }
        }
        if (imageIndices.length === 0) {
            return;
        }

        const linkedImageIndex = imageIndices.find(index => inputs[index]?.link != null);
        const keepImageIndex = linkedImageIndex ?? imageIndices[0];
        const canonicalInput = inputs[keepImageIndex];
        canonicalInput.name = canonicalInput.localized_name = "input_image";
        canonicalInput.type = "IMAGE";
        canonicalInput.hidden = false;

        if (imageIndices.length <= 1) {
            return;
        }

        const inputCount = inputs.length;
        const duplicateSet = new Set(imageIndices);
        duplicateSet.delete(keepImageIndex);
        this.node.inputs = inputs.filter((_, index) => !duplicateSet.has(index));

        const nodeId = this.node.id ?? null;
        if (nodeId !== -1 && !this.node._resolutionMasterLoggedInputSlotNormalization) {
            this.node._resolutionMasterLoggedInputSlotNormalization = true;
            log.debug('Normalized duplicate ResolutionMaster input slots', {
                nodeId,
                inputCount,
                duplicateImageCount: imageIndices.length,
                keptIndex: keepImageIndex
            });
        }
    },

    suppressHiddenWidgetInputSlotHitboxes() {
        if (this.isVueNodesMode()) return 0;
        return suppressHiddenWidgetInputSlots(this.node);
    },

    installHiddenWidgetSlotHitboxGuard() {
        const node = this.node;
        const self = this;
        if (!node || typeof node.arrange !== "function" || node._resolutionMasterHasArrangeWrapper) {
            return;
        }

        const originalArrange = node.arrange;
        node._resolutionMasterOriginalArrange = originalArrange;
        node._resolutionMasterHasArrangeWrapper = true;
        node.arrange = function() {
            const result = originalArrange.apply(this, arguments);
            self.suppressHiddenWidgetInputSlotHitboxes();
            return result;
        };
    },

    applyCompactSlotLabels() {
        this.normalizeInputSlots();
        const isCompact = this.collapsedSections?.extraControls || false;
        const imageInput = findImageInputSlot(this.node.inputs);

        if (imageInput) {
            imageInput.name = "input_image";
            imageInput.hidden = false;

            if (isCompact) {
                imageInput.label = " ";
                imageInput.localized_name = " ";
                imageInput.displayName = " ";
            } else {
                imageInput.label = "input_image";
                imageInput.localized_name = "input_image";
                imageInput.displayName = "input_image";
            }
        }

        if (!this.node._resolutionMasterHasStoredGetInputLabel) {
            this.node._resolutionMasterOriginalGetInputLabel = this.node.getInputLabel;
            this.node._resolutionMasterHasStoredGetInputLabel = true;
        }
        if (isCompact) {
            this.node.getInputLabel = function(slot) {
                const slotInput = this.inputs?.[slot];
                if (isImageInputSlot(slotInput)) return " ";
                return this._resolutionMasterOriginalGetInputLabel
                    ? this._resolutionMasterOriginalGetInputLabel.call(this, slot)
                    : slotInput?.localized_name || slotInput?.name || " ";
            };
        } else if (this.node._resolutionMasterHasStoredGetInputLabel) {
            this.node.getInputLabel = function(slot) {
                const slotInput = this.inputs?.[slot];
                if (isImageInputSlot(slotInput)) return "input_image";
                return this._resolutionMasterOriginalGetInputLabel
                    ? this._resolutionMasterOriginalGetInputLabel.call(this, slot)
                    : slotInput?.localized_name || slotInput?.name || "";
            };
        }

        this.node.outputs?.forEach(output => {
            output.hidden = false;
            output.name = output.localized_name = "";
        });
    },

    setupNode() {
        const node = this.node;
        const self = this;
        node.resolutionMaster = this;
        this.installCanvasDragZoomBypass();
        node.size = [330, 400];
        node.min_size = [330, 200];
        this.applyCompactSlotLabels();
        this.installVueNodesCompatibilityWidget();
        if (node.outputs) {
            node.outputs.forEach(output => {
                output.hidden = false;
                output.name = output.localized_name = "";
            });
        }
        const widthWidget = node.widgets?.find(w => w.name === 'width');
        const heightWidget = node.widgets?.find(w => w.name === 'height');
        const modeWidget = node.widgets?.find(w => w.name === 'mode');
        const latentTypeWidget = node.widgets?.find(w => w.name === 'latent_type');
        const autoDetectWidget = node.widgets?.find(w => w.name === 'auto_detect');
        const autoDetectSourceWidget = node.widgets?.find(w => w.name === 'auto_detect_source');
        const autoDetectWidthWidget = node.widgets?.find(w => w.name === 'auto_detect_width');
        const autoDetectHeightWidget = node.widgets?.find(w => w.name === 'auto_detect_height');
        const autoFitOnChangeWidget = node.widgets?.find(w => w.name === 'auto_fit_on_change');
        const autoResizeOnChangeWidget = node.widgets?.find(w => w.name === 'auto_resize_on_change');
        const autoSnapOnChangeWidget = node.widgets?.find(w => w.name === 'auto_snap_on_change');
        const smartFitWidget = node.widgets?.find(w => w.name === 'smart_fit');
        const useCustomCalcWidget = node.widgets?.find(w => w.name === 'use_custom_calc');
        const preserveScalingRatioWidget = node.widgets?.find(w => w.name === 'preserve_scaling_ratio');
        const preserveScalingSnapWidget = node.widgets?.find(w => w.name === 'preserve_scaling_snap');
        const selectedCategoryWidget = node.widgets?.find(w => w.name === 'selected_category');
        const snapValueWidget = node.widgets?.find(w => w.name === 'snap_value');
        const upscaleValueWidget = node.widgets?.find(w => w.name === 'upscale_value');
        const targetResolutionWidget = node.widgets?.find(w => w.name === 'target_resolution');
        const targetMegapixelsWidget = node.widgets?.find(w => w.name === 'target_megapixels');
        const autoDetectPresetsJSONWidget = node.widgets?.find(w => w.name === 'auto_detect_presets_json');
        const rescaleModeWidget = node.widgets?.find(w => w.name === 'rescale_mode');
        const rescaleValueWidget = node.widgets?.find(w => w.name === 'rescale_value');
        const batchSizeWidget = node.widgets?.find(w => w.name === 'batch_size');
        if (!widthWidget || !heightWidget) {
            log.error('ResolutionMaster required dimension widgets were not found', {
                nodeId: node.id ?? null,
                hasWidthWidget: !!widthWidget,
                hasHeightWidget: !!heightWidget,
                widgetNames: node.widgets?.map(widget => widget.name) || []
            });
        }
        if (rescaleModeWidget) {
            rescaleModeWidget.value = node.properties.rescaleMode;
        }
        if (rescaleValueWidget) {
            const rescaleValue = Math.max(0, Math.min(100, Number(node.properties.rescaleValue) || 1));
            node.properties.rescaleValue = rescaleValue;
            rescaleValueWidget.value = rescaleValue;
        }
        if (autoDetectSourceWidget) {
            autoDetectSourceWidget.value = node.properties.autoDetectSource || "backend";
        }
        if (autoDetectWidthWidget) {
            autoDetectWidthWidget.value = node.properties.autoDetectWidth || 0;
        }
        if (autoDetectHeightWidget) {
            autoDetectHeightWidget.value = node.properties.autoDetectHeight || 0;
        }
        if (widthWidget && heightWidget) {
            node.properties.valueX = widthWidget.value;
            node.properties.valueY = heightWidget.value;
            node.intpos.x = (widthWidget.value - node.properties.canvas_min_x) / (node.properties.canvas_max_x - node.properties.canvas_min_x);
            node.intpos.y = (heightWidget.value - node.properties.canvas_min_y) / (node.properties.canvas_max_y - node.properties.canvas_min_y);
        }
        if (batchSizeWidget) {
            node.properties.batch_size = batchSizeWidget.value;
        }
        this.widthWidget = widthWidget;
        this.heightWidget = heightWidget;
        this.latentTypeWidget = latentTypeWidget;
        this.autoDetectSourceWidget = autoDetectSourceWidget;
        this.autoDetectWidthWidget = autoDetectWidthWidget;
        this.autoDetectHeightWidget = autoDetectHeightWidget;
        this.backendFallbackWidgets = {
            autoFitOnChange: autoFitOnChangeWidget,
            autoResizeOnChange: autoResizeOnChangeWidget,
            autoSnapOnChange: autoSnapOnChangeWidget,
            smartFit: smartFitWidget,
            useCustomCalc: useCustomCalcWidget,
            preserveScalingRatio: preserveScalingRatioWidget,
            preserveScalingSnap: preserveScalingSnapWidget,
            selectedCategory: selectedCategoryWidget,
            snapValue: snapValueWidget,
            upscaleValue: upscaleValueWidget,
            targetResolution: targetResolutionWidget,
            targetMegapixels: targetMegapixelsWidget,
            autoDetectPresetsJSON: autoDetectPresetsJSONWidget
        };
        this.rescaleModeWidget = rescaleModeWidget;
        this.rescaleValueWidget = rescaleValueWidget;
        this.batchSizeWidget = batchSizeWidget;
        // Keep LGraphNode.computeSize() aligned with ResolutionMaster's actual
        // Vue layout size so newer ComfyUI_frontend versions do not add
        // LiteGraph's legacy widgetPadding (104px) to minNodeWidth (330 -> 434).
        if (!node._resolutionMasterHasComputeSizeWrapper) {
            const origComputeSize = node.computeSize;
            node._resolutionMasterOriginalComputeSize = origComputeSize;
            node._resolutionMasterHasComputeSizeWrapper = true;
            node.computeSize = function(out) {
                if (!self.isVueNodesMode() || this.flags?.collapsed) {
                    return origComputeSize?.apply(this, arguments);
                }
                const target = Array.isArray(out) || ArrayBuffer.isView(out) ? out : [0, 0];
                target[0] = self.getVueCompatMinimumWidth();
                target[1] = self.getVueCompatWidgetHeight();
                return target;
            };
        }
        // Latent type is manually controlled via LAT selector.
        node.onDrawForeground = function(ctx) {
            if (!self.isVueNodesMode() && self._vueCompatLayout) {
                self.teardownVueCompatCanvasLayout();
            }
            if (this.flags.collapsed || self.isVueNodesMode()) return;
            self.ensureMinimumSize();
            self.drawInterface(ctx);
        };
        node.onMouseDown = function(e, pos, canvas) {
            const relX = e.canvasX - this.pos[0];
            const relY = e.canvasY - this.pos[1];
            if (self.controls.compactHelpBtn && self.isPointInControl(relX, relY, self.controls.compactHelpBtn)) {
                self.showHelpDialog();
                return true;
            }
            if (self.controls.compactToggleBtn && self.isPointInControl(relX, relY, self.controls.compactToggleBtn)) {
                self.handleSectionHeaderClick('extraControlsHeader');
                return true;
            }
            if (relY < 0) return false;
            return self.handleMouseDown(e, pos, canvas);
        };

        node.onMouseMove = function(e, pos, canvas) {
            if (!this.capture) {
                self.handleMouseHover(e, pos, canvas);
                return false;
            }
            return self.handleMouseMove(e, pos, canvas);
        };

        node.onMouseUp = function(e) {
            if (!this.capture) return false;
            return self.handleMouseUp(e);
        };

        node.onPropertyChanged = function(property) {
            self.handlePropertyChange(property);
        };
        const origOnConfigure = node.onConfigure;
        node.onConfigure = function() {
            const result = origOnConfigure?.apply(this, arguments);
            self.prepareAutoDetectWorkflowRestore();
            return result;
        };
        const origOnConnectionsChange = node.onConnectionsChange;
        node.onConnectionsChange = function() {
            const result = origOnConnectionsChange?.apply(this, arguments);
            self.applyCompactSlotLabels();
            if (!self.isVueNodesMode()) {
                if (this._resolutionMasterHasArrangeWrapper && typeof this.arrange === "function") {
                    this.arrange();
                } else {
                    self.suppressHiddenWidgetInputSlotHitboxes();
                }
            }
            if (self.node.properties.autoDetect) {
                self.markLivePreviewPending('connection changed');
                self.refreshLivePreviewWatcher();
                self.scheduleAutoDetectCheck('connection changed', 0);
            } else {
                self.teardownLivePreviewWatcher();
            }
            return result;
        };
        const origOnSerialize = node.onSerialize;
        node.onSerialize = function() {
            self.flushPendingPreferredHeight();
            self.syncAutoDetectSourceState();
            self.syncBackendFallbackWidgets();
            const result = origOnSerialize?.apply(this, arguments);
            self.ensureCanonicalPackageMetadata(arguments[0]);
            return result;
        };
        node.onResize = function() {
            if (self._isApplyingAutoSize) return;

            if (typeof window !== "undefined") {
                self._isUserResizing = true;
                if (!self._endResizeHandler) {
                    self._endResizeHandler = () => {
                        self._isUserResizing = false;
                        if (typeof window !== "undefined") {
                            window.removeEventListener("pointerup", self._endResizeHandler, true);
                            window.removeEventListener("pointercancel", self._endResizeHandler, true);
                            window.removeEventListener("mouseup", self._endResizeHandler, true);
                            window.removeEventListener("blur", self._endResizeHandler, true);
                        }
                        self._endResizeHandler = null;
                        self.flushPendingPreferredHeight();
                    };
                    window.addEventListener("pointerup", self._endResizeHandler, true);
                    window.addEventListener("pointercancel", self._endResizeHandler, true);
                    window.addEventListener("mouseup", self._endResizeHandler, true);
                    window.addEventListener("blur", self._endResizeHandler, true);
                }
                if (self._resizeDebounceTimer != null) {
                    clearTimeout(self._resizeDebounceTimer);
                }
                self._resizeDebounceTimer = setTimeout(() => {
                    self._endResizeHandler?.();
                }, 300);
            }

            if (self.collapsedSections?.extraControls) {
                self.storePreferredHeight(this.size[1], true);
            } else if (!self.isVueNodesMode()) {
                self.storePreferredHeight(this.size[1], false);
            }
            if (self.isVueNodesMode()) {
                const minWidth = self.getVueCompatMinimumWidth();
                let clampedWidth = Math.max(Number(this.size?.[0]) || 0, minWidth);
                if (self.collapsedSections?.extraControls) {
                    const minHeight = self.getVueCompatWidgetHeight();
                    let clampedHeight = Math.max(Number(this.size?.[1]) || 0, minHeight);
                    if (clampedWidth !== this.size[0] || clampedHeight !== this.size[1]) {
                        self._isApplyingAutoSize = true;
                        try {
                            if (typeof this.setSize === "function") {
                                this.setSize([clampedWidth, clampedHeight]);
                            } else {
                                this.size[0] = clampedWidth;
                                this.size[1] = clampedHeight;
                            }
                        } finally {
                            self._isApplyingAutoSize = false;
                        }
                    }
                    if (self.vueCompatWidget) {
                        self.vueCompatWidget.computedHeight = minHeight;
                    }
                } else if (clampedWidth !== this.size[0]) {
                    self._isApplyingAutoSize = true;
                    try {
                        if (typeof this.setSize === "function") {
                            this.setSize([clampedWidth, this.size[1]]);
                        } else {
                            this.size[0] = clampedWidth;
                        }
                    } finally {
                        self._isApplyingAutoSize = false;
                    }
                }

                if (self._vueCompatResizeRaf == null) {
                    const scheduleRaf = typeof requestAnimationFrame === "function"
                        ? requestAnimationFrame
                        : (cb) => setTimeout(cb, 0);
                    self._vueCompatResizeRaf = scheduleRaf(() => {
                        self._vueCompatResizeRaf = null;
                        self.requestVueCompatWidgetDraw(false);
                        (self.app || globalThis.app)?.graph?.setDirtyCanvas(true);
                    });
                }
            } else {
                self.ensureMinimumSize();
                self.requestCanvasUpdate(true);
            }
        };
        const origOnRemoved = node.onRemoved;
        node.onRemoved = function() {
            if (self._endResizeHandler && typeof window !== "undefined") {
                window.removeEventListener("pointerup", self._endResizeHandler, true);
                window.removeEventListener("pointercancel", self._endResizeHandler, true);
                window.removeEventListener("mouseup", self._endResizeHandler, true);
                window.removeEventListener("blur", self._endResizeHandler, true);
                self._endResizeHandler = null;
            }
            if (self._resizeDebounceTimer != null) {
                clearTimeout(self._resizeDebounceTimer);
                self._resizeDebounceTimer = null;
            }
            self._isUserResizing = false;
            self.flushPendingPreferredHeight();
            if (self._vueCompatResizeRaf != null) {
                if (typeof cancelAnimationFrame === "function") {
                    cancelAnimationFrame(self._vueCompatResizeRaf);
                } else {
                    clearTimeout(self._vueCompatResizeRaf);
                }
                self._vueCompatResizeRaf = null;
            }
            self.stopAutoDetect();
            self.teardownVueCompatCanvasEvents();
            self.teardownVueCompatSecondarySurfaces();
            if (self.tooltipTimer) {
                clearTimeout(self.tooltipTimer);
                self.tooltipTimer = null;
            }
            if (self.customValueDialogManager.customInputDialog) {
                self.customValueDialogManager.closeCustomInputDialog();
            }
            if (origOnRemoved) origOnRemoved.apply(this, arguments);
        };
        node.onGraphConfigured = function() {
            this.configured = true;

            // Defer initialization to next frame to avoid interfering with ComfyUI's graph setup.
            requestAnimationFrame(() => {
                if (!this.graph) return;

                self.customPresetsManager.loadCustomPresets();
                log.debug('Reloaded custom presets after graph configured');

                self.collapsedSections = {
                    actions: this.properties.section_actions_collapsed,
                    scaling: this.properties.section_scaling_collapsed,
                    autoDetect: this.properties.section_autoDetect_collapsed,
                    presets: this.properties.section_presets_collapsed,
                    extraControls: this.properties.section_extraControls_collapsed
                };
                self.userPreferredHeight = self.getStoredPreferredHeight();
                self.applyCompactSlotLabels();
                self.installHiddenWidgetSlotHitboxGuard();
                self.suppressHiddenWidgetInputSlotHitboxes();

                // Update internal position from saved properties.
                self.updateCanvasFromWidgets();
                self.updateRescaleValue();

                // Start auto-detect after everything is initialized.
                if (this.properties.autoDetect) {
                    self.startAutoDetect();
                }
            });
        };
        [
            widthWidget,
            heightWidget,
            modeWidget,
            latentTypeWidget,
            autoDetectWidget,
            autoDetectSourceWidget,
            autoDetectWidthWidget,
            autoDetectHeightWidget,
            ...Object.values(this.backendFallbackWidgets),
            rescaleModeWidget,
            rescaleValueWidget,
            batchSizeWidget
        ].forEach(widget => {
            if (widget) {
                widget.hidden = true;
                widget.type = "hidden";
                widget.computeSize = () => [0, -4];
                widget.options = widget.options || {};
                widget.options.canvasOnly = true;
            }
        });
        this.syncBackendFallbackWidgets();
        this.installHiddenWidgetSlotHitboxGuard();
        this.suppressHiddenWidgetInputSlotHitboxes();
        log.debug('ResolutionMaster node lifecycle hooks installed', {
            nodeId: node.id ?? null,
            hasAutoDetectWidget: !!autoDetectWidget,
            hasLatentTypeWidget: !!latentTypeWidget,
            hiddenWidgetCount: node.widgets?.filter(widget => widget.hidden).length || 0
        });
    },

    getPreferredHeightPropertyKey(isCompact = this.collapsedSections?.extraControls) {
        return isCompact ? 'preferred_compact_height' : 'preferred_expanded_height';
    },

    getStoredPreferredHeight(isCompact = this.collapsedSections?.extraControls) {
        if (this._pendingPreferredHeight != null) {
            const currentIsCompact = Boolean(this.collapsedSections?.extraControls);
            if (Boolean(isCompact) === currentIsCompact) {
                return this._pendingPreferredHeight;
            }
        }
        const value = Number(this.node.properties?.[this.getPreferredHeightPropertyKey(isCompact)]);
        return Number.isFinite(value) && value > 0 ? value : null;
    },

    storePreferredHeight(height = this.node.size?.[1], isCompact = this.collapsedSections?.extraControls) {
        const value = Math.max(Number(height) || 0, this.node.min_size?.[1] || 0);
        this.userPreferredHeight = value || null;
        if (value > 0) {
            if (this._isUserResizing) {
                this._pendingPreferredHeight = value;
                this._pendingPreferredHeightIsCompact = Boolean(isCompact);
            } else {
                this._pendingPreferredHeight = null;
                if (this.node.properties) {
                    this.node.properties[this.getPreferredHeightPropertyKey(isCompact)] = value;
                }
            }
        }
    },

    flushPendingPreferredHeight() {
        if (this._resizeDebounceTimer != null) {
            clearTimeout(this._resizeDebounceTimer);
            this._resizeDebounceTimer = null;
        }
        if (this._pendingPreferredHeight != null && this.node.properties) {
            const key = this.getPreferredHeightPropertyKey(this._pendingPreferredHeightIsCompact);
            this.node.properties[key] = this._pendingPreferredHeight;
            this._pendingPreferredHeight = null;
        }
    }
};
