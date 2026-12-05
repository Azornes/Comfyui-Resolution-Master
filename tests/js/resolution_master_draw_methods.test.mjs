import assert from "node:assert/strict";
import test from "node:test";

import { drawingMethods } from "../../js/drawing/resolution_master_draw_methods.js";

test("manual slider actions preserve help and menu without duplicating the host title",()=>{
    const labels=[];
    const c={node:{size:[600,145]},controls:{},getManualContentStartY:()=>2};
    const ctx={save(){},restore(){},beginPath(){},roundRect(){},fill(){},stroke(){},fillText(label){labels.push(label);}};
    drawingMethods.drawSliderModeActions.call(c,ctx);
    assert.deepEqual(labels,["⋮","?"]);
    assert.deepEqual(Object.keys(c.controls),["menuBtn","compactHelpBtn"]);
});

test("ZImageTurbo calculation info describes active preset matching", () => {
    const context = {
        node: { properties: { selectedCategory: "ZImageTurbo" } }
    };

    assert.equal(
        drawingMethods.getCalcInfoMessage.call(context),
        "💡 ZImageTurbo Mode: Uses the closest active preset size while preserving orientation. Built-in presets use official resolutions."
    );
});

