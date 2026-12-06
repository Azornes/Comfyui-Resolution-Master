import assert from "node:assert/strict";
import test from "node:test";
import { roundSliderValue } from "../../js/utils/slider_precision.js";

test("slider precision follows decimal and scientific notation steps", () => {
    for (const [step, value, expected] of [
        [0.1, 1.2345, 1.2],
        [0.01, 1.2345, 1.23],
        [0.001, 1.2345, 1.234],
        [0.025, 1.2254, 1.225],
        [1, 2.4, 2]
    ]) {
        assert.equal(roundSliderValue(value, step), expected);
    }
    for (const [step, value] of [[0.1, 1.2], [0.01, 1.23], [0.001, 1.234], [0.025, 1.225], [1, 2]]) {
        const snapped = Math.round(value / step) * step;
        assert.equal(roundSliderValue(snapped, step), value);
    }
});

test("slider values are limited to three decimal places", () => {
    for (const step of [0.0001, 1e-7, 2.5e-7]) {
        assert.equal(roundSliderValue(3.0912345, step), 3.091);
    }
});

test("invalid steps use the default precision", () => {
    for (const step of [undefined, NaN, Infinity, 0, -0.01]) {
        assert.equal(roundSliderValue(1.24, step), 1.2);
        assert.equal(roundSliderValue(1.26, step), 1.3);
    }
});
