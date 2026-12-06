// preset_list_renderer.js - Renders the preset list view

import { glyphMarkup } from "../../utils/semantic_glyphs.js";
import { DragDropHandler } from "./drag_drop_handler.js";
import { PresetUIComponents } from "./preset_ui_components.js";

/**
 * Renderer for the preset list view
 */
export class PresetListRenderer {
    constructor(parentDialog) {
        this.parentDialog = parentDialog;
        this.presetDrag = null;
    }

    /**
     * Renders the list view showing all custom presets
     * @param {HTMLElement} container - Container to render into
     */
    render(container) {
        const customPresets = this.parentDialog.manager.getCustomPresets();
        const stats = this.parentDialog.manager.getStatistics();

        // Stats header
        const statsDiv = this.createStatsHeader(stats, container);
        container.appendChild(statsDiv);

        // If no presets, show empty state
        if (stats.presets === 0) {
            const emptyState = this.createEmptyState();
            container.appendChild(emptyState);
            return;
        }

        // List presets grouped by category
        Object.entries(customPresets).forEach(([category, presets], categoryIndex) => {
            const categorySection = this.createCategorySection(category, presets, categoryIndex, container);
            container.appendChild(categorySection);
        });
    }

    /**
     * Creates the stats header
     * @param {Object} stats - Statistics object
     * @param {HTMLElement} container - Parent container
     * @returns {HTMLElement} Stats div
     */
    createStatsHeader(stats, container) {
        const statsDiv = document.createElement('div');
        statsDiv.className = 'resolution-master-preset-list-stats';
        statsDiv.innerHTML = `
            ${glyphMarkup("summary",{size:14,after:3})}<strong>${stats.categories}</strong> categories, 
            <strong>${stats.presets}</strong> custom presets total
        `;
        
        // Add drag & drop handlers to statsDiv to allow dropping at top (index 0)
        statsDiv.addEventListener('dragover', (e) => {
            if (this.parentDialog.draggedCategoryName) {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                
                // Find first category header and show indicator above it
                const firstCategoryHeader = DragDropHandler.getFirstCategoryHeader(container);
                DragDropHandler.setDropIndicatorTop(firstCategoryHeader);
            }
        });
        
        statsDiv.addEventListener('dragleave', (e) => {
            if (this.parentDialog.draggedCategoryName && !statsDiv.contains(e.relatedTarget)) {
                // Reset indicator only if leaving the entire statsDiv
                const firstCategoryHeader = DragDropHandler.getFirstCategoryHeader(container);
                DragDropHandler.clearDropIndicator(firstCategoryHeader);
            }
        });
        
        statsDiv.addEventListener('drop', (e) => {
            e.preventDefault();
            
            // Save draggedCategoryName before dragend might reset it
            const draggedCategory = this.parentDialog.draggedCategoryName;
            
            if (draggedCategory) {
                // Move to top (index 0)
                this.parentDialog.manager.reorderCategories(draggedCategory, 0);
                this.parentDialog.renderDialog();
            }
        });
        
        return statsDiv;
    }

    /**
     * Creates the empty state message
     * @returns {HTMLElement} Empty state div
     */
    createEmptyState() {
        const emptyState = document.createElement('div');
        emptyState.className = 'resolution-master-preset-list-empty';
        emptyState.innerHTML = `
            <div class="resolution-master-preset-list-empty-icon">${glyphMarkup("empty",{size:48})}</div>
            <div class="resolution-master-preset-list-empty-title">No custom presets yet</div>
            <div class="resolution-master-preset-list-empty-subtitle">Click "Add Preset" to create your first custom preset</div>
        `;
        return emptyState;
    }

    /**
     * Creates a category section
     * @param {string} category - Category name
     * @param {Object} presets - Presets in category
     * @param {number} categoryIndex - Category index
     * @param {HTMLElement} container - Parent container
     * @returns {HTMLElement} Category section
     */
    createCategorySection(category, presets, categoryIndex, container) {
        const categorySection = document.createElement('div');
        categorySection.className = 'resolution-master-preset-list-category-section';
        categorySection.dataset.categoryName = category;
        categorySection.dataset.categoryIndex = categoryIndex;

        // Category header with edit button
        const categoryHeader = this.createCategoryHeader(category, presets, categoryIndex, container, categorySection);
        categorySection.appendChild(categoryHeader);

        // Presets list
        Object.entries(presets).forEach(([name, dims], presetIndex) => {
            const presetItem = this.createPresetItem(category, name, dims, presetIndex);
            categorySection.appendChild(presetItem);
        });

        return categorySection;
    }

