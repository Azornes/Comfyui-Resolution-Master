import { createModuleLogger } from "../log_system/log_funcs.js";

const log = createModuleLogger('stylesheet_loader');
const loads = new WeakMap();
const editorLoads = new WeakMap();
const cssFiles = [
    './design-tokens.css',
    './shared-components.css',
    './aspect-ratio-selector.css',
    './preset-manager-dialog.css',
    './searchable-dropdown.css',
    './rename-dialog.css',
    './json-editor-dialog.css',
    './preset-list-view.css',
    './preset-editor-view.css',
    './preset-drag-drop.css'
];

const editorFiles = ['../lib/jsoneditor.min.css', '../lib/jsoneditor.theme_native.css'];

const orderedFiles = [...cssFiles, ...editorFiles];

function loadStyle(doc, file) {
    const href = new URL(file, import.meta.url).href;
    const existing = Array.from(doc.head.querySelectorAll('link[rel="stylesheet"]'))
        .find(link => link.href === href);
    if (existing?.sheet) return Promise.resolve();

    const link = existing ?? doc.createElement('link');
    return new Promise((resolve, reject) => {
        const cleanup = () => {
            link.removeEventListener('load', onLoad);
            link.removeEventListener('error', onError);
        };
        const onLoad = () => { cleanup(); resolve(); };
        const onError = () => {
            cleanup();
            link.remove();
            reject(new Error(`Could not load stylesheet: ${href}`));
        };
        link.addEventListener('load', onLoad);
        link.addEventListener('error', onError);
        if (!existing) {
            link.rel = 'stylesheet';
            link.href = href;
            const later = orderedFiles.slice(orderedFiles.indexOf(file) + 1).map(path => new URL(path, import.meta.url).href);
            const next = Array.from(doc.head.querySelectorAll('link[rel="stylesheet"]'))
                .find(candidate => later.includes(candidate.href));
            doc.head.insertBefore(link, next ?? null);
        }
    });
}

// One readiness promise per document; retain successful links on a retry.
function loadGroup(doc, files, cache) {
    if (cache.has(doc)) return cache.get(doc);
    const ready = Promise.allSettled(files.map(file => loadStyle(doc, file))).then(results => {
        const failure = results.find(result => result.status === 'rejected');
        if (failure) {
            cache.delete(doc);
            throw failure.reason;
        }
        log.info('All CSS files loaded successfully');
    });
    cache.set(doc, ready);
    return ready;
}

export function loadStylesWhenNeeded(doc = document) {
    return loadGroup(doc, cssFiles, loads);
}

export function loadEditorStyles(doc = document) {
    return loadGroup(doc, editorFiles, editorLoads);
}
