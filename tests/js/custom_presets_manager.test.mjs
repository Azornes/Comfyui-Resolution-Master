import assert from "node:assert/strict";
import test from "node:test";

import { CustomPresetsManager, parsePresetDimension } from "../../js/presets/custom_presets_manager.js";
import { PresetListRenderer } from "../../js/presets/preset_manager/preset_list_renderer.js";
import { presetCategories } from "../../js/presets/preset_categories.js";


function createManager(customPresetsJSON = "") {
    const rm = { node: { properties: { customPresetsJSON } } };
    return { rm, manager: new CustomPresetsManager(rm) };
}

function exportedHiddenPresets(manager) {
    return JSON.parse(manager.exportToJSON()).hiddenBuiltInPresets;
}


test("legacy workflow preset JSON is loaded and migrated on save", () => {
    const legacy = JSON.stringify({
        Portraits: { Tall: { width: 768, height: 1024 } }
    });
    const { rm, manager } = createManager(legacy);

    assert.deepEqual(manager.getCustomPresets(), {
        Portraits: { Tall: { width: 768, height: 1024 } }
    });
    assert.deepEqual(exportedHiddenPresets(manager), {});

    assert.equal(manager.updatePreset("Portraits", "Tall", "Tall", 768, 1024), true);
    const persisted = JSON.parse(rm.node.properties.customPresetsJSON);
    assert.deepEqual(persisted.customPresets, manager.getCustomPresets());
    assert.deepEqual(persisted.hiddenBuiltInPresets, {});
});


test("export and replace-import preserve custom and hidden presets", () => {
    const first = createManager().manager;
    assert.equal(first.addPreset("Custom", "Wide", 1280, 720), true);
    assert.equal(first.toggleBuiltInPresetVisibility("Standard", "1:1 Square"), true);
    const exported = first.exportToJSON();
    assert.deepEqual(JSON.parse(exported), {
        customPresets: { Custom: { Wide: { width: 1280, height: 720 } } },
        hiddenBuiltInPresets: { Standard: ["1:1 Square"] }
    });

    const secondState = createManager();
    assert.equal(secondState.manager.importFromJSON(exported, false), true);

    assert.deepEqual(secondState.manager.getCustomPresets(), first.getCustomPresets());
    assert.deepEqual(exportedHiddenPresets(secondState.manager), exportedHiddenPresets(first));
    assert.deepEqual(
        JSON.parse(secondState.rm.node.properties.customPresetsJSON),
        JSON.parse(exported)
    );
    assert.equal(secondState.manager.addPreset("Custom", "Second", 640, 480), true);
    assert.equal(first.exportToJSON(), exported);
    assert.equal(first.presetExists("Custom", "Second"), false);
    assert.equal(createManager(secondState.rm.node.properties.customPresetsJSON).manager.presetExists("Custom", "Second"), true);
});


test("merge import overrides matching presets and deduplicates hidden names", () => {
    const initial = JSON.stringify({
        customPresets: {
            Standard: { Existing: { width: 512, height: 512 } }
        },
        hiddenBuiltInPresets: { Standard: ["Square"] }
    });
    const { manager } = createManager(initial);
    const incoming = JSON.stringify({
        customPresets: {
            Standard: {
                Existing: { width: 1024, height: 1024 },
                New: { width: 768, height: 512 }
            }
        },
        hiddenBuiltInPresets: { Standard: ["Square", "Portrait"] }
    });

    assert.equal(manager.importFromJSON(incoming, true), true);

    assert.deepEqual(manager.getCustomPresets().Standard, {
        Existing: { width: 1024, height: 1024 },
        New: { width: 768, height: 512 }
    });
    assert.deepEqual(exportedHiddenPresets(manager).Standard, ["Square", "Portrait"]);
});


test("invalid import is rejected atomically", () => {
    const { rm, manager } = createManager();
    manager.addPreset("Safe", "Original", 640, 480);
    const before = rm.node.properties.customPresetsJSON;
    const invalid = JSON.stringify({
        customPresets: {
            Safe: {
                Valid: { width: 800, height: 600 },
                Invalid: { width: "wide", height: 600 }
            }
        }
    });

    assert.equal(manager.importFromJSON(invalid, true), false);
    assert.equal(rm.node.properties.customPresetsJSON, before);
    assert.deepEqual(manager.getCustomPresets(), {
        Safe: { Original: { width: 640, height: 480 } }
    });
    assert.equal(manager.importFromJSON("not-json", true), false);
    assert.equal(manager.importFromJSON("null", true), false);
});


