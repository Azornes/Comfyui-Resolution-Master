import assert from "node:assert/strict";
import test from "node:test";

import { PresetManagerDialog } from "../../js/presets/preset_manager/preset_manager_dialog.js";
import { loadStylesWhenNeeded } from "../../js/styles/stylesheet_loader.js";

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
    const doc=createDocument(), alerts=[], readers=[], cancelledFrames=[], removedResize=[];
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
    return {doc,alerts,readers,cancelledFrames,removedResize,restore};
}

test("preset dialogs own tooltips, child modals, deferred preview and JSON editor sessions", async t=>{
    const {doc,alerts,readers,cancelledFrames,removedResize,restore}=environment();
    const manager={exportToJSON:()=>"{}",getCustomPresets:()=>({A:{}}),getMergedPresets:()=>({}),rm:{presetCategories:{}}};
    const parent=new PresetManagerDialog(manager);
    const other=new PresetManagerDialog(manager);
    parent.renderDialog=other.renderDialog=()=>{};
    t.after(()=>{try {parent.hide();other.hide();} finally {restore();}});
    assert.equal(doc.body.children.length,0);
    parent.hide();
    assert.equal(doc.body.children.length,0);
    parent.show();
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
        destroy(){this.destroyed=true;}
    };
    scripts[0].onload();
    await Promise.all([first,second]);
    assert.equal(editors,1);
    assert.equal(parent.jsonEditor.editor,null);
    const editor=other.jsonEditor.editor;
    assert.deepEqual(editor.options.modes,["code","tree","form","text","view","preview"]);

    const drop=name=>editor.container.dispatch("drop",{dataTransfer:{files:[{name}]}});
    drop("old.json"); drop("new.json");
    assert.equal(readers[0].aborted,true);
    readers[0].complete({old:true});
    assert.deepEqual(editor.value,{});
    readers[1].complete({new:true});
    assert.deepEqual(editor.value,{new:true});
    drop("pending.json");
    other.hide();
    assert.equal(readers[2].aborted,true);
    readers[2].complete({stale:true});
    assert.deepEqual(editor.value,{new:true});
    assert.equal(editor.destroyed,true);
    assert.equal(doc.body.children.length,0);

    other.show();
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
