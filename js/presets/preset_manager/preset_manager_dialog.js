import { isPresetKey, parsePresetDimension } from "../custom_presets_manager.js";
import { createModuleLogger } from "../../log_system/log_funcs.js";
import { SearchableDropdown } from "../../components/searchable_dropdown.js";
import { AspectRatioUtils } from "../aspect_ratio_utils.js";
import { setGlyphLabel } from "../../utils/semantic_glyphs.js";
import { presetManagerTooltips } from "../../config/resolution_master_tooltips.js";
import { PresetUIComponents } from './preset_ui_components.js';
import { RenameDialogManager } from './rename_dialog_manager.js';
import { JSONEditorDialog } from './json_editor_dialog.js';
import { PresetListRenderer } from './preset_list_renderer.js';
import { PresetAddViewRenderer } from './preset_add_view_renderer.js';
import { TooltipManager } from './tooltip_manager.js';
import { createModalWrapper } from "../../utils/dialog_helper.js";
import { loadStylesWhenNeeded } from "../../styles/stylesheet_loader.js";

const log = createModuleLogger('preset_manager_dialog');

export class PresetManagerDialog {
    constructor(customPresetsManager) {
        this.manager = customPresetsManager;
        this.currentView = 'list'; // 'list' or 'add'
        
        this.isActive = false;
        this.container = null;
        this.overlay = null;
        
        this.selectedPresetsForDeletion = new Set();
        this.lastClickedPresetKey = null;
        
        this.selectedCategory = null;
        this.editingPresetName = null;
        this.editingPresetData = null;
        this.presetsGrid = null;
        this.presetPreviewContainer = null;
        this.presetPreviewResizeHandler = null;
        this.presetPreviewFrame = null;
        this.horizontalScrollState = { indicator: null }; // Persistent state for horizontal scroll indicator
        
        this.searchableDropdown = new SearchableDropdown();
        
        
        this.renameDialogManager = new RenameDialogManager(this);
        this.jsonEditor = new JSONEditorDialog(this);
        this.listRenderer = new PresetListRenderer(this);
        this.addViewRenderer = new PresetAddViewRenderer(this);
        
        this.tooltipManager = null;
        this.importOperation = null;
    }

    attachTooltips() {
        const selectors = [
            '.resolution-master-preset-manager-footer button[id]',
            '.resolution-master-preset-list-edit-btn',
            '.resolution-master-preset-add-rename-category-btn',
            '.resolution-master-preset-list-delete-btn',
            '.resolution-master-aspect-ratio-preset-action-btn.delete',
            '.resolution-master-aspect-ratio-preset-action-btn.hide',
            '.resolution-master-aspect-ratio-preset-action-btn.unhide',
            '.resolution-master-preset-list-category-header',
            '.resolution-master-preset-list-category-name',
            '.resolution-master-preset-list-edit-category-btn',
            '.resolution-master-preset-list-name',
            '.resolution-master-preset-list-checkbox',
            '#category-select-btn',
            '#quick-add-button',
            '.resolution-master-preset-list-clone-handle'
        ];
        
        selectors.forEach(selector => {
            const elements = this.container.querySelectorAll(selector);
            elements.forEach(el => this.tooltipManager.attach(el));
        });
    }

    show() {
        if (this.isActive) return;

        this.isActive = true;
        this.currentView = 'list';
        this.editingPresetName = null;
        this.editingPresetData = null;
        this.selectedPresetsForDeletion.clear(); // Clear selection when opening dialog
        this.lastClickedPresetKey = null; // Reset last clicked for shift-click

        const wrapper = createModalWrapper({
            className: 'resolution-master-preset-manager-dialog',
            overlayClassName: 'resolution-master-preset-manager-overlay',
            clickAwayToClose: false // Manual overlay click check below
        });
        this.overlay = wrapper.overlay;
        this.container = wrapper.dialog;
        this.closeWrapper = wrapper.close;
        this.tooltipManager = new TooltipManager({ delay: 500, maxWidth: 300 });
        this.tooltipManager.registerTooltips(presetManagerTooltips);

        this.overlay.addEventListener('mousedown', (e) => {
            if (e.target === this.overlay) this.hide();
        });

        this.renderDialog();
        const container = this.container;
        container.style.visibility = 'hidden';
        loadStylesWhenNeeded(container.ownerDocument ?? document).then(() => {
            if (this.container === container) container.style.visibility = '';
        }).catch(error => {
            if (this.container !== container) return;
            this.hide();
            log.error('Could not load preset styles:', error);
            alert('Could not load preset manager styles. Reopen to retry.');
        });
    }