test("reorder and move operations preserve object order in persisted JSON", () => {
    const { rm, manager } = createManager();
    manager.addPreset("Source", "First", 512, 512);
    manager.addPreset("Source", "Second", 768, 512);
    manager.addPreset("Source", "Third", 1024, 512);

    assert.equal(manager.reorderPresets("Source", "Third", 0), true);
    assert.deepEqual(Object.keys(manager.getCustomPresets().Source), ["Third", "First", "Second"]);
    assert.equal(manager.movePreset("Source", "First", "Target", 0), true);

    const persisted = JSON.parse(rm.node.properties.customPresetsJSON);
    assert.deepEqual(Object.keys(persisted.customPresets.Source), ["Third", "Second"]);
    assert.deepEqual(persisted.customPresets.Target, {
        First: { width: 512, height: 512 }
    });
});


test("merged presets mark hidden built-ins and let custom presets override them", () => {
    const { manager } = createManager();
    manager.toggleBuiltInPresetVisibility("Standard", "Square");
    manager.addPreset("Standard", "Wide", 1200, 600);
    manager.addPreset("Standard", "Square", 2048, 2048);
    const builtIns = {
        Standard: {
            Square: { width: 512, height: 512 },
            Wide: { width: 1024, height: 512 },
            Portrait: { width: 512, height: 768 }
        }
    };

    const merged = manager.getMergedPresets(builtIns);

    assert.deepEqual(merged.Standard.Square, {
        width: 2048,
        height: 2048,
        isCustom: true,
        isHidden: false,
        originalCategory: "Standard"
    });
    assert.equal(merged.Standard.Wide.isCustom, true);
    assert.equal(merged.Standard.Portrait.isCustom, false);
    assert.equal(merged.Standard.Portrait.isHidden, false);
});


test("hiding the selected built-in clears selection without changing dimensions", () => {
    const { rm, manager } = createManager();
    Object.assign(rm.node.properties, {
        selectedPresetGroup: "Standard",
        selectedPreset: "Square",
        valueX: 1024,
        valueY: 1024
    });
    let syncCount = 0;
    let canvasUpdateCount = 0;
    rm.syncBackendFallbackWidgets = () => { syncCount += 1; };
    rm.requestCanvasUpdate = () => { canvasUpdateCount += 1; };

    assert.equal(manager.toggleBuiltInPresetVisibility("Standard", "Square"), true);

    assert.equal(rm.node.properties.selectedPreset, null);
    assert.equal(rm.node.properties.valueX, 1024);
    assert.equal(rm.node.properties.valueY, 1024);
    assert.equal(syncCount, 1);
    assert.equal(canvasUpdateCount, 1);
});


test("hiding a built-in keeps an active custom override selected", () => {
    const { rm, manager } = createManager();
    manager.addPreset("Standard", "Square", 2048, 2048);
    Object.assign(rm.node.properties, {
        selectedPresetGroup: "Standard",
        selectedPreset: "Square"
    });

    assert.equal(manager.toggleBuiltInPresetVisibility("Standard", "Square"), true);

    assert.equal(rm.node.properties.selectedPreset, "Square");
});


test("reorderCategories and renameCategory preserve key order in customPresets", () => {
    const { rm, manager } = createManager();
    manager.addPreset("CatA", "P1", 512, 512);
    manager.addPreset("CatB", "P2", 640, 480);
    manager.addPreset("CatC", "P3", 800, 600);

    assert.deepEqual(Object.keys(manager.getCustomPresets()), ["CatA", "CatB", "CatC"]);

    // Reorder CatC to index 0
    assert.equal(manager.reorderCategories("CatC", 0), true);
    assert.deepEqual(Object.keys(manager.getCustomPresets()), ["CatC", "CatA", "CatB"]);

    // Rename CatA to CatA_Renamed in-place
    assert.equal(manager.renameCategory("CatA", "CatA_Renamed"), true);
    assert.deepEqual(Object.keys(manager.getCustomPresets()), ["CatC", "CatA_Renamed", "CatB"]);

    // Update preset P1 in CatA_Renamed in-place
    assert.equal(manager.updatePreset("CatA_Renamed", "P1", "P1_New", 1024, 768), true);
    assert.deepEqual(Object.keys(manager.getCustomPresets()["CatA_Renamed"]), ["P1_New"]);
    assert.deepEqual(manager.getCustomPresets()["CatA_Renamed"]["P1_New"], { width: 1024, height: 768 });

    // Non-existent operations return false
    assert.equal(manager.reorderCategories("NonExistent", 0), false);
    assert.equal(manager.renameCategory("NonExistent", "New"), false);
    assert.equal(manager.updatePreset("CatA_Renamed", "NonExistent", "New", 100, 100), false);
});


