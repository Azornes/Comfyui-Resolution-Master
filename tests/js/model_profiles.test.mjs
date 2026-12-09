import assert from "node:assert/strict";
import test from "node:test";

import {
    getModelInfoMessage,
    getModelInfoFeedback,
    getSerializableModelProfile,
    modelProfiles
} from "../../js/calculations/model_profiles.js";
import { presetCategories } from "../../js/presets/preset_categories.js";

const SUPPORTED_CALCULATION_STRATEGIES = Object.freeze([
    "closest_aspect",
    "closest_preset",
    "flux_like",
    "pixel_range",
    "wan_pixel_range"
]);


test("every built-in preset category has a complete calculation profile", () => {
    assert.deepEqual(
        Object.keys(modelProfiles).sort(),
        Object.keys(presetCategories).sort()
    );

    for (const category of Object.keys(presetCategories)) {
        const profile = getSerializableModelProfile(category);
        assert.ok(profile, `${category} is missing a calculation profile`);
        assert.ok(
            SUPPORTED_CALCULATION_STRATEGIES.includes(profile.strategy),
            `${category} uses unsupported strategy ${profile.strategy}`
        );
        assert.equal(typeof profile.options, "object");
        assert.ok(
            getModelInfoMessage(category, { width: 1024, height: 1024 }),
            `${category} is missing an info message`
        );
    }
});


test("serializable profiles contain only backend calculation data", () => {
    const profile = getSerializableModelProfile("WAN");
    const roundTripped = JSON.parse(JSON.stringify(profile));

    assert.deepEqual(roundTripped, profile);
    assert.deepEqual(Object.keys(profile).sort(), ["options", "strategy"]);
    assert.equal(profile.options.multiple, 16);
});

test("model information is plain text, with semantic warning for unavailable profiles",()=>{
    for(const category of Object.keys(modelProfiles)){
        const result=getModelInfoFeedback(category,{width:1024,height:1024});
        assert.equal(result.role,"tip");
        assert.doesNotMatch(result.message,/\p{Extended_Pictographic}/u);
        assert.equal(result.message,getModelInfoMessage(category,{width:1024,height:1024}));
    }
    assert.equal(getModelInfoFeedback("WAN",{width:512,height:512}).message.includes("480p"),true);
    assert.equal(getModelInfoFeedback("WAN",{width:1024,height:1024}).message.includes("720p"),true);
    assert.deepEqual(getModelInfoFeedback("unknown"),{role:"warning",message:"Calc Mode: Custom calculation not available for this category."});
    assert.equal(getModelInfoFeedback("WAN").role,"warning");
});

test("inherited object keys are not model profiles", () => {
    for (const name of ["constructor", "__proto__", "toString", ["Standard"], null]) {
        assert.equal(getSerializableModelProfile(name), null);
    }
});

test("model built-in presets honor their native or project calculation grids", () => {
    const grids = {"SDXL": 8, "Flux": 32, "Flux.2": 16, "WAN": 16,
        "HiDream Dev": 16, "Qwen-Image": 16, "ZImageTurbo": 16,
        "Krea 2 Turbo": 16, "Krea 2 RAW": 16};
    for (const [category, grid] of Object.entries(grids)) {
        for (const [name, {width, height}] of Object.entries(presetCategories[category])) {
            assert.ok(Number.isInteger(width) && width > 0 && width % grid === 0, category+" / "+name+" width");
            assert.ok(Number.isInteger(height) && height > 0 && height % grid === 0, category+" / "+name+" height");
        }
    }
    for (const [category, name, x, y] of [
        ["SDXL", "4:5 Portrait", 4, 5], ["SDXL", "3:2 Landscape", 3, 2],
        ["Flux", "9:21 Portrait", 9, 21],
        ["WAN", "2:3 Portrait", 2, 3], ["WAN", "9:21 Portrait", 9, 21],
        ["WAN", "3:2 Landscape", 3, 2]
    ]) {
        const {width, height} = presetCategories[category][name];
        assert.equal(width*y, height*x, category+" / "+name);
    }
});
