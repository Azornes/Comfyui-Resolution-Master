// JSONEditor 10.4.2 (Apache-2.0), upstream c7b52f59e5c1d710e6f36c6af48cfd4ad2e62507.
// Reproduce the local distribution modification without a webpack rebuild:
// git show f5bedcd601d3039883c4efcf7c7ad8a4fae4c0f3 > /tmp/jsoneditor-original.js
// node tools/patch-jsoneditor-lifecycle.mjs /tmp/jsoneditor-original.js js/lib/jsoneditor.min.js
// Only the verified original bundle is accepted. Changes correspond to upstream
// Node.js (node edits/clipboard/selection) and treemode.js (document lifetime,
// validation, navigation, autocomplete and scroll). Each fragment must match once.
// The mode object is reused on setMode; root replacement and destroy cancel the
// current scope, not the editor object's identity. Detached nodes cannot commit.
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const [input,output]=process.argv.slice(2);
if(!input||!output)throw Error("Usage: node tools/patch-jsoneditor-lifecycle.mjs ORIGINAL OUTPUT");
const bytes=readFileSync(input);
const hash=createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
if(hash!=="f5bedcd601d3039883c4efcf7c7ad8a4fae4c0f3")throw Error("Unexpected original JSONEditor Git blob: "+hash);
let source=bytes.toString("utf8");
const edits=[
  [
    " * @version 10.4.2",
    " * Locally modified: tree document lifecycle cancellation (see JSONEditor-NOTICE.txt).\n * @version 10.4.2"
  ],
  [
    "this.validationSequence=0,this.errorNodes=[]",
    "this.validationSequence=0,this._treeTasks=new Set(),this.errorNodes=[]"
  ],
  [
    "clear:function(){this.node&&(this.node.hide(),delete this.node),this.treePath&&this.treePath.reset()},_setRoot:",
    "_deferTree:function(callback,delay){\n  const scope=this._treeTasks;\n  if(!scope)return ()=>{};\n  const cancel=()=>{if(scope.delete(cancel))clearTimeout(timer);};\n  const timer=setTimeout(()=>{\n    scope.delete(cancel);\n    if(this._treeTasks===scope)callback();\n  },delay);\n  scope.add(cancel);\n  return cancel;\n},_debounceTree:function(callback,delay){\n  const editor=this;\n  let cancel;\n  return function(...args){\n    cancel?.();\n    cancel=editor._deferTree(()=>{\n      cancel=undefined;\n      callback.apply(this,args);\n    },delay);\n  };\n},_resetTreeTasks:function(){\n  if(this._treeTasks)for(const cancel of this._treeTasks)cancel();\n  this._treeTasks=this.container?new Set():null;\n  this.stopAutoScroll();\n  delete this.animateTimeout;\n  delete this.animateCallback;\n},clear:function(){this.node&&(this.node.hide(),delete this.node),this._resetTreeTasks(),this.treePath&&this.treePath.reset()},_setRoot:"
  ],
  [
    "this._debouncedOnChangeValue=(0,E.debounce)(this._onChangeValue.bind(this),S.prototype.DEBOUNCE_INTERVAL),this._debouncedOnChangeField=(0,E.debounce)(this._onChangeField.bind(this),S.prototype.DEBOUNCE_INTERVAL)",
    "this._debouncedOnChangeValue=this._lazyTreeChange(this._onChangeValue),this._debouncedOnChangeField=this._lazyTreeChange(this._onChangeField)"
  ],
  [
    "{key:\"getMaxVisibleChilds\",value:function()",
    "{key:\"_belongsToTree\",value:function(){\n  let node=this;\n  while(node.parent){\n    if(!node.parent.childs?.includes(node))return false;\n    node=node.parent;\n  }\n  return node===this.editor?.node&&!!this.editor._treeTasks;\n}},{key:\"_lazyTreeChange\",value:function(callback){\n  // Node also serves as a prototype with no editor during module initialization.\n  // Resolve its owner only when the live node schedules an edit.\n  let debounced;\n  return ()=>{\n    if(this._belongsToTree()){\n      debounced??=this.editor._debounceTree(callback.bind(this),S.prototype.DEBOUNCE_INTERVAL);\n      debounced();\n    }\n  };\n}},{key:\"getMaxVisibleChilds\",value:function()"
  ],
  [
    "{key:\"_onChangeValue\",value:function(){var e,t=this.editor.getDomSelection()",
    "{key:\"_onChangeValue\",value:function(){if(!this._belongsToTree())return;var e,t=this.editor.getDomSelection()"
  ],
  [
    "{key:\"_onChangeField\",value:function(){var e=this.editor.getDomSelection()",
    "{key:\"_onChangeField\",value:function(){if(!this._belongsToTree())return;var e=this.editor.getDomSelection()"
  ],
  [
    "setTimeout(function(){r._getDomValue(),r._updateDomValue()},1)",
    "r.editor._deferTree(function(){if(r._belongsToTree())r._getDomValue(),r._updateDomValue()},1)"
  ],
  [
    "setTimeout(function(){r._getDomField(),r._updateDomField()},1)",
    "r.editor._deferTree(function(){if(r._belongsToTree())r._getDomField(),r._updateDomField()},1)"
  ],
  [
    "this._debouncedValidate=(0,E.debounce)(this._validateAndCatch.bind(this),this.DEBOUNCE_INTERVAL)",
    "this._debouncedValidate=this._debounceTree(this._validateAndCatch.bind(this),this.DEBOUNCE_INTERVAL)"
  ],
  [
    "this._selectionChangedHandler=(0,E.debounce)(e,this.DEBOUNCE_INTERVAL)",
    "this._selectionChangedHandler=this._debounceTree(e,this.DEBOUNCE_INTERVAL)"
  ],
  [
    "return r===o.validationSequence&&(e=[].concat(n,e||[])",
    "return i===o.node&&r===o.validationSequence&&(e=[].concat(n,e||[])"
  ],
  [
    "t=this,setTimeout(function(){t._updateTreePath(i.getNodePath())})",
    "t=this,t._deferTree(function(){if(i._belongsToTree())t._updateTreePath(i.getNodePath())})"
  ],
  [
    "t=this,setTimeout(function(){t.focusTarget!==l&&(0,E.selectContentEditable)(t.focusTarget)},0)",
    "t=this,t._deferTree(function(){t.focusTarget&&t.focusTarget!==l&&(0,E.selectContentEditable)(t.focusTarget)},0)"
  ],
  [
    "clearTimeout(i.animateTimeout),delete i.animateTimeout",
    "i.animateTimeout(),delete i.animateTimeout"
  ],
  [
    "i.animateTimeout=setTimeout(s,50)",
    "i.animateTimeout=i._deferTree(s,50)"
  ],
  [
    "(i=this,setTimeout(function(){var e;!n||!(\"focus\"===i.options.autocomplete.trigger",
    "(i=this,i._deferTree(function(){var e;const scope=i._treeTasks;if(n&&!n._belongsToTree())return;!n||!(\"focus\"===i.options.autocomplete.trigger"
  ],
  [
    "e.then(function(e){null===e?i.autocomplete.hideDropDown()",
    "e.then(function(e){if(i._treeTasks!==scope||!n._belongsToTree())return;null===e?i.autocomplete.hideDropDown()"
  ]
];
for(const [before,after] of edits){
  if(source.split(before).length!==2)throw Error("Unexpected vendor fragment: "+before.slice(0,100));
  source=source.replace(before,after);
}
writeFileSync(output,source);
