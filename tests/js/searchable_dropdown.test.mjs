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
    insertBefore(child, before) {
        const index=this.children.indexOf(before);
        this.children.splice(index<0?0:index,0,child);
        child.parentNode=this;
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
    focus() { this.focused = true; this.focusCalls = (this.focusCalls ?? 0) + 1; }
    scrollIntoView() {}
}

globalThis.document = {
    createElement: () => new MockElement(),
    body: new MockElement()
};

const { SearchableDropdown } = await import("../../js/components/searchable_dropdown.js");

function createDropdown(t) {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const dropdown = new SearchableDropdown();
    t.after(() => dropdown.hide());
    return dropdown;
}

function openDropdown(t, items, options = {}) {
    const dropdown = createDropdown(t);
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

function assertClosed(dropdown) {
    assert.equal(dropdown.isActive, false);
    for (const key of ["modalWrapper", "overlay", "container", "searchInput",
        "itemsContainer", "expandButton", "countIndicator", "focusTimer", "expandTimer",
        "callback", "onExpandedChange"]) {
        assert.equal(dropdown[key], null, key + " must be released");
    }
    assert.equal(dropdown.isExpanded, false);
}

test("early close cancels focus and initial expansion for every close path", t => {
    const dropdown = createDropdown(t);
    const items = Array.from({ length: 12 }, (_, i) => "Item " + i);
    for (const close of [
        d => d.overlay.dispatch("mousedown"),
        d => d.searchInput.dispatch("keydown", { key: "Escape" }),
        d => d.hide(),
        d => d.container.children[0].children[1].dispatch("click")
    ]) {
        dropdown.show(items, { title: "Choose", initialExpanded: true,
            onExpandedChange: () => assert.fail("Closing must not persist a preference change") });
        const { searchInput, expandButton, container } = dropdown;
        assert.notEqual(dropdown.expandTimer, null);
        assert.notEqual(dropdown.focusTimer, null);
        close(dropdown);
        dropdown.hide();
        t.mock.timers.tick(100);
        assertClosed(dropdown);
        assert.equal(searchInput.focusCalls, undefined);
        assert.equal(expandButton.textContent, "Show All");
        assert.equal(container.parentNode, null);
        assert.deepEqual(document.body.children, []);
    }
});

test("reopening cancels the previous session without focusing or expanding the new one early", t => {
    const dropdown = createDropdown(t);
    const items = Array.from({ length: 12 }, (_, i) => "Item " + i);
    dropdown.show(items, { initialExpanded: true });
    const oldInput = dropdown.searchInput, oldButton = dropdown.expandButton;
    // Replace before the old zero-delay expansion can run.
    dropdown.show(items);
    t.mock.timers.tick(20);
    const middleInput = dropdown.searchInput;
    dropdown.show(items, { initialExpanded: true });
    const currentInput = dropdown.searchInput;
    t.mock.timers.tick(0);
    assert.equal(oldButton.textContent, "Show All");
    assert.equal(dropdown.expandButton.textContent, "Show Less");
    assert.equal(dropdown.itemsContainer.style.maxHeight, "336px");
    t.mock.timers.tick(30);
    assert.equal(currentInput.focusCalls, undefined, "old 50ms deadline must not focus the new input");
    t.mock.timers.tick(19);
    assert.equal(currentInput.focusCalls, undefined);
    t.mock.timers.tick(1);
    assert.equal(currentInput.focusCalls, 1);
    assert.equal(oldInput.focusCalls, undefined);
    assert.equal(middleInput.focusCalls, undefined);
    assert.equal(dropdown.expandTimer, null);
    assert.equal(dropdown.focusTimer, null);
    dropdown.hide();
    assertClosed(dropdown);
    assert.deepEqual(document.body.children, []);
});

test("normal initial expansion and focus retain their timing and do not persist a preference change", t => {
    const dropdown = createDropdown(t);
    const changes = [];
    dropdown.show(Array.from({ length: 12 }, (_, i) => "Item " + i),
        { initialExpanded: true, onExpandedChange: value => changes.push(value) });
    assert.equal(dropdown.expandButton.textContent, "Show All");
    t.mock.timers.tick(0);
    assert.equal(dropdown.expandButton.textContent, "Show Less");
    assert.equal(dropdown.container.style.maxHeight, "436px");
    assert.equal(dropdown.expandTimer, null);
    t.mock.timers.tick(49);
    assert.equal(dropdown.searchInput.focusCalls, undefined);
    t.mock.timers.tick(1);
    assert.equal(dropdown.searchInput.focusCalls, 1);
    assert.equal(dropdown.focusTimer, null);
    assert.deepEqual(changes, []);
    dropdown.hide();
    dropdown.show(["only"], { initialExpanded: true });
    assert.equal(dropdown.isExpanded, false);
    assert.equal(dropdown.expandButton.style.display, "none");
    assert.equal(dropdown.expandTimer, null);
    t.mock.timers.tick(50);
    assert.equal(dropdown.searchInput.focusCalls, 1);
});

test("closing one dropdown does not cancel the pending work of another instance", t => {
    const first = createDropdown(t);
    const second = new SearchableDropdown();
    t.after(() => second.hide());
    const items = Array.from({ length: 12 }, (_, i) => "Item " + i);
    first.show(items, { initialExpanded: true });
    second.show(items, { initialExpanded: true });
    const firstInput = first.searchInput, firstButton = first.expandButton;
    first.hide();
    t.mock.timers.tick(50);
    assertClosed(first);
    assert.equal(firstInput.focusCalls, undefined);
    assert.equal(firstButton.textContent, "Show All");
    assert.equal(second.isActive, true);
    assert.equal(second.searchInput.focusCalls, 1);
    assert.equal(second.expandButton.textContent, "Show Less");
    assert.deepEqual(document.body.children, [second.overlay, second.container]);
    second.hide();
    assertClosed(second);
    assert.deepEqual(document.body.children, []);
});

test("grouped items search group and dimensions, retain duplicate identities and skip headers in navigation",t=>{
    const chosen=[];
    const dropdown=openDropdown(t,[
        {group:"General",text:"Square · 1024×1024 · 1.05 MP",key:'["General","Square"]',width:1024,height:1024},
        {group:"Custom",text:"Square · 1024×1024 · 1.05 MP",key:'["Custom","Square"]',width:1024,height:1024},
        {text:"Manage presets…",key:"manage"}
    ],{callback:key=>chosen.push(key)});
    dropdown.searchInput.value="custom 1024x1024";
    dropdown.searchInput.dispatch("input");
    assert.equal(dropdown.filteredItems.length,1);
    assert.equal(dropdown.itemsContainer.children[0].textContent,"Custom");
    assert.equal(dropdown.itemsContainer.children[1].className,"resolution-master-searchable-dropdown-item");
    dropdown.searchInput.dispatch("keydown",{key:"ArrowDown"});
    dropdown.searchInput.dispatch("keydown",{key:"Enter"});
    assert.deepEqual(chosen,['["Custom","Square"]']);
});