    renderDialog() {
        this.listRenderer.resetPresetDrag();
        this.draggedCategoryName = null;
        this.cancelPreviewUpdate();
        this.presetsGrid = null;
        this.presetPreviewContainer = null;
        this.horizontalScrollState.indicator = null;
        this.container.innerHTML = '';

        const header = document.createElement('div');
        header.className = 'resolution-master-preset-manager-header';

        const title = document.createElement('div');
        title.className = 'resolution-master-preset-manager-title';
        setGlyphLabel(title,"settings"," Custom Presets Manager",{size:24,after:6});

        const closeBtn = document.createElement('button');
        closeBtn.className = 'resolution-master-preset-manager-close-btn';
        closeBtn.textContent = '✕';
        closeBtn.setAttribute('aria-label', 'Close preset manager');
        closeBtn.addEventListener('click', () => this.hide());

        header.appendChild(title);
        header.appendChild(closeBtn);
        this.container.appendChild(header);

        const content = document.createElement('div');
        content.className = 'resolution-master-preset-manager-content';

        if (this.manager.needsRecovery) {
            this.currentView = 'list';
            const notice=document.createElement('p');
            notice.setAttribute('role','alert');
            setGlyphLabel(notice,"warning","Saved presets could not be loaded. The original data is preserved. Export it before repairing it with Edit JSON or explicitly replacing it with a valid file.",{after:4});
            content.appendChild(notice);
        } else if (this.currentView === 'list') {
            this.listRenderer.render(content);
        } else if (this.currentView === 'add') {
            this.addViewRenderer.render(content);
        }

        this.container.appendChild(content);

        this.renderFooter();
        
        this.attachTooltips();
    }

    renderFooter() {
        const footer = document.createElement('div');
        footer.className = 'resolution-master-preset-manager-footer';

        const leftButtons = document.createElement('div');
        leftButtons.className = 'resolution-master-preset-manager-footer-left';

        if (this.currentView === 'list') {
            const addBtn = PresetUIComponents.createFooterButton("Add Preset", 'primary', () => {
                this.currentView = 'add';
                this.editingPresetName = null;
                this.editingPresetData = null;
                this.renderDialog();
            });
            setGlyphLabel(addBtn,"add"," Add Preset",{size:18,after:4});
            addBtn.id = 'add-preset-btn';
            if(!this.manager.needsRecovery)leftButtons.appendChild(addBtn);

            const selectedCount = this.selectedPresetsForDeletion.size;
            const btnText = selectedCount > 0 ? `Delete Selected (${selectedCount})` : 'Delete Selected';
            const deleteSelectedBtn = PresetUIComponents.createFooterButton(btnText, 'secondary', () => {
                this.deleteSelectedPresets();
            });
            setGlyphLabel(deleteSelectedBtn,"delete",btnText,{after:4});
            deleteSelectedBtn.id = 'delete-selected-btn';
            
            if (selectedCount > 0) {
                deleteSelectedBtn.style.background = 'var(--destructive, var(--error-text, #f55))';
                deleteSelectedBtn.style.color = 'var(--foreground, var(--input-text, #ddd))';
                deleteSelectedBtn.style.opacity = '1';
                deleteSelectedBtn.style.borderColor = 'var(--destructive, var(--error-text, #f55))';
            } else {
                deleteSelectedBtn.disabled = true;
                deleteSelectedBtn.style.opacity = '0.5';
                deleteSelectedBtn.style.cursor = 'not-allowed';
            }
            
            deleteSelectedBtn.addEventListener('mouseenter', () => {
                if (selectedCount > 0) {
                    deleteSelectedBtn.style.background = 'var(--destructive, var(--error-text, #f55))';
                    deleteSelectedBtn.style.borderColor = 'var(--destructive, var(--error-text, #f55))';
                }
            });
            deleteSelectedBtn.addEventListener('mouseleave', () => {
                if (selectedCount > 0) {
                    deleteSelectedBtn.style.background = 'var(--destructive, var(--error-text, #f55))';
                    deleteSelectedBtn.style.borderColor = 'var(--destructive, var(--error-text, #f55))';
                }
            });
            
            if(!this.manager.needsRecovery)leftButtons.appendChild(deleteSelectedBtn);

            const importBtn = PresetUIComponents.createFooterButton("Import", 'secondary', () => {
                this.importPresets();
            });
            setGlyphLabel(importBtn,"import"," Import",{size:18,after:4});
            importBtn.id = 'import-btn';
            leftButtons.appendChild(importBtn);

            const exportBtn = PresetUIComponents.createFooterButton("Export", 'secondary', () => {
                this.exportPresets();
            });
            setGlyphLabel(exportBtn,"export"," Export",{size:18,after:4});
            exportBtn.id = 'export-btn';
            leftButtons.appendChild(exportBtn);

            const editJsonBtn = PresetUIComponents.createFooterButton('{ } Edit JSON', 'secondary', () => {
                this.showJSONEditor();
            });
            editJsonBtn.id = 'edit-json-btn';
            leftButtons.appendChild(editJsonBtn);
        } else if (this.currentView === 'add') {
            const backBtn = PresetUIComponents.createFooterButton('← Back to List', 'secondary', () => {
                if (this.searchableDropdown) {
                    this.searchableDropdown.hide();
                }
                
                this.currentView = 'list';
                this.editingPresetName = null;
                this.editingPresetData = null;
                this.selectedCategory = null;
                this.renderDialog();
            });
            backBtn.id = 'back-btn';
            leftButtons.appendChild(backBtn);
        }

        footer.appendChild(leftButtons);
        this.container.appendChild(footer);
        this.syncDocumentActions();
    }

