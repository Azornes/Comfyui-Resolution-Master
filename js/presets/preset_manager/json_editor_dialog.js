
import { glyphMarkup, setGlyphLabel } from '../../utils/semantic_glyphs.js';
import { TooltipManager } from './tooltip_manager.js';
import { presetManagerTooltips } from '../../config/resolution_master_tooltips.js';
import { createModuleLogger } from "../../log_system/log_funcs.js";
import { createModalWrapper } from "../../utils/dialog_helper.js";

const log = createModuleLogger('json_editor_dialog');

let scriptLoad = null;

export class JSONEditorDialog {
    constructor(parentDialog) {
        this.parentDialog = parentDialog;
        this.editor = null;
        this.closeSession = null;
    }

    hide() {
        this.closeSession?.();
    }

    async show() {
        if (this.closeSession) return;
        const currentJSON = this.parentDialog.manager.exportToJSON();
        let stopEditorTooltips = () => {};
        let stopFileRead = () => {};
        log.debug('Opening JSON editor dialog', {
            jsonLength: currentJSON.length
        });
        
        const wrapper = createModalWrapper({
            className: 'resolution-master-json-editor-dialog',
            overlayClassName: 'resolution-master-json-editor-overlay',
            clickAwayToClose: false
        });
        const dialog = wrapper.dialog;
        
        const tooltipManager = new TooltipManager({
            delay: 500,
            maxWidth: 300
        });
        
        tooltipManager.registerTooltips(presetManagerTooltips);
        
        const close = () => {
            if (this.closeSession !== close) return;
            this.closeSession = null;
            const editor = this.editor;
            this.editor = null;
            try {
                stopFileRead();
                stopEditorTooltips();
                editor?.destroy();
            } finally {
                tooltipManager.destroy();
                wrapper.close();
            }
        };
        this.closeSession = close;
        try {
            const header = this.createHeader(close);
            dialog.appendChild(header);

            const infoDiv = this.createInfoMessage();
            dialog.appendChild(infoDiv);

            const content = document.createElement('div');
            content.className = 'resolution-master-json-editor-content';

            if (!document.getElementById('jsoneditor-css-link')) {
                const jsoneditorCSS = document.createElement('link');
                jsoneditorCSS.id = 'jsoneditor-css-link';
                jsoneditorCSS.rel = 'stylesheet';
                jsoneditorCSS.href = new URL('../../lib/jsoneditor.min.css', import.meta.url).href;
                document.head.appendChild(jsoneditorCSS);
            }

            // Load the scoped native host theme adapter
            if (!document.getElementById('rm-jsoneditor-native-theme-link')) {
                const jsoneditorDarkTheme = document.createElement('link');
                jsoneditorDarkTheme.id = 'rm-jsoneditor-native-theme-link';
                jsoneditorDarkTheme.rel = 'stylesheet';
                jsoneditorDarkTheme.href = new URL('../../lib/jsoneditor.theme_native.css', import.meta.url).href;
                document.head.appendChild(jsoneditorDarkTheme);
            }

            if (!window.JSONEditor) await this.loadJSONEditorScript();
            if (this.closeSession !== close) return;

            const editorContainer = document.createElement('div');
            editorContainer.id = 'json-editor-container';
            editorContainer.className = 'resolution-master-json-editor-container';

            const validationMsg = document.createElement('div');
            validationMsg.className = 'resolution-master-json-editor-validation';
            validationMsg.style.color = 'var(--success, var(--input-text, #ddd))';
            setGlyphLabel(validationMsg, "success", 'Valid JSON', {after:3});

            const options = {
                mode: 'code',
                modalAnchor: dialog,
                modes: ['code', 'tree', 'form', 'text', 'view', 'preview'],
                enableSort: true,
                enableTransform: true,
                onError: (err) => {
                    validationMsg.style.color = 'var(--destructive, var(--error-text, #f55))';
                    setGlyphLabel(validationMsg, "error", `${err.toString()}`, {after:3});
                },
                onChangeText: (jsonText) => {
                    try {
                        JSON.parse(jsonText);
                        validationMsg.style.color = 'var(--success, var(--input-text, #ddd))';
                        setGlyphLabel(validationMsg, "success", 'Valid JSON', {after:3});
                    } catch (e) {
                        validationMsg.style.color = 'var(--destructive, var(--error-text, #f55))';
                        setGlyphLabel(validationMsg, "error", `${e.message}`, {after:3});
                    }
                }
            };

            this.editor = new window.JSONEditor(editorContainer, options);

            try {
                this.editor.set(JSON.parse(currentJSON));
            } catch (e) {
                log.warn('Stored preset JSON could not be parsed; opening as raw text', e);
                this.editor.setText(currentJSON);
            }

            stopFileRead = this.setupDragAndDrop(editorContainer, validationMsg);
            stopEditorTooltips = this.replaceNativeEditorTooltips(editorContainer, tooltipManager);

            content.appendChild(editorContainer);
            dialog.appendChild(content);
            dialog.appendChild(validationMsg);

            const footer = this.createFooter(validationMsg, close);
            dialog.appendChild(footer);

            const closeBtn = dialog.querySelector('#json-editor-close-btn');
            const cancelBtn = dialog.querySelector('#json-editor-cancel-btn');
            const applyBtn = dialog.querySelector('#json-editor-apply-btn');

            if (closeBtn) tooltipManager.attach(closeBtn);
            if (cancelBtn) tooltipManager.attach(cancelBtn);
            if (applyBtn) tooltipManager.attach(applyBtn);
        } catch (error) {
            if (this.closeSession !== close) return;
            close();
            log.error('Failed to open JSON editor:', error);
            alert('Could not open JSON editor.');
        }
    }