test("rejects prototype-sensitive keys at every preset mutation boundary", () => {
    const {rm,manager}=createManager();
    const other=createManager().manager;
    assert.equal(manager.addPreset("Safe","Original",640,480),true);
    const before=rm.node.properties.customPresetsJSON;
    const inherited=Object.getOwnPropertyNames(Object.prototype);
    for(const key of [...inherited,"prototype"]){
        assert.equal(manager.addPreset(key,"Probe",512,512),false);
        assert.equal(manager.addPreset("Safe",key,512,512),false);
        assert.equal(manager.renameCategory("Safe",key),false);
        assert.equal(manager.updatePreset("Safe","Original",key,640,480),false);
        assert.equal(manager.movePreset("Safe","Original",key),false);
        assert.equal(manager.duplicatePreset("Safe","Original",key,"Copy",{}),false);
        assert.equal(manager.toggleBuiltInPresetVisibility(key,"Probe"),false);
        assert.equal(manager.categoryExists(key),false);
        const hostile=JSON.stringify({customPresets:{[key]:{NMRPrototypeProbe:{width:512,height:512}}}});
        assert.equal(manager.importFromJSON(hostile,true),false);
        assert.equal(manager.importFromJSON(hostile,false),false);
        assert.equal(createManager(hostile).manager.categoryExists(key),false);
    }
    assert.equal(rm.node.properties.customPresetsJSON,before);
    assert.deepEqual(manager.getCustomPresets(),{Safe:{Original:{width:640,height:480}}});
    assert.deepEqual(other.getCustomPresets(),{});
    assert.deepEqual(Object.getOwnPropertyNames(Object.prototype),inherited);
    assert.equal(Object.hasOwn(Object.prototype,"NMRPrototypeProbe"),false);
});

test("validates entire import including visibility before mutating live or persisted data",()=>{
    const {rm,manager}=createManager();
    manager.addPreset("Safe","Original",640,480);
    const before=manager.exportToJSON(),persisted=rm.node.properties.customPresetsJSON;
    for(const invalid of [
        {customPresets:{Safe:{Valid:{width:512,height:512}}},hiddenBuiltInPresets:{Standard:"bad"}},
        {customPresets:{Safe:{Valid:{width:512,height:512}}},hiddenBuiltInPresets:{Standard:[null]}},
        {customPresets:{Safe:{Invalid:{width:-1,height:512}}}},
        {customPresets:{Safe:{Invalid:{width:1.5,height:512}}}},
        {customPresets:{Safe:[]}}, {customPresets:null}, []
    ]){
        for(const merge of [true,false]){
            assert.equal(manager.importFromJSON(JSON.stringify(invalid),merge),false);
            assert.equal(manager.exportToJSON(),before);
            assert.equal(rm.node.properties.customPresetsJSON,persisted);
        }
    }
    assert.equal(manager.addPreset("Safe","Invalid",Infinity,512),false);
    assert.equal(manager.updatePreset("Safe","Original","Original",0,512),false);
    assert.equal(manager.exportToJSON(),before);
    assert.equal(manager.importFromJSON(JSON.stringify({customPresets:{Safe:{Original:{width:800,height:600}}}}),true),true);
    assert.deepEqual(createManager(rm.node.properties.customPresetsJSON).manager.getCustomPresets(),{Safe:{Original:{width:800,height:600}}});
});