    editPreset(category, name, dims) {
        this.selectedCategory = category;
        this.editingPresetName = name;
        this.editingPresetData = {
            name: name,
            width: dims.width,
            height: dims.height
        };
        this.currentView = 'add';
        this.renderDialog();
    }

    deletePreset(category, name) {
        if (confirm(`Delete preset "${name}" from category "${category}"?`)) {
            if(!this.manager.deletePreset(category,name)){alert(this.manager.lastError||'Could not delete preset.');return;}
            this.renderDialog();
            log.debug(`Deleted preset: ${category}/${name}`);
        }
    }

    // Import merges into the persisted document; the editor replaces it from
    // a snapshot. They must not overlap on the same node.
    syncDocumentActions() {
        if (!this.container) return;
        const editing = Boolean(this.jsonEditor.closeSession);
        this.container.inert = editing;
        const edit = this.container.querySelector('#edit-json-btn');
        if (edit) edit.disabled = Boolean(this.importOperation);
        const importButton = this.container.querySelector('#import-btn');
        if (importButton) importButton.disabled = editing;
    }

    cancelImport() {
        const operation = this.importOperation;
        this.importOperation = null;
        operation?.reader?.abort();
        this.syncDocumentActions();
    }

    importPresets() {
        if (!this.isActive || this.jsonEditor.closeSession) return;
        this.cancelImport();
        const operation = { reader: null };
        this.importOperation = operation;
        this.syncDocumentActions();
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json';

        input.addEventListener('cancel', () => {
            if (this.importOperation === operation) this.cancelImport();
        });
        input.addEventListener('change', (e) => {
            if (this.importOperation !== operation) return;
            const file = e.target.files[0];
            if (!file) { this.cancelImport(); return; }

            const reader = new FileReader();
            operation.reader = reader;
            const finish = () => {
                if (this.importOperation !== operation) return false;
                this.importOperation = null;
                this.syncDocumentActions();
                return true;
            };
            reader.onload = (event) => {
                if (!finish()) return;
                try {
                    const recovering = this.manager.needsRecovery;
                    if (recovering && !confirm('Replace the damaged preset document with this file? Export the original first if needed.')) return;
                    if (!this.manager.importFromJSON(event.target.result, !recovering)) {
                        throw new Error(this.manager.lastError || 'Import failed');
                    }
                    this.renderDialog();
                    log.debug('Presets imported successfully');
                    alert('Presets imported successfully!');
                } catch (error) {
                    alert('Error importing presets: ' + error.message);
                    log.error('Import error:', error);
                }
            };
            reader.onerror = () => {
                if (finish()) alert('Error reading preset file.');
            };
            reader.onabort = finish;
            try { reader.readAsText(file); }
            catch (error) { if (finish()) alert('Error reading preset file.'); }
        }, { once: true });

        try { input.click(); }
        catch (error) {
            this.cancelImport();
            alert('Could not open preset file chooser.');
        }
    }

