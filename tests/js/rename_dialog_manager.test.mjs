import assert from "node:assert/strict";
import { mock, test } from "node:test";

const { RenameDialogManager } = await import("../../js/presets/preset_manager/rename_dialog_manager.js");

function createMockElement(tag, text = "") {
    const listeners = {};
    const element = {
        tagName: tag.toUpperCase(),
        textContent: text,
        value: text,
        className: "",
        type: "text",
        focus: mock.fn(),
        select: mock.fn(),
        replaceWith: mock.fn((newElement) => {
            element.replacedWith = newElement;
        }),
        addEventListener: mock.fn((event, handler) => {
            listeners[event] = listeners[event] || [];
            listeners[event].push(handler);
        }),
        dispatchEvent: (event, payload = {}) => {
            const handlers = listeners[event] || [];
            handlers.forEach(h => h({ ...payload, preventDefault: () => {} }));
        }
    };
    return element;
}

function setupTestEnvironment(t) {
    const oldDocument = globalThis.document, oldAlert = globalThis.alert;
    globalThis.document = { createElement: tag => createMockElement(tag) };
    globalThis.alert = mock.fn();
    t.after(() => {
        if (oldDocument === undefined) delete globalThis.document;
        else globalThis.document = oldDocument;
        if (oldAlert === undefined) delete globalThis.alert;
        else globalThis.alert = oldAlert;
    });
}

test("startRenamingCategory renames category and triggers dialog render on Enter", t => {
    setupTestEnvironment(t);
    const renamed = [];
    const renders = [];
    const parentDialog = {
        manager: {
            getCustomPresets: () => ({}),
            renameCategory: (oldName, newName) => {
                renamed.push({ oldName, newName });
                return true;
            }
        },
        renderDialog: () => { renders.push("render"); }
    };
    const manager = new RenameDialogManager(parentDialog);
    const titleElement = createMockElement("div", "OldCategory");

    manager.startRenamingCategory(titleElement, "OldCategory");
    const input = titleElement.replacedWith;
    assert.ok(input);
    assert.equal(input.value, "OldCategory");

    input.value = "NewCategory";
    input.dispatchEvent("keydown", { key: "Enter" });
    input.dispatchEvent("blur");

    assert.deepEqual(renamed, [{ oldName: "OldCategory", newName: "NewCategory" }]);
    assert.deepEqual(renders, ["render"]);
});

test("startRenamingCategory restores element on Escape without renaming", t => {
    setupTestEnvironment(t);
    const renamed = [];
    const parentDialog = {
        manager: {
            getCustomPresets: () => ({}),
            renameCategory: (oldName, newName) => {
                renamed.push({ oldName, newName });
                return true;
            }
        },
        renderDialog: mock.fn()
    };
    const manager = new RenameDialogManager(parentDialog);
    const titleElement = createMockElement("div", "MyCategory");

    manager.startRenamingCategory(titleElement, "MyCategory");
    const input = titleElement.replacedWith;
    input.value = "Changed";
    input.dispatchEvent("keydown", { key: "Escape" });

    assert.equal(renamed.length, 0);
    assert.ok(input.replacedWith);
    assert.equal(input.replacedWith.textContent, "MyCategory");
    assert.equal(parentDialog.renderDialog.mock.callCount(), 0);
});

test("startRenamingPreset renames preset and triggers dialog render on Enter", t => {
    setupTestEnvironment(t);
    const updated = [];
    const renders = [];
    const parentDialog = {
        manager: {
            getCustomPresets: () => ({ Portraits: {} }),
            updatePreset: (category, oldName, newName, width, height) => {
                updated.push({ category, oldName, newName, width, height });
                return true;
            }
        },
        renderDialog: () => { renders.push("render"); }
    };
    const manager = new RenameDialogManager(parentDialog);
    const nameElement = createMockElement("strong", "OldPreset");

    manager.startRenamingPreset(nameElement, "Portraits", "OldPreset", { width: 512, height: 768 });
    const input = nameElement.replacedWith;
    assert.ok(input);
    assert.equal(input.value, "OldPreset");

    input.value = "NewPreset";
    input.dispatchEvent("keydown", { key: "Enter" });
    input.dispatchEvent("blur");

    assert.deepEqual(updated, [{
        category: "Portraits",
        oldName: "OldPreset",
        newName: "NewPreset",
        width: 512,
        height: 768
    }]);
    assert.deepEqual(renders, ["render"]);
});

test("startRenamingPreset restores element on Escape without updating", t => {
    setupTestEnvironment(t);
    const updated = [];
    const parentDialog = {
        manager: {
            getCustomPresets: () => ({ Portraits: {} }),
            updatePreset: (category, oldName, newName, width, height) => {
                updated.push({ category, oldName, newName, width, height });
                return true;
            }
        },
        renderDialog: mock.fn()
    };
    const manager = new RenameDialogManager(parentDialog);
    const nameElement = createMockElement("strong", "MyPreset");

    manager.startRenamingPreset(nameElement, "Portraits", "MyPreset", { width: 512, height: 768 });
    const input = nameElement.replacedWith;
    input.value = "Aborted";
    input.dispatchEvent("keydown", { key: "Escape" });

    assert.equal(updated.length, 0);
    assert.ok(input.replacedWith);
    assert.equal(input.replacedWith.textContent, "MyPreset");
    assert.equal(parentDialog.renderDialog.mock.callCount(), 0);
});

test("inline preset rename rejects duplicate and reserved names, then retries a failed write", t => {
    setupTestEnvironment(t);
    const writes = [];
    const parent = {
        manager: {
            getCustomPresets: () => ({ Portraits: { Existing: {} } }),
            updatePreset(category, oldName, newName, width, height) {
                writes.push([category, oldName, newName, width, height]);
                return writes.length === 2;
            }
        },
        renderDialog: mock.fn()
    };
    const element = createMockElement("strong", "Original");
    new RenameDialogManager(parent).startRenamingPreset(element, "Portraits", "Original", { width: 512, height: 768 });
    const input = element.replacedWith;
    for (const name of ["Existing", "__proto__"]) {
        input.value = name;
        input.dispatchEvent("keydown", { key: "Enter" });
    }
    assert.deepEqual(writes, []);
    assert.equal(globalThis.alert.mock.callCount(), 2);
    input.value = "Renamed";
    input.dispatchEvent("keydown", { key: "Enter" });
    assert.equal(parent.renderDialog.mock.callCount(), 0);
    assert.equal(input.replacedWith, undefined);
    assert.equal(globalThis.alert.mock.callCount(), 3);
    input.dispatchEvent("keydown", { key: "Enter" });
    input.dispatchEvent("blur");
    assert.deepEqual(writes, [
        ["Portraits", "Original", "Renamed", 512, 768],
        ["Portraits", "Original", "Renamed", 512, 768]
    ]);
    assert.equal(parent.renderDialog.mock.callCount(), 1);
});
