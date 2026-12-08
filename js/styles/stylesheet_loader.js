import { createModuleLogger } from "../log_system/log_funcs.js";

const log = createModuleLogger('stylesheet_loader');
const loads = new WeakMap();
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
            doc.head.appendChild(link);
        }
    });
}

// One readiness promise per document; retain successful links on a retry.
export function loadStylesWhenNeeded(doc = document) {
    if (loads.has(doc)) return loads.get(doc);
    const ready = Promise.allSettled(cssFiles.map(file => loadStyle(doc, file))).then(results => {
        const failure = results.find(result => result.status === 'rejected');
        if (failure) {
            loads.delete(doc);
            throw failure.reason;
        }
        log.info('All CSS files loaded successfully');
    });
    loads.set(doc, ready);
    return ready;
}
