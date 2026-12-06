import assert from "node:assert/strict";
import test from "node:test";

// Mock minimal DOM environment
globalThis.window = {
    innerHeight: 800,
    innerWidth: 600,
    pageYOffset: 0
};

class MockElement {
    constructor(tagName) {
        this.tagName = tagName;
        this.style = {};
        this.children = [];
        this.listeners = {};
        this.parentNode = null;
        this.value = "";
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
    getBoundingClientRect() {
        return {
            top: 100,
            left: 50,
            width: 250,
            height: 350
        };
    }
    focus() { this.focused = true; }
    select() {}
    querySelector(selector) {
        return new MockElement('div');
    }
    querySelectorAll(selector) {
        return [];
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

test("SearchableDropdown toggleExpand and applyExpandedState updates maxHeight", async t => {
    const { SearchableDropdown } = await import("../../js/components/searchable_dropdown.js");
    const dropdown = new SearchableDropdown();
    t.mock.timers.enable({ apis: ["setTimeout"] });
    t.after(() => dropdown.hide());
    const mockItems = ["Item A", "Item B", "Item C"];
    const expandedChanges = [];
    
    dropdown.show(mockItems, {
        event: { clientX: 100, clientY: 200 },
        onExpandedChange: value => expandedChanges.push(value)
    });
    t.mock.timers.tick(50);
    assert.equal(dropdown.searchInput.focused, true);
    
    assert.equal(dropdown.isExpanded, false);
    
    // Trigger expand
    dropdown.toggleExpand();
    assert.equal(dropdown.isExpanded, true);
    
    // Check that expanded height styles are applied
    assert.equal(dropdown.itemsContainer.style.maxHeight, "84px");
    assert.equal(dropdown.container.style.maxHeight, "84px");
    assert.equal(dropdown.expandButton.textContent, "Show Less");
    
    // Toggle collapse
    dropdown.toggleExpand();
    assert.equal(dropdown.isExpanded, false);
    assert.equal(dropdown.itemsContainer.style.maxHeight, `${dropdown.DEFAULT_MAX_HEIGHT}px`);
    assert.equal(dropdown.container.style.maxHeight, "400px");
    assert.equal(dropdown.expandButton.textContent, "Show All");
    
    assert.deepEqual(expandedChanges, [true, false]);
});

test("SearchableDropdown mousedown on overlay hides dropdown", async t => {
    const { SearchableDropdown } = await import("../../js/components/searchable_dropdown.js");
    const dropdown = new SearchableDropdown();
    t.mock.timers.enable({ apis: ["setTimeout"] });
    t.after(() => dropdown.hide());
    dropdown.show(["Item 1", "Item 2"], {});
    t.mock.timers.tick(50);

    assert.equal(dropdown.isActive, true);
    assert.ok(dropdown.overlay);
    const { overlay, container } = dropdown;
    assert.deepEqual(document.body.children, [overlay, container]);

    dropdown.overlay.mousedown();
    assert.equal(dropdown.isActive, false);
    assert.equal(dropdown.container, null);
    assert.equal(dropdown.overlay, null);
    assert.equal(container.parentNode, null);
    assert.equal(overlay.parentNode, null);
    assert.deepEqual(document.body.children, []);
});
