import assert from "node:assert/strict";
import test from "node:test";

import { AspectRatioUtils } from "../../js/presets/aspect_ratio_utils.js";

test("AspectRatioUtils.calculateAspectRatio returns correct rounded strings", () => {
    assert.equal(AspectRatioUtils.calculateAspectRatio(1920, 1080), "16:9");
    assert.equal(AspectRatioUtils.calculateAspectRatio(1024, 1024), "1:1");
    assert.equal(AspectRatioUtils.calculateAspectRatio(1200, 800), "3:2");
    assert.equal(AspectRatioUtils.calculateAspectRatio(1280, 720), "16:9");
    // Common-ratio matching uses an absolute ratio difference of 0.02.
    assert.equal(AspectRatioUtils.calculateAspectRatio(1000, 560), "16:9"); 
});


test("silhouette geometry preserves the nominal ratio for landscape, portrait, square and extremes", () => {
    for (const [w,h] of [[16,9],[9,16],[1,1],[32768,1],[1,32768]]) {
        const fit = AspectRatioUtils.fitSilhouette(w,h);
        assert.equal(Math.max(fit.width,fit.height),16);
        assert.ok(Math.abs((fit.width/fit.height)/(w/h)-1)<1e-12);
        assert.equal(fit.radius,Math.min(2,fit.width/4,fit.height/4));
    }
    for (const [w,h] of [[0,1],[1,0],[-1,1],[NaN,1],[1,Infinity],["16",9]]) {
        assert.equal(AspectRatioUtils.fitSilhouette(w,h),null);
    }
});
