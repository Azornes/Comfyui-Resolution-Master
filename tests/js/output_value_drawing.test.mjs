import assert from "node:assert/strict";
import test from "node:test";
import { resolveCanvasTheme } from "../../js/drawing/canvas_theme.js";
import { drawingMethods } from "../../js/drawing/resolution_master_draw_methods.js";

test("slider knob gets a brighter fill and glow on direct hover", () => {
    const gradients = [];
    let knobPaint = null;
    let currentShape = null;
    const stateStack = [];
    const ctx = {
        fillStyle: "",
        strokeStyle: "",
        lineWidth: 1,
        shadowColor: "",
        shadowBlur: 0,
        save() {
            stateStack.push({
                fillStyle: this.fillStyle,
                strokeStyle: this.strokeStyle,
                lineWidth: this.lineWidth,
                shadowColor: this.shadowColor,
                shadowBlur: this.shadowBlur
            });
        },
        restore() {
            Object.assign(this, stateStack.pop());
        },
        beginPath() {
            currentShape = null;
        },
        roundRect() {
            currentShape = "track";
        },
        arc() {
            currentShape = "knob";
        },
        fill() {
            if (currentShape === "knob") {
                knobPaint = {
                    fillStyle: this.fillStyle,
                    shadowColor: this.shadowColor,
                    shadowBlur: this.shadowBlur
                };
            }
        },
        stroke() {},
        createLinearGradient() {
            const gradient = {
                stops: [],
                addColorStop(offset, color) {
                    this.stops.push([offset, color]);
                }
            };
            gradients.push(gradient);
            return gradient;
        }
    };
    const controller = { hoverElement: "snapSlider", sliderKnobAreas: {} };
    Object.assign(controller, drawingMethods);

    controller.drawSlider(ctx, 0, 0, 100, 28, 50, 0, 100, 1, "snapSlider");

    assert.deepEqual(controller.sliderKnobAreas.snapSlider, { x: 40, y: 4, w: 20, h: 20 });
    assert.equal(gradients.length, 0);
    assert.equal(knobPaint.fillStyle, resolveCanvasTheme(ctx).text);
    assert.equal(knobPaint.shadowColor, resolveCanvasTheme(ctx).focus);
    assert.equal(knobPaint.shadowBlur, 2);
});
