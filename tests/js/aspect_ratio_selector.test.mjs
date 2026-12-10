import assert from "node:assert/strict";
import test from "node:test";

class MockElement {
    constructor(tagName) {
        this.tagName = tagName;
        this.style = {};
        this.children = [];
        this.listeners = {};
        this.attributes = {};
    }
    appendChild(child) { this.children.push(child); return child; }
    addEventListener(name, handler) { (this.listeners[name] ??= []).push(handler); }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    getAttribute(name) { return this.attributes[name] ?? null; }
    click() {
        for (const handler of this.listeners.click ?? []) handler({ stopPropagation() {} });
    }
}

globalThis.document = { createElement: tag => new MockElement(tag) };

test("live preset column renders user names as literal text and preserves edit selection", async () => {
    const { PresetAddViewRenderer } = await import("../../js/presets/preset_manager/preset_add_view_renderer.js");
    let renders = 0;
    const parent = {renderDialog(){ renders++; }};
    const renderer = new PresetAddViewRenderer(parent);
    const maliciousName = '<img src="x" onerror="alert(1)">';
    const column = renderer.createRatioColumn("1:1", [{name:maliciousName,width:1024,height:1024,isCustom:true}]);
    const item = column.children[2].children[0];
    const nameDiv = item.children[1];
    assert.equal(item.children[0].getAttribute("aria-label"),"Delete custom preset");
    assert.equal(nameDiv.textContent, maliciousName);
    assert.equal(nameDiv.children.length, 1);
    assert.equal(nameDiv.children[0].tagName, "span");
    assert.match(nameDiv.children[0].innerHTML,/data-rm-glyph="custom"/);
    assert.equal(nameDiv.children[0].className, "resolution-master-aspect-ratio-preset-custom-icon");
    item.click();
    assert.equal(parent.editingPresetName,maliciousName);
    assert.deepEqual(parent.editingPresetData,{name:maliciousName,width:1024,height:1024});
    assert.equal(renders, 1);
});

test("native silhouette has a fixed decorative slot and no invalid geometry", async () => {
    const { AspectRatioUtils } = await import("../../js/presets/aspect_ratio_utils.js");
    const slot = AspectRatioUtils.createAspectRatioSilhouette(16, 9);
    assert.equal(slot.tagName, "span");
    assert.equal(slot.getAttribute("aria-hidden"), "true");
    assert.equal(slot.children.length, 1);
    assert.equal(slot.children[0].tagName, "span");
    assert.equal(slot.children[0].style.width, "16px");
    assert.equal(slot.children[0].style.height, "9px");
    assert.equal(AspectRatioUtils.createAspectRatioSilhouette(0, 9).children.length, 0);
});