test("damaged legacy and wrapped documents remain exportable and read-only until explicit repair",()=>{
    for(const raw of ['{"Safe":{"Good":{"width":640,"height":480},"Bad":{"width":0,"height":480}}}', '{"customPresets":{"Safe":{"Good":{"width":640,"height":480}}},"hiddenBuiltInPresets":{"Standard":false}}','{broken']){
        const {rm,manager}=createManager(raw);
        assert.equal(manager.needsRecovery,true);
        assert.equal(manager.exportToJSON(),raw);
        assert.equal(manager.updatePreset("Safe","Good","Good",640,480),false);
        assert.equal(manager.addPreset("Safe","New",512,512),false);
        assert.equal(manager.deletePresets([["Safe","Good"]]),false);
        assert.equal(manager.importFromJSON('{"Safe":{"New":{"width":512,"height":512}}}',true),false);
        assert.equal(manager.importFromJSON('{}broken',false),false);
        assert.equal(rm.node.properties.customPresetsJSON,raw);
        assert.equal(manager.exportToJSON(),raw);
        assert.equal(manager.importFromJSON('{"Safe":{"Good":{"width":640,"height":480}}}',false),true);
        assert.equal(manager.needsRecovery,false);
        assert.equal(createManager(rm.node.properties.customPresetsJSON).manager.presetExists("Safe","Good"),true);
    }
});
test("failed persistence leaves live data, selection, and persisted JSON unchanged",()=>{
    const {rm,manager}=createManager();
    manager.addPreset("Safe","Original",640,480);
    manager.addPreset("Safe","Second",800,600);
    const before=manager.exportToJSON(),raw=rm.node.properties.customPresetsJSON;
    rm.node.properties.selectedPresetGroup="Standard";rm.node.properties.selectedPreset="Square";
    Object.defineProperty(rm.node.properties,"customPresetsJSON",{get:()=>raw,set:()=>{throw Error("write denied");}});
    const edits=[
        ()=>manager.addPreset("Safe","New",512,512),
        ()=>manager.updatePreset("Safe","Original","New",512,512),
        ()=>manager.deletePreset("Safe","Original"),
        ()=>manager.deletePresets([["Safe","Original"],["Safe","Second"]]),
        ()=>manager.renameCategory("Safe","New"),
        ()=>manager.reorderPresets("Safe","Second",0),
        ()=>manager.movePreset("Safe","Original","New"),
        ()=>manager.duplicatePreset("Safe","Original","Safe","Copy",{},0),
        ()=>manager.importFromJSON("{}",false),
        ()=>manager.toggleBuiltInPresetVisibility("Standard","Square")
    ];
    for(const edit of edits){
        assert.equal(edit(),false);assert.match(manager.lastError,/save/);
        assert.equal(manager.exportToJSON(),before);
        assert.equal(rm.node.properties.customPresetsJSON,raw);
        assert.equal(rm.node.properties.selectedPreset,"Square");
    }
});
test("dimension parser rejects coercion and fractional input",()=>{
    for(const v of ["512.9",512.9,true,[],null,"1e3","0x200","",Infinity,0,-1])assert.equal(parsePresetDimension(v),null);
    assert.equal(parsePresetDimension(" 512 "),512);
    assert.equal(parsePresetDimension(512),512);
    const {manager}=createManager();assert.equal(manager.addPreset("Safe","Bad","512.9",480),false);
});
test("clone insertion and bulk deletion commit as a single transaction",()=>{
    const {rm,manager}=createManager();
    manager.addPreset("Safe","A",640,480);manager.addPreset("Safe","B",800,600);
    assert.equal(manager.duplicatePreset("Safe","A","Safe","Copy",{},1),true);
    assert.deepEqual(Object.keys(manager.getCustomPresets().Safe),["A","Copy","B"]);
    const before=rm.node.properties.customPresetsJSON;
    assert.equal(manager.deletePresets([["Safe","A"],["Safe","Missing"]]),false);
    assert.equal(rm.node.properties.customPresetsJSON,before);
    assert.equal(manager.deletePresets([["Safe","A"],["Safe","B"]]),true);
    assert.deepEqual(Object.keys(manager.getCustomPresets().Safe),["Copy"]);
});