    exportPresets() {
        const json = this.manager.exportToJSON();

        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);

        const a = document.createElement('a');
        a.href = url;
        a.download = 'custom-presets.json';
        a.click();

        URL.revokeObjectURL(url);
        log.debug('Presets exported');
    }

    showCategoryDropdown(event) {
        const builtInPresets = this.manager.rm.presetCategories;
        const mergedPresets = this.manager.getMergedPresets(builtInPresets);
        
        const categoryObjects = Object.keys(mergedPresets).map(categoryName => {
            const isTrulyCustom = !builtInPresets.hasOwnProperty(categoryName);
            return {
                text: categoryName,
                isCustom: isTrulyCustom
            };
        });
        
        this.searchableDropdown.show(categoryObjects, {
            event: event,
            title: 'Select or Create Category',
            allowCustomValues: true,
            callback: (selectedCategory) => {
                if (!isPresetKey(selectedCategory)) {
                    alert('This category name is reserved. Please choose another name.');
                    return;
                }
                this.selectedCategory = selectedCategory;
                this.editingPresetName = null; // Reset editing mode when category changes
                this.editingPresetData = null;
                this.renderDialog();
            }
        });
    }

    /**
     * Updates the preset preview for the selected category
     * Shows ALL presets (built-in + custom) for the selected category
     */
    cancelPreviewUpdate() {
        if (this.presetPreviewFrame !== null) {
            cancelAnimationFrame(this.presetPreviewFrame);
            this.presetPreviewFrame = null;
        }
        if (this.presetPreviewResizeHandler) {
            window.removeEventListener('resize', this.presetPreviewResizeHandler);
            this.presetPreviewResizeHandler = null;
        }
    }

    updatePresetPreview() {
        this.cancelPreviewUpdate();
        // Use stored reference instead of getElementById (element may not be in DOM yet)
        const presetsGrid = this.presetsGrid;
        if (!presetsGrid || !this.selectedCategory) return;

        // Save scroll positions before clearing DOM
        const scrollPositions = new Map();
        
        const gridScrollLeft = presetsGrid.scrollLeft;
        
        const existingColumns = presetsGrid.querySelectorAll('.resolution-master-aspect-ratio-column');
        existingColumns.forEach(column => {
            const ratioText = column.querySelector('.resolution-master-aspect-ratio-column-title')?.textContent;
            const ratioList = column.querySelector('.resolution-master-aspect-ratio-column-list');
            if (ratioText && ratioList) {
                scrollPositions.set(ratioText, ratioList.scrollTop);
            }
        });

        presetsGrid.innerHTML = '';
        
        presetsGrid.style.cssText = `
            display: flex;
            gap: 4px;
            overflow-x: auto;
            overflow-y: hidden;
            padding: 4px;
            flex: 1;
        `;

        const builtInPresets = this.manager.rm.presetCategories;
        const mergedPresets = this.manager.getMergedPresets(builtInPresets);
        const categoryPresets = mergedPresets[this.selectedCategory] || {};

        if (Object.keys(categoryPresets).length === 0) {
            this.horizontalScrollState.indicator?.remove();
            this.horizontalScrollState.indicator = null;
            presetsGrid.style.cssText = `
                display: grid;
                grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
                gap: 8px;
            `;
            const emptyMsg = document.createElement('div');
            emptyMsg.textContent = 'No presets in this category yet. Add some above!';
            emptyMsg.style.cssText = `
                grid-column: 1 / -1;
                text-align: center;
                padding: 20px;
                color: var(--muted-foreground, var(--descrip-text, #999));
                font-size: 13px;
            `;
            presetsGrid.appendChild(emptyMsg);
            return;
        }

        const groupedPresets = AspectRatioUtils.groupPresetsByAspectRatio(categoryPresets);

        if (!document.getElementById('presets-grid-scrollbar-style')) {
            const style = document.createElement('style');
            style.id = 'presets-grid-scrollbar-style';
            style.textContent = `
                #presets-grid::-webkit-scrollbar {
                    height: 12px;
                    width: 12px;
                }
                #presets-grid::-webkit-scrollbar-track {
                    background: rgba(0, 0, 0, 0.3);
                    border-radius: 4px;
                }
                #presets-grid::-webkit-scrollbar-thumb {
                    background: var(--border, var(--border-color, #666));
                    border-radius: 6px;
                    border: 2px solid rgba(0, 0, 0, 0.3);
                }
                #presets-grid::-webkit-scrollbar-thumb:hover {
                    background: var(--muted-foreground, var(--descrip-text, #999));
                }
            `;
            document.head.appendChild(style);
        }

        const columns = [];
        for (const [ratio, presetList] of Object.entries(groupedPresets)) {
            const column = this.addViewRenderer.createRatioColumn(ratio, presetList);
            presetsGrid.appendChild(column);
            columns.push(column);
        }

        // Layout and resize ownership belong to the latest preview only.
        this.presetPreviewFrame = requestAnimationFrame(() => {
            this.presetPreviewFrame = null;
            if (this.presetsGrid !== presetsGrid || !this.container?.contains(presetsGrid)) return;
            // Restore scroll positions after DOM is recreated
            presetsGrid.scrollLeft = gridScrollLeft;
            
            columns.forEach(column => {
                const ratioText = column.querySelector('.resolution-master-aspect-ratio-column-title')?.textContent;
                const ratioList = column.querySelector('.resolution-master-aspect-ratio-column-list');
                if (ratioText && ratioList && scrollPositions.has(ratioText)) {
                    ratioList.scrollTop = scrollPositions.get(ratioText);
                }
            });
            
            AspectRatioUtils.updateColumnScrollIndicators(columns);
            
            // Add horizontal scroll indicator using persistent state
            const updateHorizontalScrollIndicator = AspectRatioUtils.createHorizontalScrollManager(
                presetsGrid,
                this.presetPreviewContainer,
                this.horizontalScrollState  // Use persistent state to avoid duplicates
            );
            updateHorizontalScrollIndicator();

            this.presetPreviewResizeHandler = () => {
                AspectRatioUtils.updateColumnScrollIndicators(columns);
                updateHorizontalScrollIndicator();
            };
            window.addEventListener('resize', this.presetPreviewResizeHandler);
        });
    }

    cancelEdit() {
        this.editingPresetName = null;
        this.editingPresetData = null;

        // Re-render to hide cancel button and clear form
        this.renderDialog();
    }

    quickAddPreset() {
        const nameInput = this.container?.querySelector('#quick-name-input');
        const widthInput = this.container?.querySelector('#quick-width-input');
        const heightInput = this.container?.querySelector('#quick-height-input');
        const validationMsg = this.container?.querySelector('#validation-msg');

        if (!nameInput || !widthInput || !heightInput || !validationMsg) return;
        if (!this.selectedCategory) {
            validationMsg.textContent = 'Please select a category first';
            return;
        }

        const name = nameInput.value.trim();
        const width = parsePresetDimension(widthInput.value);
        const height = parsePresetDimension(heightInput.value);

        if (!isPresetKey(name)) {
            validationMsg.textContent = 'Choose a non-empty, non-reserved preset name';
            nameInput.focus();
            return;
        }

        if (!width || width < 64) {
            validationMsg.textContent = 'Width must be a whole number of at least 64px';
            widthInput.focus();
            return;
        }

        if (!height || height < 64) {
            validationMsg.textContent = 'Height must be a whole number of at least 64px';
            heightInput.focus();
            return;
        }

        // If editing, use updatePreset to preserve position
        if (this.editingPresetName) {
            const success = this.manager.updatePreset(
                this.selectedCategory, 
                this.editingPresetName, 
                name, 
                width, 
                height
            );
            
            if (!success) {
                validationMsg.textContent = this.manager.lastError || 'Failed to update preset.';
                return;
            }
            
            log.debug(`Updated preset: ${this.selectedCategory}/${this.editingPresetName} -> ${name} (${width}×${height})`);
        } else {
            if (!this.manager.addPreset(this.selectedCategory, name, width, height)) {
                validationMsg.textContent = this.manager.lastError || 'Could not add preset.';
                return;
            }
            log.debug(`Added preset: ${this.selectedCategory}/${name} (${width}×${height})`);
        }

        this.editingPresetName = null;
        this.editingPresetData = null;

        nameInput.value = '';
        widthInput.value = '';
        heightInput.value = '';
        validationMsg.textContent = '';

        // Rendering creates the new preview once.
        this.renderDialog();
    }

    handleShiftClickSelection(currentKey, checked) {
        const allCheckboxes = Array.from(this.container?.querySelectorAll('input[type="checkbox"][data-preset-key]') ?? []);
        
        const lastIndex = allCheckboxes.findIndex(cb => cb.dataset.presetKey === this.lastClickedPresetKey);
        const currentIndex = allCheckboxes.findIndex(cb => cb.dataset.presetKey === currentKey);
        
        if (lastIndex === -1 || currentIndex === -1) {
            // Fallback to normal behavior
            if (checked) {
                this.selectedPresetsForDeletion.add(currentKey);
            } else {
                this.selectedPresetsForDeletion.delete(currentKey);
            }
            this.lastClickedPresetKey = currentKey;
            return;
        }
        
        const start = Math.min(lastIndex, currentIndex);
        const end = Math.max(lastIndex, currentIndex);
        
        for (let i = start; i <= end; i++) {
            const cb = allCheckboxes[i];
            const key = cb.dataset.presetKey;
            
            if (checked) {
                this.selectedPresetsForDeletion.add(key);
                cb.checked = true;
            } else {
                this.selectedPresetsForDeletion.delete(key);
                cb.checked = false;
            }
        }
        
        this.lastClickedPresetKey = currentKey;
    }

    updateDeleteSelectedButton() {
        const deleteBtn = this.container?.querySelector('#delete-selected-btn');
        if (!deleteBtn) return;

        const selectedCount = this.selectedPresetsForDeletion.size;
        const btnText = selectedCount > 0 ? `Delete Selected (${selectedCount})` : 'Delete Selected';
        setGlyphLabel(deleteBtn,"delete",btnText,{after:4});
        deleteBtn.disabled = selectedCount === 0;
        deleteBtn.style.background = selectedCount > 0 ? 'var(--destructive, var(--error-text, #f55))' : 'var(--border, var(--border-color, #666))';
        deleteBtn.style.color = selectedCount > 0 ? 'var(--foreground, var(--input-text, #ddd))' : 'var(--muted-foreground, var(--descrip-text, #999))';
        deleteBtn.style.opacity = selectedCount > 0 ? '1' : '0.5';
        deleteBtn.style.cursor = selectedCount > 0 ? 'pointer' : 'not-allowed';
    }

    deleteSelectedPresets() {
        const selectedCount = this.selectedPresetsForDeletion.size;
        if (selectedCount === 0) return;

        if (confirm(`Delete ${selectedCount} selected preset(s)?`)) {
            const entries=[...this.selectedPresetsForDeletion].map(key=>JSON.parse(key));
            if(!this.manager.deletePresets(entries)){alert(this.manager.lastError||'Could not delete selected presets.');return;}

            this.selectedPresetsForDeletion.clear();
            this.renderDialog();
        }
    }

    showJSONEditor() {
        return this.jsonEditor.show();
    }

    hide() {
        this.cancelImport();
        this.listRenderer.resetPresetDrag();
        this.draggedCategoryName = null;
        this.cancelPreviewUpdate();
        this.horizontalScrollState.indicator?.remove();
        this.horizontalScrollState.indicator = null;
        this.presetsGrid = null;
        this.presetPreviewContainer = null;
        this.jsonEditor.hide();
        this.renameDialogManager.hide();

        if (this.searchableDropdown) {
            this.searchableDropdown.hide();
        }
        
        this.tooltipManager?.destroy();
        this.tooltipManager = null;

        if (this.closeWrapper) {
            this.closeWrapper();
            this.closeWrapper = null;
        } else {
            if (this.container && this.container.parentNode) {
                document.body.removeChild(this.container);
            }
            if (this.overlay && this.overlay.parentNode) {
                document.body.removeChild(this.overlay);
            }
        }

        this.container = null;
        this.overlay = null;
        this.isActive = false;
        this.currentView = 'list';
        this.editingPresetName = null;
        this.editingPresetData = null;
        this.selectedPresetsForDeletion.clear();
        this.lastClickedPresetKey = null; // Reset last clicked for shift-click
    }
}
