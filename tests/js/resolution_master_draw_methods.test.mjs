import assert from "node:assert/strict";
import test from "node:test";

import { nodeLifecycleMethods } from "../../js/node/resolution_master_node_lifecycle.js";


test("ZImageTurbo calculation info describes active preset matching", () => {
    const context = {
        node: { properties: { selectedCategory: "ZImageTurbo" } }
    };

    assert.deepEqual(
        nodeLifecycleMethods.getCalcInfo.call(context),
        {role:"tip",message:"ZImageTurbo Mode: Uses the closest active preset size while preserving orientation. Built-in presets use official resolutions."}
    );
});

test("unavailable custom profile returns a semantic warning, not rendering markup",()=>{
    const context={node:{properties:{selectedCategory:"Unlisted custom profile"}}};
    assert.deepEqual(nodeLifecycleMethods.getCalcInfo.call(context),{
        role:"warning",message:"Calc Mode: Custom calculation not available for this category."
    });
});
