import assert from "node:assert/strict";
import test from "node:test";

import { nodeLifecycleMethods } from "../../js/node/resolution_master_node_lifecycle.js";


test("ZImageTurbo calculation info describes active preset matching", () => {
    const context = {
        node: { properties: { selectedCategory: "ZImageTurbo" } }
    };

    assert.equal(
        nodeLifecycleMethods.getCalcInfoMessage.call(context),
        "💡 ZImageTurbo Mode: Uses the closest active preset size while preserving orientation. Built-in presets use official resolutions."
    );
});