    /**
     * Creates a category header
     * @param {string} category - Category name
     * @param {Object} presets - Presets in category
     * @param {number} categoryIndex - Category index
     * @param {HTMLElement} container - Parent container
     * @param {HTMLElement} categorySection - Category section element
     * @returns {HTMLElement} Category header
     */
    createCategoryHeader(category, presets, categoryIndex, container, categorySection) {
        const categoryHeader = document.createElement('div');
        categoryHeader.draggable = true;
        categoryHeader.className = 'resolution-master-preset-list-category-header';
        
        // Drag & drop handlers for category reordering
        this.attachCategoryDragHandlers(categoryHeader, category, categoryIndex, container, categorySection);
        
        // Category title with custom icon (only for truly custom categories)
        const categoryTitle = this.createCategoryTitle(category, presets);
        
        // Edit category button
        const editCategoryBtn = this.createEditCategoryButton(category);
        
        categoryHeader.appendChild(categoryTitle);
        categoryHeader.appendChild(editCategoryBtn);
        
        return categoryHeader;
    }

    /**
     * Attaches drag & drop handlers to category header
     */
    attachCategoryDragHandlers(categoryHeader, category, categoryIndex, container, categorySection) {
        categoryHeader.addEventListener('dragstart', (e) => {
            this.parentDialog.draggedCategoryName = category;
            categoryHeader.style.opacity = '0.5';
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/html', categoryHeader.innerHTML);
        });
        
        categoryHeader.addEventListener('dragend', () => {
            categoryHeader.style.opacity = '1';
            DragDropHandler.clearDropIndicator(categoryHeader);
            this.parentDialog.draggedCategoryName = null;
        });
        
        categoryHeader.addEventListener('dragover', (e) => {
            if (this.parentDialog.draggedCategoryName && this.parentDialog.draggedCategoryName !== category) {
                e.preventDefault();
                e.stopPropagation();
                e.dataTransfer.dropEffect = 'move';
                
                const nextCategoryHeader = DragDropHandler.getNextCategoryHeader(container, categoryIndex);
                DragDropHandler.clearDropIndicator(nextCategoryHeader);
                
                DragDropHandler.setDropIndicatorTop(categoryHeader, 'reorder');
            }
        });
        
        categoryHeader.addEventListener('dragleave', () => {
            DragDropHandler.clearDropIndicator(categoryHeader);
        });
        
        categoryHeader.addEventListener('drop', (e) => {
            e.preventDefault();
            e.stopPropagation();
            
            if (this.parentDialog.draggedCategoryName && this.parentDialog.draggedCategoryName !== category) {
                const targetIndex = categoryIndex;
                this.parentDialog.manager.reorderCategories(this.parentDialog.draggedCategoryName, targetIndex);
                this.parentDialog.renderDialog();
            }
            
            DragDropHandler.clearDropIndicator(categoryHeader);
        });
        
        // Category section drag handlers
        this.attachCategorySectionDragHandlers(categorySection, category, categoryIndex, container, categoryHeader);
    }

