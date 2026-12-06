import assert from "node:assert/strict";
import test from "node:test";

globalThis.window = { innerHeight: 800, innerWidth: 600, pageYOffset: 0 };

class MockElement {
    constructor() {
        this.style = {};
        this.children = [];
        this.listeners = {};
        this.parentNode = null;
        this.value = "";
        this.classList = new Set();
        this.classList.remove = name => this.classList.delete(name);
    }
    appendChild(child) {
        this.children.push(child);
        child.parentNode = this;
        return child;
    }
    removeChild(child) {
        const index = this.children.indexOf(child);
        if (index < 0) throw Error("Child not attached");
        this.children.splice(index, 1);
        child.parentNode = null;
    }
    addEventListener(name, handler) {
        (this.listeners[name] ??= []).push(handler);
    }
    dispatch(name, fields = {}) {
        for (const handler of this.listeners[name] ?? []) {
            handler({ stopPropagation() {}, preventDefault() {}, ...fields });
        }
    }
    set innerHTML(value) {
        for (const child of this.children) child.parentNode = null;
        this.children = [];
        this.markup = value;
    }
    get innerHTML() {
        return this.markup ?? (this.textContent ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    }
    querySelectorAll(selector) {
        return this.children.filter(child => "." + child.className === selector);
    }
    getBoundingClientRect() {
        return { top: 100, height: this.className === "resolution-master-searchable-dropdown-items" ? 300 : 400 };
    }
    focus() { this.focused = true; }
    scrollIntoView() {}
}

globalThis.document = {
    createElement: () => new MockElement(),
    body: new MockElement()
};

const { SearchableDropdown } = await import("../../js/components/searchable_dropdown.js");

function openDropdown(t, items, options = {}) {
    const dropdown = new SearchableDropdown();
    t.mock.timers.enable({ apis: ["setTimeout"] });
    t.after(() => dropdown.hide());
    dropdown.show(items, options);
    t.mock.timers.tick(50);
    assert.equal(dropdown.searchInput.focused, true);
    return dropdown;
}

test("visible expand button changes height, labels and persisted preference callback", t => {
    const expandedChanges = [];
    const items = Array.from({ length: 12 }, (_, i) => "Item " + i);
    const dropdown = openDropdown(t, items, {
        event: { clientX: 100, clientY: 200 },
        onExpandedChange: value => expandedChanges.push(value)
    });
    assert.equal(dropdown.expandButton.style.display, "block");
    assert.equal(dropdown.isExpanded, false);
    dropdown.expandButton.dispatch("click");
    assert.equal(dropdown.isExpanded, true);
    assert.equal(dropdown.itemsContainer.style.maxHeight, "336px");
    assert.equal(dropdown.container.style.maxHeight, "436px");
    assert.equal(dropdown.expandButton.textContent, "Show Less");
    dropdown.expandButton.dispatch("click");
    assert.equal(dropdown.isExpanded, false);
    assert.equal(dropdown.itemsContainer.style.maxHeight, `${dropdown.DEFAULT_MAX_HEIGHT}px`);
    assert.equal(dropdown.container.style.maxHeight, "400px");
    assert.equal(dropdown.expandButton.textContent, "Show All");
    assert.deepEqual(expandedChanges, [true, false]);
});

test("overlay closes dropdown and removes both attached elements", t => {
    const dropdown = openDropdown(t, ["Item 1", "Item 2"]);
    assert.equal(dropdown.isActive, true);
    assert.equal(dropdown.expandButton.style.display, "none");
    const { overlay, container } = dropdown;
    assert.deepEqual(document.body.children, [overlay, container]);
    overlay.dispatch("mousedown");
    assert.equal(dropdown.isActive, false);
    assert.equal(dropdown.container, null);
    assert.equal(dropdown.overlay, null);
    assert.equal(container.parentNode, null);
    assert.equal(overlay.parentNode, null);
    assert.deepEqual(document.body.children, []);
});

test("search and keyboard selection reject unmatched input and commit the selected item", t => {
    const selections = [];
    const dropdown = openDropdown(t, ["Alpha", "Beta", "Betamax"], {
        callback: value => selections.push(value)
    });
    const input = dropdown.searchInput;
    input.value = "missing";
    input.dispatch("input");
    input.dispatch("keydown", { key: "Enter" });
    assert.deepEqual(selections, []);
    assert.equal(dropdown.isActive, true);
    input.value = "beta";
    input.dispatch("input");
    assert.equal(dropdown.countIndicator.textContent, "2 of 3 items");
    const items = dropdown.itemsContainer.children;
    assert.equal(items.length, 2);
    assert.match(items[0].innerHTML, /Beta<\/span>/);
    assert.match(items[1].innerHTML, /Beta<\/span>max/);
    input.dispatch("keydown", { key: "ArrowDown" });
    input.dispatch("keydown", { key: "ArrowDown" });
    assert.equal(items[0].classList.has("selected"), false);
    assert.equal(items[1].classList.has("selected"), true);
    input.dispatch("keydown", { key: "Enter" });
    assert.deepEqual(selections, ["Betamax"]);
    assert.equal(dropdown.isActive, false);
    assert.deepEqual(document.body.children, []);
});
