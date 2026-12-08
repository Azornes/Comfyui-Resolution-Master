import assert from "node:assert/strict";
import test from "node:test";

import { nodeLifecycleMethods } from "../../js/node/resolution_master_node_lifecycle.js";
import { CustomPresetsManager } from "../../js/presets/custom_presets_manager.js";
import { PresetManagerDialog } from "../../js/presets/preset_manager/preset_manager_dialog.js";
import { RenameDialogManager } from "../../js/presets/preset_manager/rename_dialog_manager.js";
import { loadStylesWhenNeeded, loadEditorStyles } from "../../js/styles/stylesheet_loader.js";

class Element {
    constructor(tag) {
        this.tagName = tag;
        this.children = [];
        this.style = {};
        this.dataset = {};
        this.listeners = new Map();
        this.classList = {add(){},remove(){}};
    }
    appendChild(child) { child.parentNode = this; this.children.push(child); return child; }
    insertBefore(child,next) {
        if (!next) return this.appendChild(child);
        child.parentNode=this; this.children.splice(this.children.indexOf(next),0,child); return child;
    }
    removeChild(child) { this.children.splice(this.children.indexOf(child),1); child.parentNode = null; }
    remove() { this.parentNode?.removeChild(this); }
    replaceWith(child) {
        const parent=this.parentNode;
        if(!parent)return;
        // Model Chromium's synchronous blur before removal of a focused input.
        if(this.tagName==="input")this.dispatch("blur");
        if(this.parentNode!==parent)return;
        parent.children[parent.children.indexOf(this)]=child;
        child.parentNode=parent;this.parentNode=null;
    }
    set innerHTML(markup) {
        for (const child of [...this.children]) this.removeChild(child);
        for (const [,tag,id] of markup.matchAll(/<(\w+)[^>]*\bid="([^"]+)"/g)) {
            const child = new Element(tag);
            child.id = id;
            this.appendChild(child);
        }
    }
    addEventListener(name,fn) {
        if (!this.listeners.has(name)) this.listeners.set(name,new Set());
        this.listeners.get(name).add(fn);
    }
    removeEventListener(name,fn) { this.listeners.get(name)?.delete(fn); }
    dispatch(name,extra={}) {
        for (const fn of [...(this.listeners.get(name)??[])]) fn({target:this,preventDefault(){},stopPropagation(){},...extra});
    }
    querySelectorAll(selector) {
        const match = element => selector.startsWith("#") ? element.id===selector.slice(1)
            : selector==='link[rel="stylesheet"]' ? element.tagName==="link"&&element.rel==="stylesheet"
            : selector.startsWith(".") ? (element.className??"").split(" ").includes(selector.slice(1))
            : false;
        return this.children.flatMap(child=>[...(match(child)?[child]:[]),...child.querySelectorAll(selector)]);
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0]??null; }
    contains(child) { return this.children.includes(child)||this.children.some(item=>item.contains(child)); }
    click() { this.dispatch('click'); }
    focus() {}
    select() {}
}

function createDocument() {
    const head=new Element("head"),body=new Element("body");
    return {head,body,createElement:tag=>new Element(tag),createTextNode:()=>new Element("#text"),
        getElementById:id=>head.querySelector("#"+id)??body.querySelector("#"+id)};
}