    /**
     * Attaches drag & drop handlers to category section
     */
    attachCategorySectionDragHandlers(categorySection, category, categoryIndex, container, categoryHeader) {
        categorySection.addEventListener('dragover', (e) => {
            if (this.parentDialog.draggedCategoryName && this.parentDialog.draggedCategoryName !== category) {
                const draggableElement = e.target.closest('div[draggable="true"]');
                const isOverCategoryHeader = draggableElement && !draggableElement.dataset.presetName;
                
                if (!isOverCategoryHeader) {
                    e.preventDefault();
                    
                    DragDropHandler.clearDropIndicator(categoryHeader);
                    
                    const nextCategorySection = container.querySelector(`[data-category-index="${categoryIndex + 1}"]`);
                    if (nextCategorySection) {
                        const nextCategoryName = nextCategorySection.dataset.categoryName;
                        if (nextCategoryName !== this.parentDialog.draggedCategoryName) {
                            const nextCategoryHeader = nextCategorySection.querySelector('div[draggable="true"]');
                            if (nextCategoryHeader) {
                                const headerRect = nextCategoryHeader.getBoundingClientRect();
                                const distanceToHeader = headerRect.top - e.clientY;
                                
                                if (distanceToHeader > 10) {
                                    DragDropHandler.setDropIndicatorTop(nextCategoryHeader, 'reorder');
                                }
                            }
                        }
                    } else {
                        DragDropHandler.setDropIndicatorBottom(categorySection, 'reorder');
                    }
                }
            }
        });
        
        categorySection.addEventListener('dragleave', (e) => {
            if (this.parentDialog.draggedCategoryName && !categorySection.contains(e.relatedTarget)) {
                DragDropHandler.clearDropIndicator(categoryHeader);
                DragDropHandler.clearDropIndicator(categorySection);
                const nextCategoryHeader = DragDropHandler.getNextCategoryHeader(container, categoryIndex);
                DragDropHandler.clearDropIndicator(nextCategoryHeader);
            }
        });
        
        categorySection.addEventListener('drop', (e) => {
            const draggedCategory = this.parentDialog.draggedCategoryName;
            
            DragDropHandler.clearDropIndicator(categoryHeader);
            DragDropHandler.clearDropIndicator(categorySection);
            const nextCategoryHeader = DragDropHandler.getNextCategoryHeader(container, categoryIndex);
            DragDropHandler.clearDropIndicator(nextCategoryHeader);
            
            if (draggedCategory && draggedCategory !== category) {
                if (e.target !== categoryHeader && !categoryHeader.contains(e.target)) {
                    e.preventDefault();
                    e.stopPropagation();
                    
                    const targetIndex = categoryIndex + 1;
                    this.parentDialog.manager.reorderCategories(draggedCategory, targetIndex);
                    this.parentDialog.renderDialog();
                }
            }
        });
    }

    /**
     * Creates category title element
     */
    createCategoryTitle(category, presets) {
        const categoryTitle = document.createElement('div');
        categoryTitle.className = 'resolution-master-preset-list-category-title';
        
        // Create clickable name element (like preset names)
        const nameElement = document.createElement('strong');
        nameElement.className = 'resolution-master-preset-list-category-name';
        nameElement.textContent = category;
        nameElement.style.cursor = 'pointer';
        
        // Add double-click handler only to the name
        nameElement.addEventListener('dblclick', (e) => {
            e.stopPropagation();
            this.parentDialog.renameDialogManager.startRenamingCategory(nameElement, category);
        });
        
        categoryTitle.appendChild(nameElement);
        
        // Add preset count
        const countSpan = document.createElement('span');
        countSpan.textContent = ` (${Object.keys(presets).length})`;
        categoryTitle.appendChild(countSpan);
        
        // Add custom icon if needed
        const builtInPresets = this.parentDialog.manager.rm.presetCategories;
        const isTrulyCustomCategory = !builtInPresets.hasOwnProperty(category);
        if (isTrulyCustomCategory) {
            categoryTitle.insertAdjacentHTML("beforeend",glyphMarkup("custom",{before:6}));
        }
        
        return categoryTitle;
    }

    /**
     * Creates edit category button
     */
    createEditCategoryButton(category) {
        const editCategoryBtn = document.createElement('button');
        editCategoryBtn.className = 'resolution-master-preset-list-edit-category-btn';
        editCategoryBtn.innerHTML = glyphMarkup("edit");
        editCategoryBtn.setAttribute("aria-label","Edit category");
        // Tooltip handled by tooltip_manager
        
        editCategoryBtn.addEventListener('click', () => {
            this.parentDialog.currentView = 'add';
            this.parentDialog.selectedCategory = category;

            this.parentDialog.editingPresetName = null;
            this.parentDialog.editingPresetData = null;
            this.parentDialog.renderDialog();
        });
        
        return editCategoryBtn;
    }

