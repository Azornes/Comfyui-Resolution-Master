import assert from "node:assert/strict";
import test from "node:test";

import {
    getModelInfoMessage,
    getModelInfoFeedback,
    getSerializableModelProfile,
    modelProfiles
} from "../../js/calculations/model_profiles.js";
import { presetCategories } from "../../js/presets/preset_categories.js";


test("the replacement common catalogue has no requirement for a model profile", () => {
    for (const group of Object.keys(presetCategories)) {
        if (group !== "Social Media") assert.equal(getSerializableModelProfile(group), null, group);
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

test("nominal common sizes do not impose an independent model grid", () => {
    assert.equal(presetCategories["Display & Video"]["Full HD"].height, 1080);
    assert.equal(presetCategories["Social Media"]["Instagram Portrait"].height, 1350);
});
