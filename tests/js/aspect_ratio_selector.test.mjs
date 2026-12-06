import assert from "node:assert/strict";
import test from "node:test";

globalThis.window = {
    innerHeight: 800,
    innerWidth: 600,
    addEventListener: () => {},
    removeEventListener: () => {}
};

class MockElement {
    constructor(tagName) {
        this.tagName = tagName;
        this.style = {};
        this.children = [];
        this.listeners = {};
        this.attributes = {};
        this.parentNode = null;
        this.value = "";
        this.scrollHeight = 100;
        this.clientHeight = 100;
        this.scrollWidth = 100;
        this.clientWidth = 100;
        this.scrollLeft = 0;
        this.classList = {
            classes: new Set(),
            add: (c) => this.classList.classes.add(c),
            remove: (c) => this.classList.classes.delete(c),
            toggle: (c, force) => {
                if (force ?? !this.classList.classes.has(c)) {
                    this.classList.classes.add(c);
                } else {
                    this.classList.classes.delete(c);
                }
            },
            contains: (c) => this.classList.classes.has(c)
        };
    }
    appendChild(child) {
        this.children.push(child);
        child.parentNode = this;
        return child;
    }
    removeChild(child) {
        const idx = this.children.indexOf(child);
        if (idx !== -1) {
            this.children.splice(idx, 1);
            child.parentNode = null;
        }
        return child;
    }
    addEventListener(name, handler) {
        this.listeners[name] = this.listeners[name] || [];
        this.listeners[name].push(handler);
    }
    removeEventListener(name, handler) {
        const list = this.listeners[name];
        if (list) {
            const idx = list.indexOf(handler);
            if (idx !== -1) list.splice(idx, 1);
        }
    }
    setAttribute(name, val) {
        this.attributes[name] = String(val);
    }
    getAttribute(name) {
        return this.attributes[name] || null;
    }
    getBoundingClientRect() {
        return {
            top: 50,
            left: 50,
            width: 300,
            height: 400
        };
    }
    focus() {}
    select() {}
    querySelector(selector) {
        return this.querySelectorAll(selector)[0] || null;
    }
    querySelectorAll(selector) {
        const results = [];
        const traverse = (el) => {
            if (selector === '[data-preset-item]' && el.getAttribute && el.getAttribute('data-preset-item')) {
                results.push(el);
            }
            for (const child of el.children) {
                traverse(child);
            }
        };
        traverse(this);
        return results;
    }
    click() {
        const handlers = this.listeners['click'] || [];
        const event = { stopPropagation: () => {} };
        for (const h of handlers) h(event);
    }
    mousedown() {
        const handlers = this.listeners['mousedown'] || [];
        const event = { stopPropagation: () => {} };
        for (const h of handlers) h(event);
    }
}

globalThis.document = {
    createElement(tagName) {
        return new MockElement(tagName);
    },
    head: new MockElement('head'),
    body: new MockElement('body')
};

test("live preset column renders user names as literal text and preserves edit selection", async () => {
    const { PresetAddViewRenderer } = await import("../../js/presets/preset_manager/preset_add_view_renderer.js");
    const parent = {renderDialog(){}};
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