    /**
     * Creates a preset item element for the list
     * @param {string} category - Category name
     * @param {string} name - Preset name
     * @param {Object} dims - Dimensions {width, height}
     * @param {number} presetIndex - Preset index
     * @returns {HTMLElement} Preset item
     */
    createPresetItem(category, name, dims, presetIndex) {
        const item = document.createElement('div');
        item.draggable = true;
        item.className = 'resolution-master-preset-list-item';
        item.dataset.presetName = name;
        item.dataset.presetIndex = presetIndex;
        item.dataset.category = category;

        // Drag & drop handlers for MOVE mode
        this.attachPresetDragHandlers(item, category, name, presetIndex);

        // Checkbox for bulk deletion
        const checkbox = this.createBulkDeleteCheckbox(category, name);
        
        // Preset info
        const info = this.createPresetInfo(category, name, dims);

        // Action buttons (includes clone handle, edit, and delete)
        const actions = this.createActionButtons(category, name, dims);

        item.appendChild(checkbox);
        item.appendChild(info);
        item.appendChild(actions);

        return item;
    }

    /**
     * Attaches drag & drop handlers to preset item
     */
    resetPresetDrag() {
        const drag = this.presetDrag;
        if (!drag) return;
        drag.item.style.opacity = "";
        DragDropHandler.clearDropIndicator(drag.item);
        DragDropHandler.clearDropIndicator(drag.target);
        this.presetDrag = null;
    }

    beginPresetDrag(item, category, name, duplicate, event) {
        this.resetPresetDrag();
        this.presetDrag = {item, category, name, duplicate, target: null};
        item.style.opacity = "0.5";
        event.dataTransfer.effectAllowed = duplicate ? "copy" : "move";
        event.dataTransfer.setData("text/plain", name);
        event.stopPropagation();
    }

    canDropPreset(category, name) {
        const drag = this.presetDrag;
        return drag && (drag.duplicate || drag.category !== category || drag.name !== name);
    }

    attachPresetDragHandlers(item, category, name, presetIndex) {
        item.addEventListener("dragstart", e => this.beginPresetDrag(item, category, name, false, e));
        item.addEventListener("dragend", () => {
            if (this.presetDrag?.item === item) this.resetPresetDrag();
        });
        item.addEventListener("dragover", e => {
            if (!this.canDropPreset(category, name)) return;
            e.preventDefault();
            e.stopPropagation();
            const drag = this.presetDrag;
            if (drag.target !== item) DragDropHandler.clearDropIndicator(drag.target);
            drag.target = item;
            const collision = this.parentDialog.manager.presetExists(category, drag.name);
            e.dataTransfer.dropEffect = drag.duplicate ? "copy" : drag.category !== category && collision ? "none" : "move";
            const color = drag.duplicate ? "clone" : drag.category === category ? "reorder" : collision ? "error" : "move";
            const rect = item.getBoundingClientRect();
            if (e.clientY < rect.top + rect.height / 2) {
                DragDropHandler.setDropIndicatorTop(item, color);
            } else {
                DragDropHandler.setDropIndicatorBottom(item, color);
            }
        });
        item.addEventListener("dragleave", () => {
            DragDropHandler.clearDropIndicator(item);
            if (this.presetDrag?.target === item) this.presetDrag.target = null;
        });
        item.addEventListener("drop", e => {
            if (!this.canDropPreset(category, name)) return;
            e.preventDefault();
            e.stopPropagation();
            const drag = this.presetDrag, manager = this.parentDialog.manager;
            const rect = item.getBoundingClientRect();
            let index = presetIndex + (e.clientY >= rect.top + rect.height / 2 ? 1 : 0);
            let changed = false;
            try {
                if (drag.duplicate) {
                    let targetName = drag.name;
                    for (let suffix = 1; manager.presetExists(category, targetName); suffix++) {
                        targetName = drag.name + " (" + suffix + ")";
                    }
                    changed = manager.duplicatePreset(drag.category, drag.name, category, targetName, manager.rm.presetCategories,index);
                } else if (drag.category === category) {
                    // The insertion slot is measured before removal of the source.
                    const sourceIndex = Object.keys(manager.getCustomPresets()[category]).indexOf(drag.name);
                    if (sourceIndex < index) index--;
                    changed = manager.reorderPresets(category, drag.name, index);
                } else if (!manager.presetExists(category,drag.name)) {
                    changed = manager.movePreset(drag.category, drag.name, category, index);
                } else {
                    return; // A rejected collision is not a storage error.
                }
            } finally {
                this.resetPresetDrag();
            }
            if (changed) this.parentDialog.renderDialog();
            else if(manager.lastError)alert(manager.lastError);
        });
    }

