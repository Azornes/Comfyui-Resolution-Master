import { VIEW_NAV_HEIGHT, VIEW_NAV_GAP, VIEW_BODY_HEIGHT, WORKSPACE_STATUS_HEIGHT, getManualView, manualViewTabs, workspaceStatus, isManualControlDisabled } from "./section_layout.js";
import { UI } from "./canvas_theme.js";
import { aspectRatioString } from "../canvas/aspect_ratio_math.js";
import { formatClosestPResolution } from "../scaling/scaling_math.js";
import { createModuleLogger } from "../log_system/log_funcs.js";
import { performanceDiagnostics } from "../utils/performance_diagnostics.js";
import { getModelInfoMessage } from "../calculations/model_profiles.js";
import { formatMegapixels, formatScaling } from "../utils/slider_precision.js";

const log = createModuleLogger("resolution_master_draw_methods");
const OUTPUT_VALUE_VISUAL_RIGHT_INSET = 3;
const OUTPUT_VALUE_HIT_RIGHT_INSET = 12;
const OUTPUT_VALUE_VERTICAL_GAP = 4;
const OUTPUT_VALUE_CANVAS_TOP_INSET = 1;

export const drawingMethods = {
    drawInterface(ctx) {
        const diagnosticsToken = performanceDiagnostics.start("drawInterface");
        try {
            const node = this.node;
            const props = node.properties;
            const margin = 10;
            const spacing = this.getManualSpacing();
            this.sliderKnobAreas = {};
            this.controls = {};

            let currentY = this.getManualContentStartY();

            if (props.mode === "Manual") {
                const canvasHeight = this.getManualCanvasHeight(currentY);
                const canvasPadding = this.collapsedSections.extraControls ? 8 : 20;
                const focus = this.collapsedSections.extraControls;
                // Keep the output values and the draggable plot in separate columns.
                const plotWidth = node.size[0] - margin * 2 - (focus ? 0 : 112);
                this.draw2DCanvas(ctx, margin, currentY, plotWidth, canvasHeight, canvasPadding);
                currentY += canvasHeight + this.getCanvasInfoGap();

                const canvasInfoY = this.lastCanvasBounds
                    ? this.lastCanvasBounds.y + this.lastCanvasBounds.h + 18
                    : currentY;
                const maxVueInfoY = node.size[1]
                    - this.getVueCompatBottomOverlayClearance()
                    - this.getManualBottomPadding();
                const infoY = this.isVueNodesMode() && this.collapsedSections.extraControls
                    ? Math.min(canvasInfoY, maxVueInfoY)
                    : this.collapsedSections.extraControls ? canvasInfoY : currentY + 7;
                this.drawInfoText(ctx, infoY);
                currentY += 15 + spacing;

                if (!this.collapsedSections.extraControls) {
                    const view = getManualView(this.activeManualView);
                    this.drawManualNavigation(ctx, margin, currentY, node.size[0] - margin * 2, view.key);
                    currentY += VIEW_NAV_HEIGHT + VIEW_NAV_GAP;
                    this.drawWorkspaceSurface(ctx, margin, currentY, node.size[0] - margin * 2, VIEW_BODY_HEIGHT);
                    if (view.key === "size") {
                        this.drawSizeView(ctx, currentY);
                    } else if (view.key === "scale") {
                        this.drawScalingGrid(ctx, currentY);
                    } else {
                        this.drawAutoDetectSection(ctx, currentY);
                    }
                    currentY += VIEW_BODY_HEIGHT + VIEW_NAV_GAP;
                    this.drawWorkspaceStatus(ctx, margin, currentY, node.size[0] - margin * 2);
                    currentY += WORKSPACE_STATUS_HEIGHT + spacing;
                    if (props.showCalcInfo && props.selectedCategory) {
                        const messageHeight = this.drawInfoMessage(ctx, currentY);
                        if (messageHeight > 0) {
                            currentY += messageHeight + spacing;
                        }
                    }
                    this.drawOutputValues(ctx);
                }
                this.drawCompactToggleButton(ctx);

            } else if (props.mode === "Manual Sliders") {
                this.drawSliderMode(ctx, currentY);
            }

            if (!this.isVueNodesMode?.()
                && this.showTooltip
                && this.tooltipElement
                && this.tooltips[this.tooltipElement]) {
                this.drawTooltip(ctx);
            }
        } finally {
            performanceDiagnostics.end(diagnosticsToken);
        }
    },

    drawWorkspaceSurface(ctx, x, y, w, h) {
        ctx.save();
        ctx.fillStyle = UI.surface;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, UI.radius);
        ctx.fill();
        ctx.restore();
    },

    drawWorkspaceStatus(ctx, x, y, w) {
        const status = workspaceStatus(this.node.properties);
        ctx.save();
        ctx.fillStyle = UI.inset;
        ctx.beginPath();
        ctx.roundRect(x, y, w, WORKSPACE_STATUS_HEIGHT, UI.radius);
        ctx.fill();
        ctx.font = UI.small;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle = UI.muted;
        ctx.fillText(status.scale, x + 10, y + 10, w - 20);
        ctx.fillStyle = status.autoEnabled ? UI.success : UI.muted;
        ctx.fillText(status.auto, x + 10, y + 26, w - 20);
        ctx.restore();
    },

    drawManualNavigation(ctx, x, y, w, activeKey) {
        ctx.save();
        ctx.fillStyle = UI.inset;
        ctx.beginPath();
        ctx.roundRect(x, y, w, VIEW_NAV_HEIGHT, 8);
        ctx.fill();
        for (const tab of manualViewTabs(x, y, w)) {
            const control = `view_${tab.key}`;
            this.controls[control] = { x: tab.x, y: tab.y, w: tab.w, h: tab.h };
            const selected = tab.key === activeKey;
            const hovered = this.hoverElement === control;
            if (selected || hovered) {
                ctx.fillStyle = selected ? UI.accentSurface : UI.hover;
                ctx.beginPath();
                ctx.roundRect(tab.x, tab.y, tab.w, tab.h, 6);
                ctx.fill();
            }
            if (selected) {
                ctx.fillStyle = UI.accent;
                ctx.beginPath();
                ctx.roundRect(tab.x + tab.w / 2 - 11, tab.y + tab.h - 3, 22, 2, 1);
                ctx.fill();
            }
            ctx.font = selected ? UI.label : UI.font;
            ctx.fillStyle = selected || hovered ? UI.text : UI.muted;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(tab.label, tab.x + tab.w / 2, tab.y + tab.h / 2);
            if (tab.key === "auto" && this.node.properties.autoDetect) {
                ctx.fillStyle = UI.success;
                ctx.beginPath();
                ctx.arc(tab.x + tab.w - 10, tab.y + 8, 3, 0, Math.PI * 2);
                ctx.fill();
            }
        }
        ctx.restore();
    },

    drawSizeView(ctx, y) {
        const label = (text, top) => {
            ctx.fillStyle = UI.muted;
            ctx.font = UI.small;
            ctx.textAlign = "left";
            ctx.textBaseline = "middle";
            ctx.fillText(text, 20, top + 8);
        };
        label("Model profile", y);
        this.drawPresetSection(ctx, y + 18);
        label("Resolution preset", y + 50);
        label("Swap dimensions & snap step", y + 106);
        this.drawPrimaryControls(ctx, y + 124);
        ctx.font = UI.small;
        ctx.fillStyle = UI.muted;
        ctx.textAlign = "left";
        ctx.fillText("Snap rounds both dimensions to the chosen step.", 20, y + 171, this.node.size[0] - 40);
    },

    drawCompactToggleButton(ctx) {
        if (this.isVueNodesMode()) {
            delete this.controls.compactHelpBtn;
            delete this.controls.compactToggleBtn;
            this.syncVueCompatHeaderControls?.();
            return;
        }

        this.teardownVueCompatHeaderControls?.();
        const isActive = this.collapsedSections.extraControls || false;
        const buttonSize = 18;
        const x = this.node.size[0] - buttonSize - 9;
        const y = -LiteGraph.NODE_TITLE_HEIGHT + 5;
        const helpX = x - buttonSize - 6;
        this.controls.compactHelpBtn = { x: helpX, y, w: buttonSize, h: buttonSize };
        this.controls.compactToggleBtn = { x, y, w: buttonSize, h: buttonSize };

        ctx.fillStyle = "rgba(255,255,255,0.08)";
        ctx.strokeStyle = this.hoverElement === 'compactHelpBtn'
            ? "rgba(255,255,255,0.65)"
            : "rgba(255,255,255,0.25)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(helpX, y, buttonSize, buttonSize, 5);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = this.hoverElement === 'compactHelpBtn' ? "#fff" : "#cfcfcf";
        ctx.font = "bold 13px Arial";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("?", helpX + buttonSize / 2, y + buttonSize / 2 + 0.5);

        ctx.fillStyle = isActive ? "rgba(90, 170, 255, 0.45)" : "rgba(255,255,255,0.08)";
        ctx.strokeStyle = this.hoverElement === 'compactToggleBtn'
            ? "rgba(255,255,255,0.65)"
            : isActive ? "rgba(120, 190, 255, 0.85)" : "rgba(255,255,255,0.25)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(x, y, buttonSize, buttonSize, 5);
        ctx.fill();
        ctx.stroke();

        const label = isActive ? "+" : "-";
        ctx.fillStyle = this.hoverElement === 'compactToggleBtn' || isActive ? "#fff" : "#cfcfcf";
        ctx.font = isActive ? "bold 13px Arial" : "bold 18px Arial";
        ctx.textAlign = "center";
        ctx.textBaseline = "alphabetic";
        const metrics = ctx.measureText(label);
        const minusOffsetY = isActive ? 0 : 0.4;
        const textY = y + buttonSize / 2 - (metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent) / 2 + metrics.actualBoundingBoxAscent + minusOffsetY;
        ctx.fillText(label, x + buttonSize / 2, textY);
    },

    drawOutputValues(ctx) {
        const node = this.node;
        const props = node.properties;

        ctx.font = "bold 14px Arial";
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";

        if (this.widthWidget && this.heightWidget && this.batchSizeWidget) {
            const classicSlotCenters = Array.from(
                { length: 5 },
                (_, index) => 5 + LiteGraph.NODE_SLOT_HEIGHT * (index + 0.5)
            );
            const vueSlotCenters = this.isVueNodesMode?.()
                && !this._drawingVueCompatSecondarySurface
                && this._vueCompatOutputSlotCenters?.length >= classicSlotCenters.length
                ? this._vueCompatOutputSlotCenters
                : null;
            const slotCenters = vueSlotCenters || classicSlotCenters;
            const slotSteps = slotCenters
                .slice(1)
                .map((center, index) => center - slotCenters[index])
                .filter(step => Number.isFinite(step) && step > 0)
                .sort((first, second) => first - second);
            const slotSpacing = slotSteps.length
                ? slotSteps[Math.floor(slotSteps.length / 2)]
                : LiteGraph.NODE_SLOT_HEIGHT;
            const [y_offset_1, y_offset_2, y_offset_3, y_offset_4, y_offset_5] = slotCenters;
            const valueAreaWidth = 60; 
            const preferredValueAreaHeight = Math.max(14, slotSpacing - OUTPUT_VALUE_VERTICAL_GAP);
            const availableFirstSlotHeight = Math.max(
                8,
                2 * (y_offset_1 - OUTPUT_VALUE_CANVAS_TOP_INSET)
            );
            const valueAreaHeight = Math.min(preferredValueAreaHeight, availableFirstSlotHeight);
            const outputValueRight = node.size[0] - OUTPUT_VALUE_VISUAL_RIGHT_INSET;
            const valueAreaX = outputValueRight - valueAreaWidth;
            const outputValueCenterX = valueAreaX + valueAreaWidth / 2;
            const labelX = valueAreaX - 6;
            const lastSlotBottom = y_offset_5 + 18;
            ctx.save();
            ctx.fillStyle = UI.inset;
            ctx.beginPath();
            ctx.roundRect(Math.max(0, valueAreaX - 49), Math.max(0, y_offset_1 - valueAreaHeight / 2 - 1), valueAreaWidth + 49, lastSlotBottom - Math.max(0, y_offset_1 - valueAreaHeight / 2 - 1), UI.radius);
            ctx.fill();
            ctx.font = "10px system-ui, sans-serif";
            ctx.fillStyle = UI.muted;
            ctx.textAlign = "right";
            ctx.textBaseline = "middle";
            ["Width", "Height", "Factor", "Batch", "Latent"].forEach((label, index) => ctx.fillText(label, labelX, slotCenters[index], 42));
            ctx.restore();
            this.drawOutputValueArea(ctx, 'widthValueArea', valueAreaX, y_offset_1 - valueAreaHeight/2,
                valueAreaWidth, valueAreaHeight, this.widthWidget.value.toString(), y_offset_1,
                [136, 153, 255], "#89F", "#89F");
            this.drawOutputValueArea(ctx, 'heightValueArea', valueAreaX, y_offset_2 - valueAreaHeight/2,
                valueAreaWidth, valueAreaHeight, this.heightWidget.value.toString(), y_offset_2,
                [248, 136, 153], "#F89", "#F89");
            ctx.fillStyle = "#9F8";
            ctx.textAlign = "center";
            this.drawVerticallyCenteredText(ctx, props.rescaleValue.toFixed(2), outputValueCenterX, y_offset_3);
            this.drawOutputValueArea(ctx, 'batchSizeValueArea', valueAreaX, y_offset_4 - valueAreaHeight/2,
                valueAreaWidth, valueAreaHeight, this.batchSizeWidget.value.toString(), y_offset_4,
                [255, 136, 187], "#FAB", "#F8B");

            // Create clickable area for LAT selector
            const latAreaWidth = valueAreaWidth;
            const latAreaHeight = 28;
            const latAreaX = valueAreaX;

            this.controls.latValueArea = {
                x: latAreaX,
                y: y_offset_5 - 10,
                w: latAreaWidth - (OUTPUT_VALUE_HIT_RIGHT_INSET - OUTPUT_VALUE_VISUAL_RIGHT_INSET),
                h: latAreaHeight
            };

            this.drawEditableValueBackground(ctx, 'latValueArea', latAreaX, y_offset_5 - 10, latAreaWidth, latAreaHeight, [248, 136, 187]);

            ctx.fillStyle = this.hoverElement === 'latValueArea' ? "#FAB" : "#F8B"; 
            ctx.font = "bold 12px Arial";
            ctx.textAlign = "center";
            ctx.fillText("LAT", outputValueCenterX, y_offset_5);

            // Draw latent type info in smaller gray font below LAT
            if (this.latentTypeWidget) {
                const latentType = this.latentTypeWidget.value || 'latent_4x8';
                const shortType = String(latentType).replace('latent_', '');
                ctx.fillStyle = this.hoverElement === 'latValueArea' ? "#999" : "#777"; 
                ctx.font = "9px Arial";
                ctx.textAlign = "center";
                ctx.fillText(shortType, outputValueCenterX, y_offset_5 + 12);
            }
        }
    },

    drawOutputValueArea(ctx, controlName, x, y, w, h, text, textY, hoverColor, activeTextColor, textColor) {
        this.controls[controlName] = {
            x,
            y,
            w: w - (OUTPUT_VALUE_HIT_RIGHT_INSET - OUTPUT_VALUE_VISUAL_RIGHT_INSET),
            h
        };
        this.drawEditableValueBackground(ctx, controlName, x, y, w, h, hoverColor);
        ctx.fillStyle = this.hoverElement === controlName ? activeTextColor : textColor;
        ctx.textAlign = "center";
        this.drawVerticallyCenteredText(ctx, text, x + w / 2, textY);
    },

    drawVerticallyCenteredText(ctx, text, x, centerY) {
        ctx.save();
        ctx.textBaseline = "alphabetic";
        const metrics = ctx.measureText(text);
        const ascent = Number(metrics.actualBoundingBoxAscent);
        const descent = Number(metrics.actualBoundingBoxDescent);

        if (Number.isFinite(ascent) && Number.isFinite(descent)) {
            ctx.fillText(text, x, centerY + (ascent - descent) / 2);
        } else {
            ctx.textBaseline = "middle";
            ctx.fillText(text, x, centerY);
        }
        ctx.restore();
    },

    drawEditableValueBackground(ctx, controlName, x, y, w, h, color, borderRadius = 5) {
        const isHovered = this.hoverElement === controlName;
        ctx.save();
        ctx.fillStyle = "rgba(0,0,0,0)";
        ctx.strokeStyle = isHovered
            ? `rgba(${color[0]}, ${color[1]}, ${color[2]}, 0.9)`
            : "rgba(205, 210, 220, 0.18)";
        ctx.lineWidth = isHovered ? 1.4 : 1;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, borderRadius);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
    },

    drawPrimaryControls(ctx, y) {
        const node = this.node;
        const props = node.properties;
        const margin = 20;
        const buttonWidth = 70;
        const gap = 5;
        const snapSliderGap = 14;
        let x = margin;

        this.controls.swapBtn = { x, y, w: buttonWidth, h: 28 };
        this.drawButton(ctx, x, y, buttonWidth, 28, "Swap", this.hoverElement === 'swapBtn');
        x += buttonWidth + gap;

        this.controls.snapBtn = { x, y, w: buttonWidth, h: 28 };
        this.drawButton(ctx, x, y, buttonWidth, 28, "Snap", this.hoverElement === 'snapBtn');
        x += buttonWidth + snapSliderGap;

        const sliderX = x;
        const valueWidth = 35;
        const sliderWidth = node.size[0] - sliderX - valueWidth - margin;

        this.controls.snapSlider = { x: sliderX, y, w: sliderWidth, h: 28 };
        this.drawSlider(ctx, sliderX, y, sliderWidth, 28, props.snapValue, props.action_slider_snap_min, props.action_slider_snap_max, props.action_slider_snap_step, 'snapSlider');
        const snapValueX = sliderX + sliderWidth + gap;
        this.controls.snapValueArea = { x: snapValueX, y, w: valueWidth, h: 28 };

        this.drawEditableValueBackground(ctx, 'snapValueArea', snapValueX, y, valueWidth, 28, [100, 150, 255]);

        ctx.fillStyle = this.hoverElement === 'snapValueArea' ? "#5af" : "#ccc";
        ctx.font = UI.font;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        this.drawVerticallyCenteredText(ctx, props.snapValue.toString(), snapValueX + valueWidth / 2, y + 14);
    },

    draw2DCanvas(ctx, x, y, w, h, padding = 20) {
        const diagnosticsToken = performanceDiagnostics.start("draw2DCanvas");
        try {
            const node = this.node;
            const props = node.properties;

            this.controls.canvas2d = { x, y, w, h };

            const rangeX = Math.max(1, props.canvas_max_x - props.canvas_min_x);
            const rangeY = Math.max(1, props.canvas_max_y - props.canvas_min_y);
            const aspectRatio = rangeX / rangeY;

            let canvasW = w - padding;
            let canvasH = h - padding;

            if (aspectRatio > canvasW / canvasH) {
                canvasH = canvasW / aspectRatio;
            } else {
                canvasW = canvasH * aspectRatio;
            }

            const offsetX = x + (w - canvasW) / 2;
            const offsetY = y + (h - canvasH) / 2;

            this.controls.canvas2d = { x: offsetX, y: offsetY, w: canvasW, h: canvasH };
            this.lastCanvasBounds = this.controls.canvas2d;

            ctx.fillStyle = "rgba(20,20,20,0.8)";
            ctx.strokeStyle = "rgba(0,0,0,0.5)";
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.roundRect(offsetX - 4, offsetY - 4, canvasW + 8, canvasH + 8, 6);
            ctx.fill();
            ctx.stroke();

            if (props.canvas_dots) {
                this.drawCachedCanvasDots(ctx, offsetX, offsetY, canvasW, canvasH, rangeX, rangeY);
            }

            if (props.canvas_frame) {
                ctx.fillStyle = "rgba(150,150,250,0.1)";
                ctx.strokeStyle = "rgba(150,150,250,0.7)";
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.rect(offsetX, offsetY + canvasH * (1 - node.intpos.y),
                        canvasW * node.intpos.x, canvasH * node.intpos.y);
                ctx.fill();
                ctx.stroke();
            }

            const knobX = offsetX + canvasW * node.intpos.x;
            const knobY = offsetY + canvasH * (1 - node.intpos.y);
            const rightEdgeX = offsetX + canvasW * node.intpos.x;
            const rightEdgeY = offsetY + canvasH * (1 - node.intpos.y / 2);
            const topEdgeX = offsetX + canvasW * node.intpos.x / 2;
            const topEdgeY = offsetY + canvasH * (1 - node.intpos.y);
            this.controls.canvas2dRightHandle = {
                x: rightEdgeX - 10,
                y: rightEdgeY - 10,
                w: 20,
                h: 20
            };
            this.controls.canvas2dTopHandle = {
                x: topEdgeX - 10,
                y: topEdgeY - 10,
                w: 20,
                h: 20
            };
            ctx.fillStyle = "#FFF";
            ctx.strokeStyle = "#000";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(knobX, knobY, 8, 0, 2 * Math.PI);
            ctx.fill();
            ctx.stroke();
            const isHoveringRight = this.hoverElement === 'canvas2dRightHandle';
            ctx.fillStyle = isHoveringRight ? "#5AF" : "#89F";
            ctx.strokeStyle = isHoveringRight ? "#FFF" : "#000";
            ctx.lineWidth = isHoveringRight ? 3 : 2;
            ctx.beginPath();
            ctx.arc(rightEdgeX, rightEdgeY, isHoveringRight ? 7 : 6, 0, 2 * Math.PI);
            ctx.fill();
            ctx.stroke();
            const isHoveringTop = this.hoverElement === 'canvas2dTopHandle';
            ctx.fillStyle = isHoveringTop ? "#FAB" : "#F89";
            ctx.strokeStyle = isHoveringTop ? "#FFF" : "#000";
            ctx.lineWidth = isHoveringTop ? 3 : 2;
            ctx.beginPath();
            ctx.arc(topEdgeX, topEdgeY, isHoveringTop ? 7 : 6, 0, 2 * Math.PI);
            ctx.fill();
            ctx.stroke();
        } finally {
            performanceDiagnostics.end(diagnosticsToken);
        }
    },

    drawCachedCanvasDots(ctx, offsetX, offsetY, canvasW, canvasH, rangeX, rangeY) {
        const cache = this.getCanvasDotsCache(canvasW, canvasH, rangeX, rangeY);
        if (!cache?.path) return;

        ctx.save();
        ctx.translate(offsetX, offsetY);
        ctx.fillStyle = "rgba(200,200,200,0.5)";
        ctx.fill(cache.path);
        ctx.restore();
    },

    getCanvasDotsCache(canvasW, canvasH, rangeX, rangeY) {
        const props = this.node.properties;
        if (![canvasW, canvasH, rangeX, rangeY].every(value => Number.isFinite(value) && value > 0)) {
            return null;
        }

        const cacheW = Math.max(1, canvasW);
        const cacheH = Math.max(1, canvasH);
        const stepX = Math.max(Number(props.canvas_step_x) || 1, 1);
        const stepY = Math.max(Number(props.canvas_step_y) || 1, 1);
        const signature = [
            cacheW.toFixed(3),
            cacheH.toFixed(3),
            props.canvas_min_x,
            props.canvas_max_x,
            props.canvas_min_y,
            props.canvas_max_y,
            stepX,
            stepY
        ].join("|");

        if (this.canvasDotsCache?.signature === signature) {
            return this.canvasDotsCache;
        }

        if (typeof Path2D === "undefined") {
            return null;
        }

        const gridXs = [];
        const gridYs = [];
        const addUniqueGridPoint = (points, point) => {
            const previousPoint = points[points.length - 1];
            if (previousPoint === undefined || Math.abs(previousPoint - point) >= 0.5) {
                points.push(point);
            }
        };

        for (let valueX = props.canvas_min_x; valueX <= props.canvas_max_x; valueX += stepX) {
            const ratioX = (valueX - props.canvas_min_x) / rangeX;
            addUniqueGridPoint(gridXs, cacheW * ratioX);
        }

        for (let valueY = props.canvas_min_y; valueY <= props.canvas_max_y; valueY += stepY) {
            const ratioY = (valueY - props.canvas_min_y) / rangeY;
            addUniqueGridPoint(gridYs, cacheH * (1 - ratioY));
        }

        const dotPath = new Path2D();
        for (const dotX of gridXs) {
            for (const dotY of gridYs) {
                dotPath.rect(dotX - 0.5, dotY - 0.5, 1, 1);
            }
        }

        this.canvasDotsCache = { signature, path: dotPath };
        return this.canvasDotsCache;
    },

    getInfoText() {
        if (this.widthWidget && this.heightWidget) {
            const width = this.widthWidget.value;
            const height = this.heightWidget.value;
            const mp = ((width * height) / 1000000).toFixed(3).replace(/0$/, "");
            const pResolution = formatClosestPResolution(width, height);
            const aspectRatio = aspectRatioString(width, height);

            return `${width} × ${height}  |  ${mp} MP ${pResolution}  |  ${aspectRatio}`;
        }
        return "";
    },

    drawInfoText(ctx, y) {
        const text = this.getInfoText();
        if (text) {
            const node = this.node;

            ctx.fillStyle = UI.inset;
            ctx.beginPath();
            ctx.roundRect(10, y - 9, node.size[0] - 20, 18, 5);
            ctx.fill();
            ctx.fillStyle = UI.text;
            ctx.font = UI.font;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(text, node.size[0] / 2, y, node.size[0] - 36);
        }
    },

    getScalingRowLayout() {
        const margin = 20, availableWidth = this.node.size[0] - 40;
        const gap = 8, btnWidth = 88, valueWidth = 54;
        return { margin, availableWidth, gap, btnWidth, valueWidth, radioWidth: 18,
            sliderWidth: availableWidth - btnWidth - valueWidth - gap * 2,
            dropdownWidth: availableWidth - btnWidth - valueWidth - gap * 2 };
    },

    drawScalingGrid(ctx, y) {
        const margin = 20;
        const props = this.node.properties;
        this.drawScalingRowBase(ctx, margin, y, {
            buttonControl: 'scaleBtn', mainControl: 'scaleSlider', radioControl: 'upscaleRadio',
            controlType: 'slider', label: 'Multiplier', icon: this.icons.upscale, valueProperty: 'upscaleValue',
            min: props.scaling_slider_min, max: props.scaling_slider_max, step: props.scaling_slider_step,
            displayValue: formatScaling(props.upscaleValue, props.scaling_slider_step),
            previewDimensions: this.calculateScalingPreview('manual'),
            rescaleMode: 'manual'
        });
        const resScale = this.calculateScaleFactor('resolution');
        this.drawScalingRowBase(ctx, margin, y + 53, {
            buttonControl: 'resolutionBtn', mainControl: 'resolutionDropdown', radioControl: 'resolutionRadio',
            controlType: 'dropdown', label: '16:9 pixel equivalent', icon: this.icons.resolution, selectedText: `${props.targetResolution}p`,
            displayValue: `×${resScale.toFixed(2)}`,
            previewDimensions: this.calculateScalingPreview('resolution'),
            rescaleMode: 'resolution'
        });
        const mpScale = this.calculateScaleFactor('megapixels');
        this.drawScalingRowBase(ctx, margin, y + 106, {
            buttonControl: 'megapixelsBtn', mainControl: 'megapixelsSlider', radioControl: 'megapixelsRadio',
            controlType: 'slider', label: 'Megapixels', icon: this.icons.megapixels, valueProperty: 'targetMegapixels',
            min: props.megapixels_slider_min, max: props.megapixels_slider_max, step: props.megapixels_slider_step,
            displayValue: formatMegapixels(props.targetMegapixels, props.megapixels_slider_step),
            previewDimensions: this.calculateScalingPreview('megapixels'),
            rescaleMode: 'megapixels'
        });

        const checkboxSize = 18;
        const ratioY = y + 162;
        ctx.font = UI.font;
        const checkboxGap = 6;
        const options = [
            { label: "Prioritize ratio", control: "preserveScalingRatioCheckbox", checked: props.preserveScalingRatio },
            { label: "Prioritize snap", control: "preserveScalingSnapCheckbox", checked: props.preserveScalingSnap }
        ];
        const widths = options.map(option => checkboxSize + checkboxGap + ctx.measureText(option.label).width);
        const optionGap = 16;
        const groupWidth = widths[0] + widths[1] + optionGap;
        let checkboxX = margin + (this.node.size[0] - margin * 2 - groupWidth) / 2;
        options.forEach((option, index) => {
            this.controls[option.control] = { x: checkboxX, y: ratioY + 3, w: widths[index], h: checkboxSize };
            this.drawCheckbox(ctx, checkboxX, ratioY + 3, checkboxSize, option.checked, this.hoverElement === option.control);
            ctx.fillStyle = this.hoverElement === option.control ? "#5af" : "#ccc";
            ctx.textAlign = "left";
            ctx.textBaseline = "middle";
            ctx.fillText(option.label, checkboxX + checkboxSize + checkboxGap, ratioY + 12);
            checkboxX += widths[index] + optionGap;
        });

        return VIEW_BODY_HEIGHT;
    },

    drawAutoDetectSection(ctx, y) {
        const node = this.node;
        const props = node.properties;
        const margin = 20;
        const availableWidth = node.size[0] - margin * 2;
        const gap = 6;
        const toggleWidth = 140;
        const checkboxWidth = 18;

        let currentY = y;
        this.controls.autoDetectToggle = { x: margin, y: currentY, w: toggleWidth, h: 28 };
        this.drawToggle(ctx, margin, currentY, toggleWidth, 28, props.autoDetect,
                       props.autoDetect ? "Auto-detect ON" : "Auto-detect OFF",
                       this.hoverElement === 'autoDetectToggle');

        const liveStatus = this.getAutoDetectLiveStatus();
        const infoX = margin + toggleWidth + gap;
        const infoWidth = availableWidth - toggleWidth - gap;
        const statusOnly = !(props.autoDetect && this.detectedDimensions);
        this.controls.autoDetectLiveStatus = {
            x: infoX,
            y: currentY + 2,
            w: infoWidth,
            h: statusOnly ? 24 : 11
        };
        ctx.fillStyle = liveStatus.textColor;
        ctx.font = statusOnly ? "11px Arial" : "10px Arial";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(liveStatus.text, infoX + infoWidth / 2, currentY + (statusOnly ? 14 : 8), infoWidth);

        if (props.autoDetect && this.detectedDimensions) {
            const detectedText = `Detected: ${this.detectedDimensions.width}x${this.detectedDimensions.height}`;
            const detectedX = infoX;
            const detectedWidth = infoWidth;
            this.controls.detectedInfo = { x: detectedX, y: currentY + 13, w: detectedWidth, h: 13 };

            this.drawValueAreaHoverBackground(ctx, 'detectedInfo', detectedX, currentY + 13, detectedWidth, 12, [95, 255, 95], 3);

            ctx.fillStyle = this.hoverElement === 'detectedInfo' ? "#7f7" : "#5f5";
            ctx.font = UI.small;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(detectedText, detectedX + detectedWidth / 2, currentY + 21, detectedWidth);
        }

        currentY += 35;

        // A button performs an operation now; the right column configures future detections.
        const buttonWidth = Math.floor(availableWidth * 0.39);
        const autoWidth = 42;
        const autoX = margin + availableWidth - autoWidth;
        const optionX = margin + buttonWidth + 8;
        const optionWidth = autoX - optionX - 8;
        ctx.font = "10px system-ui, sans-serif";
        ctx.fillStyle = "#b5bac5";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText("Run now", margin, currentY + 9);
        ctx.fillText("Options", optionX, currentY + 9);
        ctx.textAlign = "center";
        ctx.fillText("Auto", autoX + autoWidth / 2, currentY + 9);
        currentY += 20;

        const actions = [
            { button: 'autoFitBtn', checkbox: 'autoFitCheckbox', label: 'Fit to preset', checked: props.autoFitOnChange, toggle: 'smartFitToggle', toggleLabel: 'Smart', toggleValue: props.smartFit },
            { button: 'autoResizeBtn', checkbox: 'autoResizeCheckbox', label: 'Resize', checked: props.autoResizeOnChange, disabled: false },
            { button: 'autoSnapBtn', checkbox: 'autoSnapCheckbox', label: 'Snap to step', checked: props.autoSnapOnChange, disabled: false },
            { button: 'autoCalcBtn', checkbox: 'customCalcCheckbox', label: 'Model rules', checked: props.useCustomCalc, toggle: 'calcInfoToggle', toggleLabel: 'Show info', toggleValue: props.showCalcInfo }
        ];

        actions.forEach((action, index) => {
            const actionY = currentY + index * 34;
            const disabled = isManualControlDisabled(action.button, props);
            this.controls[action.button] = { x: margin, y: actionY, w: buttonWidth, h: 28 };
            this.drawButton(ctx, margin, actionY, buttonWidth, 28, action.label, this.hoverElement === action.button, disabled);
            if (action.toggle) {
                this.controls[action.toggle] = { x: optionX, y: actionY + 3, w: optionWidth, h: 22 };
                const previousAlpha = ctx.globalAlpha;
                if (disabled) ctx.globalAlpha = 0.5;
                this.drawToggle(ctx, optionX, actionY + 3, optionWidth, 22, action.toggleValue, action.toggleLabel, this.hoverElement === action.toggle);
                ctx.globalAlpha = previousAlpha;
            }
            this.controls[action.checkbox] = { x: autoX, y: actionY, w: autoWidth, h: 28 };
            this.drawCheckbox(ctx, autoX + (autoWidth - checkboxWidth) / 2, actionY + 5, checkboxWidth, action.checked, this.hoverElement === action.checkbox, disabled);
        });
        return 192;
    },

    drawPresetSection(ctx, y) {
        const props = this.node.properties;
        const x = 20, w = this.node.size[0] - 40, gap = 8, h = 28;
        const manageWidth = 58;
        const manageX = x + w - manageWidth;
        this.controls.categoryDropdown = { x, y, w: w - manageWidth - gap, h };
        this.drawDropdown(ctx, x, y, w - manageWidth - gap, h, props.selectedCategory || "Choose model profile", this.hoverElement === "categoryDropdown");
        this.controls.managePresetsBtn = { x: manageX, y, w: manageWidth, h };
        this.drawButton(ctx, manageX, y, manageWidth, h, "Manage", this.hoverElement === "managePresetsBtn");
        if (props.selectedCategory) {
            this.controls.presetDropdown = { x, y: y + 50, w, h };
            this.drawDropdown(ctx, x, y + 50, w, h, props.selectedPreset || "Choose resolution preset", this.hoverElement === "presetDropdown");
        } else {
            this.drawButton(ctx, x, y + 50, w, h, "Select a model profile first", false, true);
        }
        return 78;
    },

    getCalcInfoMessage() {
        const message = getModelInfoMessage(this.node.properties.selectedCategory, {
            width: this.widthWidget?.value,
            height: this.heightWidget?.value
        });
        return message || "⚠️ Calc Mode: Custom calculation not available for this category.";
    },

    getMeasureContext() {
        if (!this.measureContext && typeof document !== "undefined") {
            this.measureContext = document.createElement("canvas").getContext("2d");
        }
        return this.measureContext;
    },

    measureCalcInfoMessage(ctx = null) {
        const message = this.getCalcInfoMessage();
        if (!message) return { boxHeight: 0 };

        const measureCtx = ctx || this.getMeasureContext();
        const paddingX = 10;
        const paddingTop = 8;
        const paddingBottom = 8;
        const lineHeight = 14;
        const maxWidth = this.node.size[0] - 40 - (paddingX * 2);
        const words = message.split(' ');
        const lines = [];
        let currentLine = '';

        if (measureCtx) measureCtx.font = "11px Arial";
        for (const word of words) {
            const testLine = currentLine ? `${currentLine} ${word}` : word;
            const testWidth = measureCtx ? measureCtx.measureText(testLine).width : testLine.length * 6;
            if (testWidth > maxWidth && currentLine) {
                lines.push(currentLine);
                currentLine = word;
            } else {
                currentLine = testLine;
            }
        }
        if (currentLine) lines.push(currentLine);

        return { boxHeight: lines.length * lineHeight + paddingTop + paddingBottom, lines, paddingTop, lineHeight };
    },

    drawInfoMessage(ctx, y) {
        const node = this.node;
        const { boxHeight, lines = [], paddingTop = 8, lineHeight = 14 } = this.measureCalcInfoMessage(ctx);
        if (boxHeight > 0) {
           ctx.fillStyle = "rgba(250, 165, 90, 0.15)";
           ctx.strokeStyle = "rgba(250, 165, 90, 0.5)";
           ctx.beginPath();
           ctx.roundRect(20, y, node.size[0] - 40, boxHeight, 4);
           ctx.fill();
           ctx.stroke();
           ctx.fillStyle = "#fa5";
           ctx.textAlign = "center";
           ctx.textBaseline = "top";
           lines.forEach((line, index) => {
               ctx.fillText(line, node.size[0] / 2, y + paddingTop + (index * lineHeight));
           });

           return boxHeight;
        }
        return 0;
    },

    drawSliderMode(ctx, y) {
        const node = this.node;
        const props = node.properties;
        const margin = 10;
        const w = node.size[0] - margin * 2;

        if (!this.widthWidget || !this.heightWidget) return;
        y = this.drawDimensionSlider(ctx, y, margin, w, "Width:", "widthSlider", 
            this.widthWidget.value, props.manual_slider_min_w, props.manual_slider_max_w, props.manual_slider_step_w);
        this.drawDimensionSlider(ctx, y, margin, w, "Height:", "heightSlider", 
            this.heightWidget.value, props.manual_slider_min_h, props.manual_slider_max_h, props.manual_slider_step_h);
    },

    drawDimensionSlider(ctx, y, margin, w, label, controlName, value, min, max, step) {
        const node = this.node;

        ctx.fillStyle = "#ccc";
        ctx.font = UI.font;
        ctx.textAlign = "left";
        ctx.fillText(label, margin, y);

        this.controls[controlName] = { x: margin, y: y + 10, w, h: 25 };
        this.drawSlider(ctx, margin, y + 10, w, 25, value, min, max, step, controlName);

        ctx.textAlign = "right";
        ctx.fillText(value.toString(), node.size[0] - margin, y + 25);

        return y + 45;
    },

    drawButton(ctx, x, y, w, h, content, hover = false, disabled = false, text = null, centerIconAndText = false, textOffset = 0) {
        ctx.fillStyle = disabled ? UI.inset : hover ? UI.hover : UI.control;
        ctx.strokeStyle = disabled ? UI.control : hover ? UI.accent : UI.border;
        ctx.lineWidth = 1;

        ctx.beginPath();
        ctx.roundRect(x, y, w, h, 5);
        ctx.fill();
        ctx.stroke();

        if (typeof content === 'string') {
            ctx.fillStyle = disabled ? UI.disabled : UI.text;
            ctx.font = UI.font;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(content, x + w / 2, y + h / 2, Math.max(1, w - 8));
        } else if (typeof Image !== 'undefined' && content instanceof Image) {
            const iconSize = Math.min(w, h) - 12;
            let iconX, iconY;
            if (text) {
                if (centerIconAndText) {
                    ctx.font = UI.font;
                    const textWidth = ctx.measureText(text).width;
                    const gap = 4; 
                    const totalWidth = iconSize + gap + textWidth;
                    const startX = x + (w - totalWidth) / 2;

                    iconX = startX;
                    iconY = y + (h - iconSize) / 2;
                } else {
                    const iconPadding = 4;
                    iconX = x + iconPadding;
                    iconY = y + (h - iconSize) / 2;
                }
            } else {
                iconX = x + (w - iconSize) / 2;
                iconY = y + (h - iconSize) / 2;
            }

            if (content.complete) {
                try {
                    ctx.save();
                    try {
                        if (disabled) ctx.globalAlpha *= 0.5;
                        ctx.drawImage(content, iconX, iconY, iconSize, iconSize);
                    } finally { ctx.restore(); }
                } catch (e) {
                    log.error("Error drawing SVG icon:", e);
                    ctx.fillStyle = "#f55";
                    ctx.font = "bold 14px Arial";
                    ctx.fillText("?", x + w / 2, y + h / 2 + 1);
                }
            }
            if (text) {
                ctx.fillStyle = disabled ? UI.disabled : UI.text;
                ctx.font = UI.font;
                ctx.textBaseline = "middle";

                if (centerIconAndText) {
                    ctx.textAlign = "left";
                    const textWidth = ctx.measureText(text).width;
                    const gap = 4;
                    const totalWidth = iconSize + gap + textWidth;
                    const startX = x + (w - totalWidth) / 2;
                    const textX = startX + iconSize + gap;
                    ctx.fillText(text, textX, y + h / 2 + 1);
                } else {
                    ctx.textAlign = "center";
                    ctx.fillText(text, x + w / 2 + textOffset, y + h / 2, Math.max(1, w - h - 8));
                }
            }
        }
    },

    drawSlider(ctx, x, y, w, h, value, min, max, step, controlName = null) {
        ctx.fillStyle = UI.inset;
        ctx.beginPath();
        ctx.roundRect(x, y + h / 2 - 3, w, 6, 3);
        ctx.fill();
        const range = max - min;
        const pos = range > 0 ? Math.max(0, Math.min(1, (value - min) / range)) : 0;
        if (pos > 0) {
            ctx.fillStyle = UI.accent;
            ctx.beginPath();
            ctx.roundRect(x, y + h / 2 - 3, w * pos, 6, 3);
            ctx.fill();
        }
        const knobX = x + w * pos;
        const knobY = y + h / 2;
        if (controlName) {
            this.sliderKnobAreas = this.sliderKnobAreas || {};
            this.sliderKnobAreas[controlName] = {
                x: knobX - 10,
                y: knobY - 10,
                w: 20,
                h: 20
            };
        }
        const isKnobHovered = controlName && this.hoverElement === controlName;

        ctx.save();
        if (isKnobHovered) {
            ctx.shadowColor = "rgba(255, 255, 255, 0.32)";
            ctx.shadowBlur = 6;
        }
        ctx.fillStyle = isKnobHovered ? UI.text : UI.accent;
        ctx.strokeStyle = isKnobHovered ? "rgba(255, 255, 255, 0.72)" : "#111";
        ctx.lineWidth = isKnobHovered ? 1.4 : 1;
        ctx.beginPath();
        ctx.arc(knobX, knobY, 8, 0, 2 * Math.PI);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
    },

    drawDropdown(ctx, x, y, w, h, text, hover = false) {
        this.drawButton(ctx, x, y, w, h, "", hover);

        ctx.fillStyle = UI.text;
        ctx.font = UI.small;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";

        ctx.save();
        ctx.beginPath();
        ctx.rect(x + 5, y, w - 25, h);
        ctx.clip();
        ctx.fillText(text, x + 8, y + h / 2 + 1);
        ctx.restore();

        ctx.fillStyle = "#aaa";
        ctx.beginPath();
        ctx.moveTo(x + w - 18, y + h / 2 - 3);
        ctx.lineTo(x + w - 10, y + h / 2 + 3);
        ctx.lineTo(x + w - 2, y + h / 2 - 3);
        ctx.fill();
    },

    drawRadioButton(ctx, x, y, size, checked, hover = false) {
        ctx.strokeStyle = hover ? UI.accent : UI.muted;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x + size / 2, y + size / 2, size / 2 - 2, 0, 2 * Math.PI);
        ctx.stroke();

        if (checked) {
            ctx.fillStyle = UI.accent;
            ctx.beginPath();
            ctx.arc(x + size / 2, y + size / 2, size / 2 - 6, 0, 2 * Math.PI);
            ctx.fill();
        }
    },

    drawCheckbox(ctx, x, y, size, checked, hover = false, disabled = false) {
        ctx.strokeStyle = disabled ? UI.border : hover ? UI.accent : UI.muted;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(x, y, size, size, 4);
        ctx.stroke();

        if (checked) {
            ctx.beginPath();
            ctx.moveTo(x + 4, y + size / 2);
            ctx.lineTo(x + size / 2 - 1, y + size - 4);
            ctx.lineTo(x + size - 4, y + 4);
            ctx.strokeStyle = disabled ? UI.disabled : UI.accent;
            ctx.lineWidth = 2;
            ctx.stroke();
        }
    },

    drawToggle(ctx, x, y, w, h, isOn, text, hover = false) {
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, h / 2);

        ctx.fillStyle = isOn ? UI.accentSurface : hover ? UI.hover : UI.control;
        ctx.fill();

        ctx.strokeStyle = hover ? UI.accent : UI.border;
        ctx.stroke();

        const knobX = isOn ? x + w - h + 2 : x + 2;
        ctx.fillStyle = isOn ? UI.accent : UI.muted;

        ctx.beginPath();
        ctx.arc(knobX + (h-4)/2, y + h/2, (h-6)/2, 0, 2 * Math.PI);
        ctx.fill();

        ctx.fillStyle = "#fff";
        ctx.font = UI.label;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const textOffset = isOn ? -(h * 0.25) : (h * 0.25);
        ctx.fillText(text, x + w / 2 + textOffset, y + h / 2 + 1);
    },

    drawValueAreaHoverBackground(ctx, controlName, x, y, w, h, color, borderRadius = 4) {
        if (this.hoverElement === controlName) {
            ctx.fillStyle = `rgba(${color[0]}, ${color[1]}, ${color[2]}, 0.2)`;
            ctx.strokeStyle = `rgba(${color[0]}, ${color[1]}, ${color[2]}, 0.5)`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.roundRect(x, y, w, h, borderRadius);
            ctx.fill();
            ctx.stroke();
        }
    },

    drawTooltip(ctx) {
        if (!this.tooltipMousePos || !this.tooltips[this.tooltipElement]) {
            log.debug("Tooltip draw failed: missing mouse pos or tooltip text");
            return;
        }

        const tooltipText = this.tooltips[this.tooltipElement];
        const paddingX = 8;
        const paddingTop = 8;
        const paddingBottom = 4; 
        const maxWidth = 250;
        const lineHeight = 16;
        ctx.font = UI.font;
        const words = tooltipText.split(' ');
        const lines = [];
        let currentLine = '';

        for (const word of words) {
            const testLine = currentLine + (currentLine ? ' ' : '') + word;
            const metrics = ctx.measureText(testLine);

            if (metrics.width > maxWidth && currentLine) {
                lines.push(currentLine);
                currentLine = word;
            } else {
                currentLine = testLine;
            }
        }
        if (currentLine) {
            lines.push(currentLine);
        }
        const textWidth = Math.max(...lines.map(line => ctx.measureText(line).width));
        const tooltipWidth = Math.min(textWidth + paddingX * 2, maxWidth + paddingX * 2);
        const tooltipHeight = lines.length * lineHeight + paddingTop + paddingBottom;
        const mouseRelX = this.tooltipMousePos.x - this.node.pos[0];
        const mouseRelY = this.tooltipMousePos.y - this.node.pos[1];

        let tooltipX = mouseRelX + 15;
        let tooltipY = mouseRelY - tooltipHeight - 10;
        if (tooltipX + tooltipWidth > this.node.size[0] + 50) {
            tooltipX = mouseRelX - tooltipWidth - 15;
        }
        if (tooltipY < -50) {
            tooltipY = mouseRelY + 20;
        }
        ctx.save();
        ctx.fillStyle = "rgba(0, 0, 0, 0.3)";
        ctx.beginPath();
        ctx.roundRect(tooltipX + 2, tooltipY + 2, tooltipWidth, tooltipHeight, 6);
        ctx.fill();
        const bgGrad = ctx.createLinearGradient(tooltipX, tooltipY, tooltipX, tooltipY + tooltipHeight);
        bgGrad.addColorStop(0, "rgba(45, 45, 45, 0.95)");
        bgGrad.addColorStop(1, "rgba(35, 35, 35, 0.95)");
        ctx.fillStyle = bgGrad;
        ctx.beginPath();
        ctx.roundRect(tooltipX, tooltipY, tooltipWidth, tooltipHeight, 6);
        ctx.fill();
        ctx.strokeStyle = "rgba(200, 200, 200, 0.3)";
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.font = UI.font;
        ctx.textAlign = "left";
        ctx.textBaseline = "top";

        lines.forEach((line, index) => {
            ctx.fillText(line, tooltipX + paddingX, tooltipY + paddingTop + index * lineHeight);
        });

        ctx.restore();
    },

    setCanvasTextStyle(ctx, style = {}) {
        const defaults = {
            fillStyle: "#ccc",
            font: "12px Arial",
            textAlign: "center",
            textBaseline: "middle"
        };
        const finalStyle = { ...defaults, ...style };

        Object.entries(finalStyle).forEach(([key, value]) => {
            ctx[key] = value;
        });
    },

    drawScalingRowBase(ctx, x, y, config) {
        const props = this.node.properties;
        const layout = this.getScalingRowLayout();
        const width = layout.availableWidth;
        const selected = props.rescaleMode === config.rescaleMode;
        ctx.font = UI.small;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle = UI.text;
        ctx.fillText(config.label || "Multiplier", x, y + 9, width * 0.53);
        const preview = config.previewDimensions;
        ctx.textAlign = "right";
        ctx.fillStyle = UI.muted;
        if (this.validateWidgets() && preview) {
            ctx.fillText(`→ ${Math.round(preview.width)} × ${Math.round(preview.height)}`, x + width, y + 9, width * 0.45);
        }
        const rowY = y + 18;
        const sliderWidth = config.controlType === "dropdown" ? layout.dropdownWidth : layout.sliderWidth;
        this.controls[config.mainControl] = { x, y: rowY, w: sliderWidth, h: 28 };
        if (config.controlType === "slider") {
            this.drawSlider(ctx, x, rowY, sliderWidth, 28, props[config.valueProperty], config.min, config.max, config.step, config.mainControl);
        } else {
            this.drawDropdown(ctx, x, rowY, sliderWidth, 28, config.selectedText, this.hoverElement === config.mainControl);
        }
        const valueX = x + sliderWidth + layout.gap;
        const valueAreaControl = config.buttonControl.replace("Btn", "ValueArea");
        this.controls[valueAreaControl] = { x: valueX, y: rowY, w: layout.valueWidth, h: 28 };
        this.drawEditableValueBackground(ctx, valueAreaControl, valueX, rowY, layout.valueWidth, 28, [100, 150, 255]);
        ctx.font = UI.font;
        ctx.fillStyle = UI.text;
        ctx.textAlign = "center";
        this.drawVerticallyCenteredText(ctx, config.displayValue, valueX + layout.valueWidth / 2, rowY + 14);
        const applyX = valueX + layout.valueWidth + layout.gap;
        // Two separate actions: applying dimensions and selecting the output factor.
        const applyWidth = 42;
        this.controls[config.buttonControl] = { x: applyX, y: rowY, w: applyWidth, h: 28 };
        this.drawButton(ctx, applyX, rowY, applyWidth, 28, "Set", this.hoverElement === config.buttonControl);
        const radioX = applyX + applyWidth + 4;
        this.controls[config.radioControl] = { x: radioX, y: rowY, w: layout.btnWidth - applyWidth - 4, h: 28 };
        this.drawRadioButton(ctx, radioX + 1, rowY + 5, 18, selected, this.hoverElement === config.radioControl);
        ctx.font = "10px system-ui, sans-serif";
        ctx.fillStyle = selected ? UI.accent : UI.muted;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText("Out", radioX + 20, rowY + 14);
    }
};
