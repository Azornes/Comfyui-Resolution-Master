import { formatClosestPResolution } from "../scaling/scaling_math.js";
import { drawReferenceWorkspace } from "./reference_workspace.js";
import { referenceMinimumHeight, PALETTE } from "./reference_layout.js";
import { UI } from "./canvas_theme.js";
import { aspectRatioString } from "../canvas/aspect_ratio_math.js";
import { createModuleLogger } from "../log_system/log_funcs.js";
import { performanceDiagnostics } from "../utils/performance_diagnostics.js";
import { getModelInfoMessage } from "../calculations/model_profiles.js";
import { formatMegapixels } from "../utils/slider_precision.js";

const log = createModuleLogger("resolution_master_draw_methods");

export const drawingMethods = {
    drawInterface(ctx) {
        const token = performanceDiagnostics.start("drawInterface");
        try {
            const node=this.node, p=node.properties;
            this.controls={};this.sliderKnobAreas={};
            const y=this.getManualContentStartY();
            if(p.mode!=="Manual Sliders"){
                if(this.collapsedSections.extraControls){
                    const h=this.getManualCanvasHeight(y+28);
                    this.draw2DCanvas(ctx,10,y+28,(this.getWorkspaceSize?.() ?? node.size)[0]-20,h,8);
                    const bottom=(this.getWorkspaceSize?.() ?? node.size)[1]-this.getManualBottomPadding()-this.getVueCompatBottomOverlayClearance();
                    this.drawInfoText(ctx,Math.min(bottom,this.lastCanvasBounds.y+this.lastCanvasBounds.h+18));
                    this.drawCompactToggleButton(ctx);
                } else {
                    const baseHeight=referenceMinimumHeight((this.getWorkspaceSize?.() ?? node.size)[0],y);
                    const infoHeight=p.showCalcInfo&&p.selectedCategory?this.measureCalcInfoMessage().boxHeight+8:0;
                    const extra=Math.max(0,(this.getWorkspaceSize?.() ?? node.size)[1]-baseHeight-infoHeight);
                    const layout=drawReferenceWorkspace(this,ctx,y,extra);
                    if(infoHeight>0)this.drawInfoMessage(ctx,y+layout.height+4);
                }
            } else if(p.mode==="Manual Sliders"){
                this.drawSliderMode(ctx,y+28);
                this.drawCompactToggleButton(ctx);
            }
        } finally {performanceDiagnostics.end(token);}
    },

    drawCompactToggleButton(ctx) {
        const width=(this.getWorkspaceSize?.()??this.node.size)[0];
        const y=this.getManualContentStartY(),size=22;
        const controls=[
            ["menuBtn",width-28,"⋮"],
            ["compactHelpBtn",width-56,"?"],
            ["compactToggleBtn",width-84,"+"]
        ];
        ctx.save();
        ctx.font="bold 13px Arial";ctx.textAlign="left";ctx.textBaseline="middle";
        ctx.fillStyle=PALETTE.text;ctx.fillText("Resolution Master",10,y+size/2);
        for(const [key,x,label] of controls) {
            if(key==="compactToggleBtn"&&this.node.properties.mode==="Manual Sliders")continue;
            this.controls[key]={x,y,w:size,h:size};
            ctx.fillStyle=PALETTE.field;ctx.strokeStyle=PALETTE.border;
            ctx.beginPath();ctx.roundRect(x,y,size,size,4);ctx.fill();ctx.stroke();
            ctx.textAlign="center";ctx.fillStyle=PALETTE.text;
            ctx.fillText(label,x+size/2,y+size/2);
        }
        ctx.restore();
    },

    draw2DCanvas(ctx, x, y, w, h, padding = 20, hideOuterFrame = false) {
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

            if (!hideOuterFrame) {
                ctx.fillStyle = PALETTE.inset;
                ctx.strokeStyle = PALETTE.border;
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.roundRect(offsetX - 4, offsetY - 4, canvasW + 8, canvasH + 8, 6);
                ctx.fill();
                ctx.stroke();
            }

            if (props.canvas_dots) {
                this.drawCachedCanvasDots(ctx, offsetX, offsetY, canvasW, canvasH, rangeX, rangeY);
            }

            if (props.canvas_frame) {
                ctx.fillStyle = "rgba(162,153,255,0.14)";
                ctx.strokeStyle = PALETTE.lavender;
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
            ctx.fillStyle = isHoveringRight ? PALETTE.blue : PALETTE.width;
            ctx.strokeStyle = isHoveringRight ? "#FFF" : "#000";
            ctx.lineWidth = isHoveringRight ? 3 : 2;
            ctx.beginPath();
            ctx.arc(rightEdgeX, rightEdgeY, isHoveringRight ? 7 : 6, 0, 2 * Math.PI);
            ctx.fill();
            ctx.stroke();
            const isHoveringTop = this.hoverElement === 'canvas2dTopHandle';
            ctx.fillStyle = isHoveringTop ? "#ffb8d5" : PALETTE.height;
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
        ctx.fillStyle = "rgba(197,206,224,0.55)";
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
            ctx.roundRect(10, y - 9, (this.getWorkspaceSize?.() ?? node.size)[0] - 20, 18, 5);
            ctx.fill();
            ctx.fillStyle = UI.text;
            ctx.font = UI.font;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(text, (this.getWorkspaceSize?.() ?? node.size)[0] / 2, y, (this.getWorkspaceSize?.() ?? node.size)[0] - 36);
        }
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
        const maxWidth = (this.getWorkspaceSize?.() ?? this.node.size)[0] - 40 - (paddingX * 2);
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
           ctx.roundRect(20, y, (this.getWorkspaceSize?.() ?? node.size)[0] - 40, boxHeight, 4);
           ctx.fill();
           ctx.stroke();
           ctx.fillStyle = "#fa5";
           ctx.textAlign = "center";
           ctx.textBaseline = "top";
           lines.forEach((line, index) => {
               ctx.fillText(line, (this.getWorkspaceSize?.() ?? node.size)[0] / 2, y + paddingTop + (index * lineHeight));
           });

           return boxHeight;
        }
        return 0;
    },

    drawSliderMode(ctx, y) {
        const node = this.node;
        const props = node.properties;
        const margin = 10;
        const w = (this.getWorkspaceSize?.() ?? node.size)[0] - margin * 2;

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
        ctx.fillText(value.toString(), (this.getWorkspaceSize?.() ?? node.size)[0] - margin, y + 25);

        return y + 45;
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
        if (tooltipX + tooltipWidth > (this.getWorkspaceSize?.() ?? this.node.size)[0] + 50) {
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
    }
};