    /**
     * Creates clone handle for duplicate drag & drop
     */
    createCloneHandle(category, name) {
        const cloneHandle = document.createElement('div');
        cloneHandle.className = 'resolution-master-preset-list-clone-handle';
        cloneHandle.draggable = true;
        cloneHandle.innerHTML = glyphMarkup("duplicate",{size:16});
        
        // Prevent the clone handle from being selected as text
        cloneHandle.style.userSelect = 'none';
        cloneHandle.style.cursor = 'grab';
        
        cloneHandle.addEventListener("dragstart", e => {
            const item = cloneHandle.closest(".resolution-master-preset-list-item");
            if (item) this.beginPresetDrag(item, category, name, true, e);
        });
        cloneHandle.addEventListener("dragend", e => {
            const item = cloneHandle.closest(".resolution-master-preset-list-item");
            if (this.presetDrag?.item === item) this.resetPresetDrag();
            e.stopPropagation();
        });

        // Prevent click from bubbling
        cloneHandle.addEventListener('click', (e) => {
            e.stopPropagation();
        });
        
        // Prevent double-click from bubbling
        cloneHandle.addEventListener('dblclick', (e) => {
            e.stopPropagation();
        });
        
        return cloneHandle;
    }

    /**
     * Creates checkbox for bulk deletion
     */
    createBulkDeleteCheckbox(category, name) {
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.className = 'resolution-master-preset-list-checkbox';
        const presetKey = JSON.stringify([category, name]);
        checkbox.dataset.presetKey = presetKey;
        checkbox.checked = this.parentDialog.selectedPresetsForDeletion.has(presetKey);
        checkbox.addEventListener('click', (e) => {
            if (e.shiftKey && this.parentDialog.lastClickedPresetKey) {
                this.parentDialog.handleShiftClickSelection(presetKey, checkbox.checked);
            } else {
                if (checkbox.checked) {
                    this.parentDialog.selectedPresetsForDeletion.add(presetKey);
                } else {
                    this.parentDialog.selectedPresetsForDeletion.delete(presetKey);
                }
                this.parentDialog.lastClickedPresetKey = presetKey;
            }
            
            this.parentDialog.updateDeleteSelectedButton();
            e.stopPropagation();
        });
        
        return checkbox;
    }

    /**
     * Creates preset info section
     */
    createPresetInfo(category, name, dims) {
        const info = document.createElement('div');
        info.className = 'resolution-master-preset-list-info';

        const nameContainer = document.createElement('span');
        nameContainer.className = 'resolution-master-preset-list-name-container';

        const nameElement = document.createElement('strong');
        nameElement.className = 'resolution-master-preset-list-name';
        nameElement.textContent = name;
        // Tooltip handled by tooltip_manager

        nameElement.addEventListener('dblclick', (e) => {
            e.stopPropagation();
            this.parentDialog.renameDialogManager.startRenamingPreset(nameElement, category, name, dims);
        });

        nameContainer.appendChild(nameElement);

        nameContainer.insertAdjacentHTML("beforeend",glyphMarkup("custom",{before:6}));

        const dimsSpan = document.createElement('span');
        dimsSpan.className = 'resolution-master-preset-list-dims';
        dimsSpan.textContent = `(${dims.width}×${dims.height})`;

        info.appendChild(nameContainer);
        info.appendChild(dimsSpan);

        return info;
    }

    /**
     * Creates action buttons for preset item
     */
    createActionButtons(category, name, dims) {
        const actions = document.createElement('div');
        actions.className = 'resolution-master-preset-list-actions';

        // Clone handle (first button)
        const cloneHandle = this.createCloneHandle(category, name);
        actions.appendChild(cloneHandle);

        // Edit button
        const editBtn = PresetUIComponents.createActionButton("edit", 'Edit', () => {
            this.parentDialog.editPreset(category, name, dims);
        });
        editBtn.classList.add('resolution-master-preset-list-edit-btn');
        actions.appendChild(editBtn);

        // Delete button
        const deleteBtn = PresetUIComponents.createActionButton("delete", 'Delete', () => {
            this.parentDialog.deletePreset(category, name);
        });
        deleteBtn.classList.add('resolution-master-preset-list-delete-btn');
        actions.appendChild(deleteBtn);

        return actions;
    }
}