    /**
     * Loads the JSONEditor script dynamically
     * @returns {Promise} Promise that resolves when script is loaded
     */
    loadJSONEditorScript() {
        if (window.JSONEditor) return Promise.resolve();
        if (!scriptLoad) {
            scriptLoad = new Promise((resolve, reject) => {
                const script = document.createElement('script');
                script.src = new URL('../../lib/jsoneditor.min.js', import.meta.url).href;
                const fail = () => {
                    script.remove();
                    reject(new Error('JSONEditor script did not load'));
                };
                script.onload = () => typeof window.JSONEditor === 'function' ? resolve() : fail();
                script.onerror = fail;
                document.head.appendChild(script);
            }).catch(error => {
                scriptLoad = null;
                throw error;
            });
        }
        return scriptLoad;
    }

    /**
     * Routes JSONEditor/Ace title tooltips through the dialog tooltip manager.
     * Ace recreates controls while editing, so new and updated title attributes
     * must be handled continuously to avoid native and managed tooltips overlapping.
     *
     * @param {HTMLElement} container - JSONEditor root element
     * @param {TooltipManager} tooltipManager - Dialog tooltip manager
     * @returns {Function} Cleanup callback
     */
    replaceNativeEditorTooltips(container, tooltipManager) {
        const attachedElements = new WeakSet();

        const replaceTitle = (element) => {
            const tooltipText = element?.getAttribute?.('title');
            if (!tooltipText) return;

            element.dataset.tooltipText = tooltipText;
            element.removeAttribute('title');

            if (!attachedElements.has(element)) {
                tooltipManager.attach(element);
                attachedElements.add(element);
            }
        };

        const replaceTitlesInTree = (root) => {
            replaceTitle(root);
            root?.querySelectorAll?.('[title]').forEach(replaceTitle);
        };

        replaceTitlesInTree(container);

        if (typeof MutationObserver === 'undefined') {
            return () => {};
        }

        const observer = new MutationObserver((mutations) => {
            mutations.forEach((mutation) => {
                if (mutation.type === 'attributes') {
                    replaceTitle(mutation.target);
                    return;
                }

                mutation.addedNodes.forEach(replaceTitlesInTree);
            });
        });

        observer.observe(container, {
            subtree: true,
            childList: true,
            attributes: true,
            attributeFilter: ['title']
        });

        return () => observer.disconnect();
    }

