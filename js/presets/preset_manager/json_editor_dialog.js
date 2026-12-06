// json_editor_dialog.js - JSON editor using JSONEditor library

import { glyphMarkup, setGlyphLabel } from '../../utils/semantic_glyphs.js';
import { TooltipManager } from './tooltip_manager.js';
import { presetManagerTooltips } from '../../config/resolution_master_tooltips.js';
import { createModuleLogger } from "../../log_system/log_funcs.js";
import { createModalWrapper } from "../../utils/dialog_helper.js";

const log = createModuleLogger('json_editor_dialog');

/**
 * JSON Editor Dialog with JSONEditor library
 */
export class JSONEditorDialog {
    constructor(parentDialog) {
        this.parentDialog = parentDialog;
        this.editor = null;
    }

    /**
     * Shows JSON editor dialog for direct JSON editing
     */
    async show() {
        // Get current JSON
        const currentJSON = this.parentDialog.manager.exportToJSON();
        let stopEditorTooltips = () => {};
        log.debug('Opening JSON editor dialog', {
            jsonLength: currentJSON.length
        });
        
        // Create overlay and dialog container via dialog_helper
        const wrapper = createModalWrapper({
            className: 'resolution-master-json-editor-dialog',
            overlayClassName: 'resolution-master-json-editor-overlay',
            clickAwayToClose: false
        });
        const overlay = wrapper.overlay;
        const dialog = wrapper.dialog;
        
        // Create tooltip manager
        const tooltipManager = new TooltipManager({
            delay: 500,
            maxWidth: 300
        });
        
        // Register tooltips
        tooltipManager.registerTooltips(presetManagerTooltips);
        
        // Header
        const header = this.createHeader(() => {
            // Cleanup editor and tooltips before closing
            if (this.editor) {
                this.editor.destroy();
                this.editor = null;
            }
            stopEditorTooltips();
            tooltipManager.destroy();
            wrapper.close();
        });
        dialog.appendChild(header);
        
        // Info message
        const infoDiv = this.createInfoMessage();
        dialog.appendChild(infoDiv);
        
        // Content area with JSONEditor
        const content = document.createElement('div');
        content.className = 'resolution-master-json-editor-content';
        
        // Load JSONEditor CSS dynamically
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
        
        // Load JSONEditor JS dynamically
        if (!window.JSONEditor) {
            try {
                await this.loadJSONEditorScript();
            } catch (error) {
                log.error('Failed to load JSONEditor script:', error);
                throw error;
            }
        }
        
        // Editor container
        const editorContainer = document.createElement('div');
        editorContainer.id = 'json-editor-container';
        editorContainer.className = 'resolution-master-json-editor-container';
        // Height and width are controlled by CSS flex properties
        
        // Validation message
        const validationMsg = document.createElement('div');
        validationMsg.className = 'resolution-master-json-editor-validation';
        validationMsg.style.color = 'var(--success, var(--input-text, #ddd))';
        setGlyphLabel(validationMsg, "success", 'Valid JSON', {after:3});
        
        // Initialize JSONEditor with full functionality
        const options = {
            mode: 'code',
            modalAnchor: dialog,
            modes: ['code', 'tree', 'form', 'text', 'view', 'preview'], // All available modes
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
        
        this.editor = new JSONEditor(editorContainer, options);
        
        // Set the initial JSON content
        try {
            this.editor.set(JSON.parse(currentJSON));
        } catch (e) {
            // If parsing fails, set as text
            log.warn('Stored preset JSON could not be parsed; opening as raw text', e);
            this.editor.setText(currentJSON);
        }
        
        // Add drag-and-drop functionality for JSON files
        this.setupDragAndDrop(editorContainer, validationMsg);
        stopEditorTooltips = this.replaceNativeEditorTooltips(editorContainer, tooltipManager);
        
        content.appendChild(editorContainer);
        dialog.appendChild(content);
        dialog.appendChild(validationMsg);
        
        // Footer with buttons
        const footer = this.createFooter(validationMsg, () => {
            // Cleanup editor and tooltips before closing
            if (this.editor) {
                this.editor.destroy();
                this.editor = null;
            }
            stopEditorTooltips();
            tooltipManager.destroy();
            wrapper.close();
        });
        dialog.appendChild(footer);
        
        // Attach tooltips to buttons (after adding to DOM)
        const closeBtn = dialog.querySelector('#json-editor-close-btn');
        const cancelBtn = dialog.querySelector('#json-editor-cancel-btn');
        const applyBtn = dialog.querySelector('#json-editor-apply-btn');
        
        if (closeBtn) tooltipManager.attach(closeBtn);
        if (cancelBtn) tooltipManager.attach(cancelBtn);
        if (applyBtn) tooltipManager.attach(applyBtn);
    }

    /**
     * Loads the JSONEditor script dynamically
     * @returns {Promise} Promise that resolves when script is loaded
     */
    loadJSONEditorScript() {
        return new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = new URL('../../lib/jsoneditor.min.js', import.meta.url).href;
            script.onload = resolve;
            script.onerror = reject;
            document.head.appendChild(script);
        });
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
        // Prevent default drag behaviors
        ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
            container.addEventListener(eventName, (e) => {
                e.preventDefault();
                e.stopPropagation();
            }, false);
        });

        // Highlight drop zone when item is dragged over it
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

        // Handle dropped files
        container.addEventListener('drop', (e) => {
            const files = e.dataTransfer.files;
            
            if (files.length === 0) {
                return;
            }

            const file = files[0];
            
            // Check if it's a JSON file
            if (!file.name.endsWith('.json')) {
                log.warn('Rejected non-JSON file in JSON editor drop zone', {
                    fileName: file.name
                });
                validationMsg.style.color = 'var(--destructive, var(--error-text, #f55))';
                setGlyphLabel(validationMsg, "error", 'Please drop a .json file', {after:3});
                return;
            }

            // Read the file
            const reader = new FileReader();
            
            reader.onload = (event) => {
                try {
                    const jsonText = event.target.result;
                    const jsonObject = JSON.parse(jsonText);
                    
                    // Update editor with the new JSON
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
                validationMsg.style.color = 'var(--destructive, var(--error-text, #f55))';
                log.error('Failed to read dropped JSON file', {
                    fileName: file.name
                });
                setGlyphLabel(validationMsg, "error", `Error reading file: ${file.name}`, {after:3});
            };
            
            reader.readAsText(file);
        }, false);
    }

    /**
     * Creates the header with title and close button
     * @param {Function} onClose - Close callback
     * @returns {HTMLElement} Header element
     */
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

    /**
     * Creates the info message
     * @returns {HTMLElement} Info element
     */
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

    /**
     * Creates the footer with action buttons
     * @param {HTMLElement} validationMsg - Validation message element
     * @param {Function} onClose - Close callback
     * @returns {HTMLElement} Footer element
     */
    createFooter(validationMsg, onClose) {
        const footer = document.createElement('div');
        footer.className = 'resolution-master-json-editor-footer';
        
        const rightBtns = document.createElement('div');
        rightBtns.className = 'resolution-master-json-editor-footer-right';
        
        // Cancel button
        const cancelBtn = this.createCancelButton(onClose);
        rightBtns.appendChild(cancelBtn);
        
        // Apply button
        const applyBtn = this.createApplyButton(validationMsg, onClose);
        rightBtns.appendChild(applyBtn);
        
        footer.appendChild(rightBtns);
        
        return footer;
    }

    /**
     * Creates the cancel button
     * @param {Function} onClose - Close callback
     * @returns {HTMLElement} Cancel button
     */
    createCancelButton(onClose) {
        const cancelBtn = document.createElement('button');
        cancelBtn.id = 'json-editor-cancel-btn';
        cancelBtn.className = 'resolution-master-json-editor-cancel-btn';
        cancelBtn.textContent = 'Cancel';
        cancelBtn.addEventListener('click', onClose);
        
        return cancelBtn;
    }

    /**
     * Creates the apply changes button
     * @param {HTMLElement} validationMsg - Validation message element
     * @param {Function} onClose - Close callback
     * @returns {HTMLElement} Apply button
     */
    createApplyButton(validationMsg, onClose) {
        const applyBtn = document.createElement('button');
        applyBtn.id = 'json-editor-apply-btn';
        applyBtn.className = 'resolution-master-json-editor-apply-btn';
        applyBtn.textContent = 'Apply Changes';
        applyBtn.addEventListener('click', () => {
            try {
                // Get JSON from editor
                const jsonObject = this.editor.get();
                const jsonString = JSON.stringify(jsonObject, null, 2);
                
                // Import with replace mode
                const manager=this.parentDialog.manager;
                if(manager.needsRecovery&&!confirm('Replace the damaged preset document with these repaired contents?'))return;
                const success = manager.importFromJSON(jsonString, false);
                
                if (success) {
                    validationMsg.style.color = 'var(--success, var(--input-text, #ddd))';
                    log.info('JSON editor changes applied');
                    setGlyphLabel(validationMsg, "success", 'Changes applied successfully!', {after:3});
                    
                    // Close dialog immediately and refresh main dialog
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
