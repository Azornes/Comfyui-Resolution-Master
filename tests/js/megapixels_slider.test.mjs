import assert from "node:assert/strict";
import { test } from "node:test";

import { interactionMethods } from "../../js/interaction/resolution_master_interaction_methods.js";
import { calculationMethods } from "../../js/calculations/resolution_master_calculation_methods.js";
import { autoDetectMethods } from "../../js/auto_detect/auto_detect_methods.js";
import { nodeLifecycleMethods } from "../../js/node/resolution_master_node_lifecycle.js";
import { DEFAULT_NODE_PROPERTIES } from "../../js/node/default_node_properties.js";

function scalingController(properties={}) {
    return Object.assign({}, nodeLifecycleMethods, autoDetectMethods, calculationMethods, interactionMethods, {
        node:{properties:{...DEFAULT_NODE_PROPERTIES, ...properties, selectedCategory:""}, inputs:[]},
        widthWidget:{value:512},heightWidget:{value:512},rescaleValueWidget:{value:1},rescaleModeWidget:{value:"manual"},
        backendFallbackWidgets:{upscaleValue:{value:1},targetMegapixels:{value:2},targetResolution:{value:1080},snapValue:{value:64}},
        requestCanvasUpdate(){}
    });
}

test("snap priority checkbox toggles independently and synchronizes the workflow", () => {
    const calls = [];
    const context = {
        node: { properties: { preserveScalingRatio: true, preserveScalingSnap: false } },
        syncBackendFallbackWidgets() { calls.push("sync"); },
        updateRescaleValue() { calls.push("rescale"); },
        requestCanvasUpdate() { calls.push("canvas"); }
    };
    interactionMethods.handleCheckboxClick.call(context, "preserveScalingSnapCheckbox");
    assert.equal(context.node.properties.preserveScalingSnap, true);
    assert.equal(context.node.properties.preserveScalingRatio, true);
    assert.deepEqual(calls, ["sync", "rescale", "canvas"]);
    interactionMethods.handleCheckboxClick.call(context, "preserveScalingSnapCheckbox");
    assert.equal(context.node.properties.preserveScalingSnap, false);
});

test("dragging the megapixels slider preserves configured precision and notifies consumers", () => {
    for (const [step, target] of [[0.1, 1.2], [0.01, 1.23], [0.001, 1.234], [0.025, 1.225], [0.0001, 3.0912]]) {
        const context = scalingController({rescaleMode:"megapixels",megapixels_slider_min:0.5,megapixels_slider_max:6,megapixels_slider_step:step});
        context.updateSliderValue("megapixelsSlider", (target - 0.5) / 5.5 * 100, 100);
        const expected=Number(target.toFixed(3));
        assert.equal(context.node.properties.targetMegapixels, expected);
        assert.equal(context.backendFallbackWidgets.targetMegapixels.value, expected);
        assert.equal(context.rescaleValueWidget.value, Math.sqrt(expected*1e6/(512*512)));
        context.restoreWidgetState();
        assert.equal(context.node.properties.targetMegapixels, expected);
    }
});

test("manual scaling follows configured precision up to three decimal places", () => {
    for (const [step, target, expected] of [[0.1, 1.2, 1.2], [0.01, 1.23, 1.23], [0.001, 1.234, 1.234], [0.025, 1.225, 1.225], [0.0001, 3.0912, 3.091]]) {
    const context = scalingController({rescaleMode:"manual",scaling_slider_min:0.1,scaling_slider_max:4,scaling_slider_step:step});
    context.updateSliderValue("scaleSlider", (target - 0.1) / 3.9 * 100, 100);
    assert.equal(context.node.properties.upscaleValue, expected);
    assert.equal(context.backendFallbackWidgets.upscaleValue.value, expected);
    assert.equal(context.rescaleValueWidget.value, expected);
    context.restoreWidgetState();
    assert.equal(context.node.properties.upscaleValue, expected);
    }
});

test("resolution dropdown, snap and native property edits commit the same execution settings", () => {
    const c=scalingController({rescaleMode:"resolution"});
    let callback;
    c.resolutions=["720p","1080p"];
    c.searchableDropdown={show(_items,options){callback=options.callback;}};
    c.showDropdownMenu("resolutionDropdown",{});
    callback("720p");
    assert.equal(c.backendFallbackWidgets.targetResolution.value,720);
    assert.equal(c.rescaleValueWidget.value,720*(4/3)/512);
    callback("720garbage");
    assert.equal(c.backendFallbackWidgets.targetResolution.value,720);
    c.showReferenceSnapMenu({});
    callback("128");
    assert.equal(c.backendFallbackWidgets.snapValue.value,128);
    c.node.properties.targetResolution=1440;
    c.handleNativePropertyChange("targetResolution");
    assert.equal(c.backendFallbackWidgets.targetResolution.value,1440);
    c.node.inputs=[{name:"width",type:"INT",link:7}];
    assert.equal(c.commitScalingSetting("upscaleValue",3),false);
    assert.equal(c.backendFallbackWidgets.upscaleValue.value,1);
});