    /**
     * Sets up drag-and-drop functionality for JSON files
     * @param {HTMLElement} container - Container element to attach drag-and-drop
     * @param {HTMLElement} validationMsg - Validation message element
     */
    setupDragAndDrop(container, validationMsg) {
        let activeReader = null;
        const stopRead = () => {
            const reader = activeReader;
            activeReader = null;
            reader?.abort();
        };
        ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
            container.addEventListener(eventName, (e) => {
                e.preventDefault();
                e.stopPropagation();
            }, false);
        });

        ['dragenter', 'dragover'].forEach(eventName => {
            container.addEventListener(eventName, () => {
                container.classList.add('drag-over');
            }, false);
        });

        ['dragleave', 'drop'].forEach(eventName => {
            container.addEventListener(eventName, () => {
                container.classList.remove('drag-over');
            }, false);
        });

        container.addEventListener('drop', (e) => {
            const files = e.dataTransfer.files;
            
            if (files.length === 0) {
                return;
            }

            const file = files[0];
            stopRead();
            
            if (!file.name.endsWith('.json')) {
                log.warn('Rejected non-JSON file in JSON editor drop zone', {
                    fileName: file.name
                });
                validationMsg.style.color = 'var(--destructive, var(--error-text, #f55))';
                setGlyphLabel(validationMsg, "error", 'Please drop a .json file', {after:3});
                return;
            }

            const reader = new FileReader();
            activeReader = reader;
            
            reader.onload = (event) => {
                if (activeReader !== reader) return;
                activeReader = null;
                try {
                    const jsonText = event.target.result;
                    const jsonObject = JSON.parse(jsonText);
                    
                    this.editor.set(jsonObject);
                    
                    validationMsg.style.color = 'var(--success, var(--input-text, #ddd))';
                    log.info('Loaded JSON file into JSON editor', {
                        fileName: file.name,
                        fileSize: file.size
                    });
                    setGlyphLabel(validationMsg, "success", `Loaded: ${file.name}`, {after:3});
                } catch (error) {
                    validationMsg.style.color = 'var(--destructive, var(--error-text, #f55))';
                    log.warn('Invalid JSON file dropped into JSON editor', {
                        fileName: file.name,
                        error: error.message
                    });
                    setGlyphLabel(validationMsg, "error", `Invalid JSON in ${file.name}: ${error.message}`, {after:3});
                }
            };
            
            reader.onerror = () => {
                if (activeReader !== reader) return;
                activeReader = null;
                validationMsg.style.color = 'var(--destructive, var(--error-text, #f55))';
                log.error('Failed to read dropped JSON file', {
                    fileName: file.name
                });
                setGlyphLabel(validationMsg, "error", `Error reading file: ${file.name}`, {after:3});
            };
            
            reader.readAsText(file);
        }, false);
        return stopRead;
    }

    createHeader(onClose) {
        const header = document.createElement('div');
        header.className = 'resolution-master-json-editor-header';
        
        const title = document.createElement('div');
        title.className = 'resolution-master-json-editor-title';
        title.textContent = '{ } JSON Editor';
        
        const closeBtn = document.createElement('button');
        closeBtn.id = 'json-editor-close-btn';
        closeBtn.className = 'resolution-master-json-editor-close-btn';
        closeBtn.textContent = '✕';
        closeBtn.addEventListener('click', onClose);
        
        header.appendChild(title);
        header.appendChild(closeBtn);
        
        return header;
    }

    createInfoMessage() {
        const infoDetails = document.createElement('details');
        infoDetails.className = 'resolution-master-json-editor-info';

        const summary = document.createElement('summary');
        summary.className = 'resolution-master-json-editor-info-summary';
        summary.innerHTML = glyphMarkup("tip", {after:4}) + '<strong>Direct JSON editing</strong>';

        const content = document.createElement('div');
        content.className = 'resolution-master-json-editor-info-content';
        content.innerHTML = `
            Edit the JSON below to modify custom presets and hidden built-in presets.<br>
            You can also drag & drop a .json file onto the editor to load it.<br>
            Changes will replace current configuration when you click "Apply Changes".
        `;

        infoDetails.appendChild(summary);
        infoDetails.appendChild(content);

        return infoDetails;
    }

    createFooter(validationMsg, onClose) {
        const footer = document.createElement('div');
        footer.className = 'resolution-master-json-editor-footer';
        
        const rightBtns = document.createElement('div');
        rightBtns.className = 'resolution-master-json-editor-footer-right';
        
        const cancelBtn = this.createCancelButton(onClose);
        rightBtns.appendChild(cancelBtn);
        
        const applyBtn = this.createApplyButton(validationMsg, onClose);
        rightBtns.appendChild(applyBtn);
        
        footer.appendChild(rightBtns);
        
        return footer;
    }

    createCancelButton(onClose) {
        const cancelBtn = document.createElement('button');
        cancelBtn.id = 'json-editor-cancel-btn';
        cancelBtn.className = 'resolution-master-json-editor-cancel-btn';
        cancelBtn.textContent = 'Cancel';
        cancelBtn.addEventListener('click', onClose);
        
        return cancelBtn;
    }

    createApplyButton(validationMsg, onClose) {
        const applyBtn = document.createElement('button');
        applyBtn.id = 'json-editor-apply-btn';
        applyBtn.className = 'resolution-master-json-editor-apply-btn';
        applyBtn.textContent = 'Apply Changes';
        applyBtn.addEventListener('click', () => {
            try {
                const jsonObject = this.editor.get();
                const jsonString = JSON.stringify(jsonObject, null, 2);
                
                const manager=this.parentDialog.manager;
                if(manager.needsRecovery&&!confirm('Replace the damaged preset document with these repaired contents?'))return;
                const success = manager.importFromJSON(jsonString, false);
                
                if (success) {
                    validationMsg.style.color = 'var(--success, var(--input-text, #ddd))';
                    log.info('JSON editor changes applied');
                    setGlyphLabel(validationMsg, "success", 'Changes applied successfully!', {after:3});
                    
                    onClose();
                    this.parentDialog.renderDialog();
                } else {
                    validationMsg.style.color = 'var(--destructive, var(--error-text, #f55))';
                    log.warn('JSON editor import returned false');
                    setGlyphLabel(validationMsg, "error", 'Failed to apply changes. '+(manager.lastError||'Check console for details.'), {after:3});
                }
            } catch (error) {
                validationMsg.style.color = 'var(--destructive, var(--error-text, #f55))';
                log.warn('Failed to apply JSON editor changes', {
                    error: error.message
                });
                setGlyphLabel(validationMsg, "error", `Invalid JSON: ${error.message}`, {after:3});
            }
        });
        
        return applyBtn;
    }
}