test("bulk deletion of all custom presets preserves hidden built-ins and can be restored",()=>{
    const {rm,manager}=createManager();
    assert.equal(manager.addPreset("Safe","A",640,480),true);
    assert.equal(manager.addPreset("Other","B",800,600),true);
    assert.equal(manager.toggleBuiltInPresetVisibility("Standard","Square"),true);
    const backup=manager.exportToJSON();
    assert.equal(manager.deletePresets([["Safe","A"],["Other","B"]]),true);
    assert.deepEqual(manager.getCustomPresets(),{});
    assert.deepEqual(JSON.parse(rm.node.properties.customPresetsJSON),{customPresets:{},hiddenBuiltInPresets:{Standard:["Square"]}});
    assert.equal(createManager(rm.node.properties.customPresetsJSON).manager.isBuiltInPresetHidden("Standard","Square"),true);
    assert.equal(manager.importFromJSON(backup,false),true);
    assert.equal(manager.exportToJSON(),backup);
    assert.deepEqual(JSON.parse(rm.node.properties.customPresetsJSON),JSON.parse(backup));
});

test("category drop slots preserve the visible before/after ordering and commit only changes", () => {
    for (const [category, slot, expected, writes] of [
        ["A", 2, ["B", "A", "C", "D"], 1],
        ["A", 4, ["B", "C", "D", "A"], 1],
        ["D", 1, ["A", "D", "B", "C"], 1],
        ["C", 0, ["C", "A", "B", "D"], 1],
        ["B", 2, ["A", "B", "C", "D"], 0],
        ["B", 1, ["A", "B", "C", "D"], 0],
        ["missing", 0, ["A", "B", "C", "D"], 0]
    ]) {
        const { manager, rm } = createManager(JSON.stringify(Object.fromEntries(
            ["A","B","C","D"].map(key => [key,{Preset:{width:640,height:480}}])
        )));
        let persisted = rm.node.properties.customPresetsJSON, count = 0, renders = 0;
        Object.defineProperty(rm.node.properties,"customPresetsJSON", {
            get: () => persisted, set: value => { persisted = value; count++; }
        });
        const dialog = { manager, draggedCategoryName:category, renderDialog:() => renders++ };
        new PresetListRenderer(dialog).dropCategoryAt(slot);
        assert.deepEqual(Object.keys(manager.getCustomPresets()), expected);
        assert.deepEqual(Object.keys(createManager(persisted).manager.getCustomPresets()), expected);
        assert.equal(count, writes);
        assert.equal(renders, writes);
        assert.equal(dialog.draggedCategoryName, null);
    }
});

test("rejected category drop retains persisted order and reports storage failure", () => {
    const { manager, rm } = createManager('{"A":{"P":{"width":640,"height":480}},"B":{"P":{"width":640,"height":480}}}');
    const raw = rm.node.properties.customPresetsJSON;
    Object.defineProperty(rm.node.properties,"customPresetsJSON", {
        get: () => raw, set: () => { throw Error("write denied"); }
    });
    let renders = 0, message = null;
    const previousAlert = globalThis.alert;
    globalThis.alert = value => { message = value; };
    try {
        const dialog = { manager, draggedCategoryName:"A", renderDialog:() => renders++ };
        new PresetListRenderer(dialog).dropCategoryAt(2);
        assert.deepEqual(Object.keys(manager.getCustomPresets()), ["A","B"]);
        assert.equal(rm.node.properties.customPresetsJSON, raw);
        assert.equal(renders, 0);
        assert.equal(message, "Could not save preset data.");
        assert.equal(dialog.draggedCategoryName, null);
    } finally {
        if (previousAlert === undefined) delete globalThis.alert;
        else globalThis.alert = previousAlert;
    }
});

test("retired built-ins leave custom overrides intact and surviving built-ins retain visibility", () => {
    const saved = JSON.stringify({customPresets: {SDXL: {
        "4:5 Portrait": {width: 915, height: 1144}, "Custom": {width: 800, height: 1200}}},
        hiddenBuiltInPresets: {SDXL: ["3:2 Landscape"], "Social Media": ["Instagram Portrait"]}});
    const {rm, manager} = createManager(saved);
    const merged = manager.getMergedPresets(presetCategories);
    assert.equal(merged.SDXL["4:5 Portrait"].isCustom, true);
    assert.deepEqual([merged.SDXL["4:5 Portrait"].width, merged.SDXL["4:5 Portrait"].height], [915, 1144]);
    assert.equal(merged.SDXL["3:2 Landscape"], undefined);
    assert.equal(merged["Social Media"]["Instagram Portrait"].isHidden, true);
    assert.deepEqual(Object.keys(manager.getCustomPresets().SDXL), ["4:5 Portrait", "Custom"]);
    assert.equal(rm.node.properties.customPresetsJSON, saved);
});
