import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";
import { calculateScaleFactor, calculateOutputDimensions, formatScaleFactor, formatScalingValue } from "../../js/scaling/scaling_math.js";
import { normalizeCalculationDimension } from "../../js/calculations/calculation_settings.js";
import { calculationMethods } from "../../js/calculations/resolution_master_calculation_methods.js";
import { autoDetectMethods } from "../../js/auto_detect/auto_detect_methods.js";

test("all output modes derive estimates from the selected factor and the current base", () => {
    const props = {upscaleValue:0.5,targetResolution:1080,targetMegapixels:4};
    assert.equal(calculateScaleFactor(1024,1024,props,"manual"),0.5);
    assert.deepEqual(calculateOutputDimensions(1024,1024,0.5),{width:512,height:512});
    assert.equal(calculateScaleFactor(1024,1024,props,"resolution"),1.40625);
    assert.deepEqual(calculateOutputDimensions(1024,1024,1.40625),{width:1440,height:1440});
    assert.equal(calculateScaleFactor(1000,1000,props,"megapixels"),2);
    assert.deepEqual(calculateOutputDimensions(1000,1000,2),{width:2000,height:2000});
    for (const [width,height] of [[1920,1080],[1080,1920],[1024,768]]) {
        const preset=calculateScaleFactor(width,height,props,"resolution");
        const equivalentMP=calculateScaleFactor(width,height,{...props,targetMegapixels:2.0736},"megapixels");
        assert.ok(Math.abs(preset-equivalentMP)<1e-12);
    }
    assert.equal(calculateOutputDimensions(1000,600,0),null);
    assert.deepEqual(calculateOutputDimensions(65,67,0.5),{width:32,height:34});
    assert.equal(formatScaleFactor(1.40625),"1.41×");
    assert.equal(formatScaleFactor(0),"0.00×");
    assert.equal(formatScaleFactor(.001),"0.00100×");
    assert.equal(formatScaleFactor(.014),"0.0140×");
    assert.equal(formatScaleFactor(.014,true),"0.014×");
    assert.equal(formatScalingValue(.004," MP"),"0.004 MP");
    assert.equal(formatScalingValue(.123456,"×"),"0.123456×");
    assert.equal(formatScalingValue(2," MP"),"2.00 MP");
    assert.equal(formatScalingValue(1e-8," MP"),"1e-8 MP");
    assert.equal(formatScalingValue(NaN," MP"),"—");
});

test("output preview ignores resize constraints while payload and saved widgets retain them", () => {
    const context = Object.assign({},calculationMethods,{
        node: { properties: {rescaleMode:"manual",upscaleValue:0.5,preserveScalingRatio:true,preserveScalingSnap:true,snapValue:64} },
        widthWidget: { value: 1920 }, heightWidget: { value: 1080 },
        backendFallbackWidgets: { preserveScalingSnap: { value: false } },
        getCategoryPresetsJSON() { return "{}"; },
        setBackendFallbackWidgetValue: autoDetectMethods.setBackendFallbackWidgetValue
    });
    context.updateRescaleValue();
    assert.deepEqual(context.calculateScalingPreview(),{width:960,height:540});
    assert.equal(context.node.properties.rescaleValue,.5);
    assert.equal(context.buildCalculationPayload("auto_resize").preserve_scaling_snap,true);
    assert.equal(context.buildCalculationPayload("auto_resize").preserve_scaling_ratio,true);
    autoDetectMethods.syncBackendFallbackWidgets.call(context);
    assert.equal(context.backendFallbackWidgets.preserveScalingSnap.value,true);
    context.node.properties.preserveScalingRatio=false;
    context.node.properties.preserveScalingSnap=false;
    assert.deepEqual(context.calculateScalingPreview(),{width:960,height:540});
    context.widthWidget.value=1280;
    context.updateRescaleValue();
    assert.deepEqual(context.calculateScalingPreview(),{width:640,height:540});
});

test("non-finite restored settings cannot produce non-finite scale or hang ratio reduction", () => {
    // A broken Euclidean loop is synchronous; a test-runner timeout alone cannot stop it.
    const ratioModule = new URL("../../js/canvas/aspect_ratio_math.js", import.meta.url).href;
    const scalingModule = new URL("../../js/scaling/scaling_math.js", import.meta.url).href;
    execFileSync(process.execPath, ["--experimental-default-type=module", "--input-type=module", "-e", `
        import assert from "node:assert/strict";
        import { gcd } from ${JSON.stringify(ratioModule)};
        import { calculateOutputDimensions } from ${JSON.stringify(scalingModule)};
        assert.equal(gcd(Infinity, 64), 1);
        assert.deepEqual(calculateOutputDimensions(Infinity, 64, 1), {width: 1, height: 64});
    `], {timeout: 5000});
    assert.equal(calculateOutputDimensions(512, 512, Infinity), null);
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
    assert.equal(calculateOutputDimensions(512,512,1e308),null);
    assert.equal(calculateScaleFactor(1e308,512,{},"resolution"),null);
    assert.equal(calculateOutputDimensions(-1e308,512,1),null);
});

test("dimension normalization and output rounding preserve the safe integer contract", () => {
    for(const [input,expected] of [[512.9,513],["512.9",513],["5.129e2",513],["1024",1024],["1_024",1],["１２８",1],[true,1],[0,1],[Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER]]){
        assert.equal(normalizeCalculationDimension(input),expected);
    }
    for(const input of ["1e308","9007199254740992.0",1e308,-1e308]){
        assert.throws(()=>normalizeCalculationDimension(input),RangeError);
    }
    for(const width of [Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER-2]){
        assert.deepEqual(calculateOutputDimensions(width,1,1),{width,height:1});
    }
});
