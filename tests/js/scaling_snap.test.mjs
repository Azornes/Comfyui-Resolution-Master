import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";
import { calculateScaleFactor, calculateScaledDimensions } from "../../js/scaling/scaling_math.js";
import { normalizeCalculationDimension } from "../../js/calculations/calculation_settings.js";
import { calculationMethods } from "../../js/calculations/resolution_master_calculation_methods.js";
import { autoDetectMethods } from "../../js/auto_detect/auto_detect_methods.js";

test("snap preview rounds independent dimensions or preserves exact ratio with snap", () => {
    assert.deepEqual(calculateScaledDimensions(1000, 600, 1.23, false, true, 64), { width: 1216, height: 768 });
    assert.deepEqual(calculateScaledDimensions(1920, 1080, 0.5, true, true, 64), { width: 1024, height: 576 });
    for (const [width, height, scale, snap] of [[1080, 1920, 1.3, 32], [1000, 600, 0, 64], [1359, 1472, 1.2, 16]]) {
        const result = calculateScaledDimensions(width, height, scale, true, true, snap);
        assert.equal(result.width % snap, 0);
        assert.equal(result.height % snap, 0);
        assert.equal(result.width * height, result.height * width);
    }
    assert.deepEqual(calculateScaledDimensions(1000, 600, 1.23, false), { width: 1230, height: 738 });
});

test("snap preference reaches previews, calculation payloads and saved backend widgets", () => {
    const context = {
        node: { properties: { preserveScalingRatio: true, preserveScalingSnap: true, snapValue: 64 } },
        widthWidget: { value: 1920 }, heightWidget: { value: 1080 },
        backendFallbackWidgets: { preserveScalingSnap: { value: false } },
        getCategoryPresetsJSON() { return "{}"; },
        setBackendFallbackWidgetValue: autoDetectMethods.setBackendFallbackWidgetValue
    };
    assert.deepEqual(calculationMethods.calculateLocalScaledDimensions.call(context, 0.5), { width: 1024, height: 576 });
    assert.equal(calculationMethods.buildCalculationPayload.call(context, "auto_resize").preserve_scaling_snap, true);
    autoDetectMethods.syncBackendFallbackWidgets.call(context);
    assert.equal(context.backendFallbackWidgets.preserveScalingSnap.value, true);
});

test("preview follows backend ties-to-even without snap and half-up with snap", () => {
    assert.deepEqual(calculateScaledDimensions(65, 67, 0.5, false), { width: 32, height: 34 });
    assert.deepEqual(calculateScaledDimensions(12, 8, 0.625, true), { width: 6, height: 4 });
    assert.deepEqual(calculateScaledDimensions(96, 160, 1, false, true, 64), { width: 128, height: 192 });
    assert.deepEqual(calculateScaledDimensions(1000, 600, 0, false), { width: 1, height: 1 });
});
test("non-finite restored settings cannot produce non-finite scale or hang ratio reduction", () => {
    // A broken Euclidean loop is synchronous; a test-runner timeout alone cannot stop it.
    const ratioModule = new URL("../../js/canvas/aspect_ratio_math.js", import.meta.url).href;
    const scalingModule = new URL("../../js/scaling/scaling_math.js", import.meta.url).href;
    execFileSync(process.execPath, ["--experimental-default-type=module", "--input-type=module", "-e", `
        import assert from "node:assert/strict";
        import { gcd } from ${JSON.stringify(ratioModule)};
        import { calculateScaledDimensions } from ${JSON.stringify(scalingModule)};
        assert.equal(gcd(Infinity, 64), 1);
        assert.deepEqual(calculateScaledDimensions(Infinity, 64, 1, true), {width: 1, height: 64});
    `], {timeout: 5000});
    assert.deepEqual(calculateScaledDimensions(512, 512, Infinity, false), {width: 512, height: 512});
    assert.equal(calculateScaleFactor(512, 512, {upscaleValue: Infinity}, "manual"), 1);
});

test("bounded settings and unsafe results have consistent numeric policy", () => {
    for(const input of [NaN,Infinity,null,"bad",true,[], "0x10"]){
        assert.equal(calculateScaleFactor(512,512,{upscaleValue:input},"manual"),1);
        assert.equal(calculateScaleFactor(512,512,{targetMegapixels:input},"megapixels"),Math.sqrt(2e6/(512*512)));
    }
    assert.equal(calculateScaleFactor(512,512,{upscaleValue:0},"manual"),0);
    assert.equal(calculateScaleFactor(512,512,{upscaleValue:1e308},"manual"),100);
    assert.equal(calculateScaleFactor(512,512,{targetMegapixels:1e308},"megapixels"),Math.sqrt(1e9/(512*512)));
    assert.equal(calculateScaledDimensions(512,512,1e308,false),null);
    assert.equal(calculateScaledDimensions(Number.MAX_SAFE_INTEGER,1,1,true,true,64),null);
    assert.equal(calculateScaleFactor(1e308,512,{},"resolution"),null);
    assert.equal(calculateScaledDimensions(-1e308,512,1,false),null);
});

test("dimension normalization and snap rounding preserve the safe integer contract", () => {
    for(const [input,expected] of [[512.9,513],["512.9",513],["5.129e2",513],["1024",1024],["1_024",1],["１２８",1],[true,1],[0,1],[Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER]]){
        assert.equal(normalizeCalculationDimension(input),expected);
    }
    for(const input of ["1e308","9007199254740992.0",1e308,-1e308]){
        assert.throws(()=>normalizeCalculationDimension(input),RangeError);
    }
    for(const width of [Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER-2]){
        for(const ratio of [false,true]){
            assert.deepEqual(calculateScaledDimensions(width,1,1,ratio,true,1),{width,height:1});
        }
    }
    assert.deepEqual(calculateScaledDimensions(15,10,0.5,true,true,1),{width:9,height:6});
});