function environment() {
    const keys=["document","window","FileReader","MutationObserver","alert","cancelAnimationFrame"];
    const previous=new Map(keys.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
    const doc=createDocument(), alerts=[], readers=[], cancelledFrames=[], removedResize=[], inputs=[];
    const create=doc.createElement;
    doc.createElement=tag=>{const el=create(tag);if(tag==='input')inputs.push(el);return el;};
    globalThis.document=doc;
    globalThis.window={removeEventListener:(name,fn)=>removedResize.push([name,fn])};
    globalThis.MutationObserver=undefined;
    globalThis.alert=message=>alerts.push(message);
    globalThis.cancelAnimationFrame=id=>cancelledFrames.push(id);
    globalThis.FileReader=class {
        constructor(){readers.push(this);}
        readAsText(file){this.file=file;}
        abort(){this.aborted=true;}
        complete(value){this.onload?.({target:{result:JSON.stringify(value)}});}
    };
    const restore=()=>{
        for (const [key,descriptor] of previous) {
            if (descriptor) Object.defineProperty(globalThis,key,descriptor);
            else delete globalThis[key];
        }
    };
    return {doc,alerts,readers,cancelledFrames,removedResize,restore,inputs};
}

function completeStyles(doc) {
    for (const link of doc.head.children.filter(e=>e.tagName==="link"&&!e.sheet)) {
        link.sheet={};link.dispatch("load");
    }
}

test("preset dialogs own tooltips, child modals, deferred preview and JSON editor sessions", async t=>{
    const {doc,alerts,readers,cancelledFrames,removedResize,restore}=environment();
    const writes=[];
    const manager={exportToJSON:()=>"{}",getCustomPresets:()=>({A:{}}),getMergedPresets:()=>({}),rm:{presetCategories:{}},importFromJSON:raw=>{writes.push(raw);return true;}};
    const parent=new PresetManagerDialog(manager);
    const other=new PresetManagerDialog(manager);
    parent.renderDialog=other.renderDialog=()=>{};
    t.after(()=>{try {parent.hide();other.hide();} finally {restore();}});
    assert.equal(doc.body.children.length,0);
    parent.hide();
    assert.equal(doc.body.children.length,0);
    parent.show();
    completeStyles(doc);
    assert.equal(doc.body.children.length,3);

    const previousResize=()=>{};
    parent.presetPreviewResizeHandler=previousResize;
    parent.presetPreviewFrame=42;
    parent.presetsGrid=new Element("div");
    parent.selectedCategory="A";
    parent.updatePresetPreview();
    assert.deepEqual(cancelledFrames,[42]);
    assert.deepEqual(removedResize,[["resize",previousResize]]);
    assert.equal(parent.presetPreviewResizeHandler,null);

    const failed=parent.jsonEditor.show();
    completeStyles(doc);
    doc.head.children.find(e=>e.tagName==="script").onerror();
    await failed;
    assert.equal(alerts.length,1);
    assert.equal(parent.jsonEditor.closeSession,null);
    assert.equal(doc.body.children.length,3);

    other.show();
    const first=parent.jsonEditor.show(),second=other.jsonEditor.show();
    const scripts=doc.head.children.filter(e=>e.tagName==="script");
    assert.equal(scripts.length,1);
    parent.hide();
    assert.equal(parent.jsonEditor.closeSession,null);
    assert.equal(doc.body.children.length,6);
    let editors=0;
    window.JSONEditor=class {
        constructor(container,options){this.container=container;this.options=options;editors++;}
        set(value){this.value=value;}
        get(){return this.value;}
        destroy(){this.destroyed=true;}
    };
    scripts[0].onload();
    await Promise.all([first,second]);
    assert.equal(editors,1);
    assert.equal(parent.jsonEditor.editor,null);
    const editor=other.jsonEditor.editor;
    assert.deepEqual(editor.options.modes,["code","tree","form","text","view","preview"]);

    const drop=name=>editor.container.dispatch("drop",{dataTransfer:{files:[{name}]}});
    const apply=doc.body.querySelector("#json-editor-apply-btn");
    drop("old.json"); drop("new.json");
    assert.equal(apply.disabled,true);
    apply.dispatch("click");
    assert.deepEqual(writes,[]);
    assert.equal(readers[0].aborted,true);
    readers[0].complete({old:true});
    assert.deepEqual(editor.value,{});
    readers[1].complete({new:true});
    assert.deepEqual(editor.value,{new:true});
    assert.equal(apply.disabled,false);
    drop("failed.json");
    readers[2].onerror();
    assert.equal(apply.disabled,false);
    assert.deepEqual(editor.value,{new:true});
    drop("pending.json");
    other.hide();
    assert.equal(readers[3].aborted,true);
    readers[3].complete({stale:true});
    apply.dispatch('click');
    assert.deepEqual(writes,[]);
    assert.deepEqual(editor.value,{new:true});
    assert.equal(editor.destroyed,true);
    assert.equal(doc.body.children.length,0);

    other.show();await other.jsonEditor.show();
    const current=other.jsonEditor.editor;
    current.container.dispatch("drop",{dataTransfer:{files:[{name:"accepted.json"}]}});
    const accepted=readers.at(-1);
    accepted.complete({accepted:true});
    const currentApply=doc.body.querySelector("#json-editor-apply-btn");
    assert.equal(currentApply.disabled,false);
    currentApply.dispatch("click");
    assert.deepEqual(writes,[JSON.stringify({accepted:true},null,2)]);
    assert.equal(other.jsonEditor.editor,null);
    other.renameDialogManager.showRenameCategoryDialog("A");
    assert.equal(doc.body.children.length,5);
    other.hide();
    assert.equal(other.renameDialogManager.closeDialog,null);
    assert.equal(doc.body.children.length,0);
});

test("stylesheet readiness is shared per document and failed links can be retried", async()=>{
    const doc=createDocument(),other=createDocument();
    const first=loadStylesWhenNeeded(doc);
    assert.equal(loadStylesWhenNeeded(doc),first);
    assert.equal(doc.head.children.length,10);
    const separate=loadStylesWhenNeeded(other);
    assert.notEqual(separate,first);
    assert.equal(other.head.children.length,10);
    const order=doc.head.children.map(link=>link.href);
    const failed=doc.head.children[2];
    const failUrl=failed.href;
    const complete=link=>{link.sheet={};link.dispatch("load");};
    for (const link of [...doc.head.children]) {
        if(link===failed)link.dispatch("error");else complete(link);
    }
    for (const link of other.head.children) complete(link);
    await assert.rejects(first,/Could not load stylesheet/);
    await separate;
    assert.equal(doc.head.children.length,9);
    const retry=loadStylesWhenNeeded(doc);
    assert.notEqual(retry,first);
    assert.equal(doc.head.children.length,10);
    assert.deepEqual(doc.head.children.map(link=>link.href),order);
    const replacement=doc.head.children.find(link=>link.href===failUrl);
    assert.notEqual(replacement,failed);
    complete(replacement);
    await retry;
    assert.equal(loadStylesWhenNeeded(doc),retry);
    assert.equal(doc.head.children.length,10);
});

test("last first-party CSS retry retains order before already loaded editor styles", async()=>{
    const doc=createDocument();
    const parent=loadStylesWhenNeeded(doc);
    const vendor=loadEditorStyles(doc);
    const order=doc.head.children.map(link=>link.href);
    const failed=doc.head.children[9];
    failed.dispatch("error");completeStyles(doc);
    await assert.rejects(parent,/Could not load stylesheet/);
    await vendor;
    const retry=loadStylesWhenNeeded(doc);
    assert.deepEqual(doc.head.children.map(link=>link.href),order);
    completeStyles(doc);await retry;
    assert.equal(doc.head.children.length,12);
});

test("latest parent import owns persistence; close and late chooser callbacks cannot mutate", async t=>{
    const {doc,inputs,readers,restore}=environment();
    const rm={node:{properties:{customPresetsJSON:'{"C":{"P":{"width":640,"height":480}}}'}}};
    const manager=new CustomPresetsManager(rm), parent=new PresetManagerDialog(manager);
    parent.renderDialog=()=>{};
    t.after(()=>{try{parent.hide();}finally{restore();}});
    parent.show();completeStyles(doc);
    const select=input=>input.dispatch("change",{target:{files:[{name:"preset.json"}]}});
    const payload=width=>({C:{P:{width,height:480}}});
    const width=()=>manager.getCustomPresets().C.P.width;
    parent.importPresets();select(inputs.at(-1));
    parent.importPresets();select(inputs.at(-1));
    assert.equal(readers[0].aborted,true);
    readers[1].complete(payload(1024));readers[0].complete(payload(800));
    assert.equal(width(),1024);
    parent.importPresets();const stale=inputs.at(-1);
    parent.importPresets();select(stale);
    assert.equal(readers.length,2);
    select(inputs.at(-1));readers[2].onerror();
    assert.equal(width(),1024);
    parent.importPresets();select(inputs.at(-1));
    parent.hide();parent.show();
    assert.equal(readers[3].aborted,true);
    readers[3].complete(payload(1280));
    assert.equal(width(),1024);
    assert.equal(parent.importOperation,null);
});

test("dialog reopening retries failed first-party and editor CSS", async t=>{
    const {doc,alerts,restore}=environment();
    const parent=new PresetManagerDialog({exportToJSON:()=>"{}"});
    parent.renderDialog=()=>{};
    t.after(()=>{try{parent.hide();}finally{restore();}});
    parent.show();
    const pending=loadStylesWhenNeeded(doc);
    doc.head.children[0].dispatch("error");completeStyles(doc);
    await assert.rejects(pending,/Could not load stylesheet/);
    await Promise.resolve();await Promise.resolve();
    assert.equal(parent.isActive,false);
    assert.equal(alerts.length,1);
    parent.show();
    assert.equal(parent.container.style.visibility,"hidden");
    completeStyles(doc);await loadStylesWhenNeeded(doc);
    assert.equal(parent.isActive,true);
    assert.equal(parent.container.style.visibility,"");
    window.JSONEditor=class{set(){}destroy(){}};
    const failed=parent.jsonEditor.show();
    const vendor=doc.head.children.find(e=>e.href?.endsWith("jsoneditor.min.css"));
    vendor.dispatch("error");completeStyles(doc);
    await failed;
    assert.equal(parent.jsonEditor.closeSession,null);
    assert.equal(alerts.length,2);
    const retry=parent.jsonEditor.show();completeStyles(doc);await retry;
    assert.ok(parent.jsonEditor.editor);
    const links=doc.head.children.filter(e=>e.tagName==="link");
    assert.equal(links.length,12);
    assert.ok(links.findIndex(e=>e.href.endsWith("jsoneditor.min.css"))<links.findIndex(e=>e.href.endsWith("jsoneditor.theme_native.css")));
});

test("configure cancels a real preset import and separately an old editor without touching another node",async t=>{
    const {doc,inputs,readers,restore}=environment();
    const make=()=>{
        const node={properties:{customPresetsJSON:'{"C":{"Old":{"width":640,"height":480}}}'},widgets:[],inputs:[],outputs:[],size:[600,800]};
        const c=Object.assign({},nodeLifecycleMethods,{node,requestCanvasUpdate(){},stopAutoDetect(){}});
        c.initializeProperties();
        c.customPresetsManager=new CustomPresetsManager(c);
        c.presetManagerDialog=new PresetManagerDialog(c.customPresetsManager);
        c.presetManagerDialog.renderDialog=()=>{};
        c.setupNode();
        return c;
    };
    const a=make(),b=make(),p=a.presetManagerDialog,other=b.presetManagerDialog;
    t.after(()=>{try{p.hide();other.hide();}finally{restore();}});
    p.show();other.show();completeStyles(doc);
    p.importPresets();
    inputs.at(-1).dispatch("change",{target:{files:[{name:"old.json"}]}});
    const oldRead=readers.at(-1);
    const restored=' { "C": { "Restored": {"width":1536,"height":864} } } ';
    const otherRaw=b.node.properties.customPresetsJSON;
    a.node.properties.customPresetsJSON=restored;
    a.node.onConfigure({properties:{...a.node.properties}});
    assert.equal(p.isActive,false);
    assert.equal(oldRead.aborted,true);
    assert.equal(other.isActive,true);
    oldRead.complete({C:{Stale:{width:960,height:480}}});
    assert.equal(a.node.properties.customPresetsJSON,restored);

    p.show();
    window.JSONEditor=class{set(value){this.value=value;}get(){return this.value;}destroy(){this.destroyed=true;}};
    const opening=p.showJSONEditor();completeStyles(doc);await opening;
    const editor=p.jsonEditor.editor;
    const oldApply=doc.body.querySelector("#json-editor-apply-btn");
    const secondRestore=' { "C": { "Restored": {"width":2048,"height":1024} } } ';
    a.node.properties.customPresetsJSON=secondRestore;
    a.node.onConfigure({properties:{...a.node.properties}});
    assert.equal(p.isActive,false);
    assert.equal(editor.destroyed,true);
    assert.equal(other.isActive,true);
    oldApply.dispatch("click");
    assert.equal(a.node.properties.customPresetsJSON,secondRestore);
    assert.equal(a.customPresetsManager.presetExists("C","Restored"),true);
    assert.equal(a.customPresetsManager.presetExists("C","Old"),false);
    assert.equal(a.customPresetsManager.presetExists("C","Stale"),false);
    assert.equal(b.node.properties.customPresetsJSON,otherRaw);
});

test("parent import and replacement editor are mutually exclusive per document", async t=>{
    const {doc,inputs,readers,restore}=environment();
    const make=()=>{
        const rm={node:{properties:{customPresetsJSON:'{"C":{"Old":{"width":640,"height":480}}}'}}};
        const parent=new PresetManagerDialog(new CustomPresetsManager(rm));
        // Retain actual entrypoints and readiness updates; only render the two
        // controls relevant to this race in the simulated document.
        parent.renderDialog=()=>{
            parent.container.innerHTML="";
            for(const id of ["import-btn","edit-json-btn"]){
                const button=doc.createElement("button");button.id=id;parent.container.appendChild(button);
            }
            parent.syncDocumentActions();
        };
        return parent;
    };
    const parent=make(),other=make();
    t.after(()=>{try{parent.hide();other.hide();}finally{restore();}});
    parent.show();other.show();completeStyles(doc);
    window.JSONEditor=class{set(value){this.value=value;}get(){return this.value;}destroy(){}};
    const edit=()=>parent.container.querySelector("#edit-json-btn");
    const select=()=>inputs.at(-1).dispatch("change",{target:{files:[{name:"new.json"}]}});
    const original=parent.manager.exportToJSON();

    parent.importPresets();
    assert.equal(edit().disabled,true);
    await parent.showJSONEditor();
    assert.equal(parent.jsonEditor.closeSession,null);
    inputs.at(-1).dispatch("cancel");
    assert.equal(edit().disabled,false);
    parent.importPresets();select();
    const reader=readers.at(-1);
    await parent.jsonEditor.show();
    assert.equal(parent.jsonEditor.closeSession,null);
    assert.equal(reader.aborted,undefined);
    assert.equal(parent.manager.exportToJSON(),original);
    const otherOpening=other.showJSONEditor();completeStyles(doc);await otherOpening;
    assert.ok(other.jsonEditor.editor);
    other.jsonEditor.hide();
    reader.complete({C:{New:{width:1536,height:864}}});
    assert.equal(edit().disabled,false);
    assert.equal(parent.manager.presetExists("C","New"),true);

    await parent.showJSONEditor();
    assert.equal(parent.container.inert,true);
    assert.equal(parent.container.querySelector("#import-btn").disabled,true);
    assert.deepEqual(parent.jsonEditor.editor.get(),JSON.parse(parent.manager.exportToJSON()));
    const count=inputs.length;
    parent.importPresets();
    assert.equal(inputs.length,count);
    assert.equal(parent.importOperation,null);
    doc.body.querySelector("#json-editor-apply-btn").dispatch("click");
    assert.equal(parent.manager.presetExists("C","New"),true);
    assert.equal(parent.container.inert,false);
    assert.equal(parent.container.querySelector("#import-btn").disabled,false);
    parent.importPresets();select();readers.at(-1).onerror();
    assert.equal(edit().disabled,false);
    assert.equal(parent.manager.presetExists("C","New"),true);
    assert.equal(other.manager.exportToJSON(),original);
});

test("inline rename Escape is terminal before removal-induced blur; Enter and blur still commit", t=>{
    const {doc,alerts,restore}=environment();
    t.after(restore);
    for(const kind of ["preset","category"]){
        for(const action of ["escapeThenEnter","blur","invalidThenEnter","invalidThenEscape"]){
            const initial={customPresets:{A:{P:{width:1024,height:768},Keep:{width:640,height:480}},B:{Other:{width:800,height:600}}},
                hiddenBuiltInPresets:{Standard:["Hidden"]}};
            let raw=JSON.stringify(initial),writes=0,renders=0;
            const rm={node:{properties:{get customPresetsJSON(){return raw;},set customPresetsJSON(value){writes++;raw=value;}}}};
            const manager=new CustomPresetsManager(rm),host=doc.createElement("div");
            const parent={manager,renderDialog(){
                renders++;
                host.children[0]?.dispatch("blur");
                host.innerHTML="";
            }};
            const rename=new RenameDialogManager(parent);
            const original=kind==="preset"?"P":"A";
            const name=doc.createElement("strong");name.textContent=original;host.appendChild(name);
            const start=()=>kind==="preset"?rename.startRenamingPreset(name,"A","P",initial.customPresets.A.P):rename.startRenamingCategory(name,"A");
            const before=raw,exported=manager.exportToJSON(),alertCount=alerts.length;
            start();
            let input=host.children[0],removalBlur=0;
            input.addEventListener("blur",()=>removalBlur++);
            const cancel=()=>{
                input.value="Discarded";input.dispatch("keydown",{key:"Escape"});
                assert.equal(removalBlur,1);
                assert.equal(writes,0);assert.equal(renders,0);
                assert.equal(raw,before);assert.equal(manager.exportToJSON(),exported);
                assert.equal(host.children[0].textContent,original);
                assert.notEqual(host.children[0].tagName,"input");
            };
            if(action==="escapeThenEnter"){
                cancel();
                host.children[0].dispatch("dblclick");
                input=host.children[0];
            }
            if(action.startsWith("invalid")){
                input.value="prototype";input.dispatch("keydown",{key:"Enter"});
                assert.equal(alerts.length,alertCount+1);
                assert.equal(writes,0);assert.equal(raw,before);assert.equal(host.children[0],input);
                if(action==="invalidThenEscape"){cancel();continue;}
            }
            input.value="Renamed";
            if(action==="blur")input.dispatch("blur");
            else input.dispatch("keydown",{key:"Enter"});
            assert.equal(writes,1);assert.equal(renders,1);
            const expected=JSON.parse(before);
            if(kind==="preset")expected.customPresets.A=Object.fromEntries(
                Object.entries(expected.customPresets.A).map(([key,value])=>[key==="P"?"Renamed":key,value]));
            else expected.customPresets=Object.fromEntries(
                Object.entries(expected.customPresets).map(([key,value])=>[key==="A"?"Renamed":key,value]));
            assert.deepEqual(JSON.parse(raw),expected);
            assert.deepEqual(JSON.parse(manager.exportToJSON()),expected);
        }
    }
});
