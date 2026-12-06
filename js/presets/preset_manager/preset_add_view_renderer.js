import { isPresetKey, parsePresetDimension } from "../custom_presets_manager.js";
// preset_add_view_renderer.js - Renders the add/edit preset view

import { AspectRatioUtils } from "../aspect_ratio_utils.js";
import { glyphMarkup, setGlyphLabel } from "../../utils/semantic_glyphs.js";
import { aspectRatioString } from "../../canvas/aspect_ratio_math.js";

/**
 * Renderer for the add/edit preset view
 */
export class PresetAddViewRenderer {
    constructor(parentDialog) {
        this.parentDialog = parentDialog;
    }

    /**
     * Renders the add/edit preset view with category selection and preview
     * @param {HTMLElement} container - Container to render into
     */
    render(container) {
        // Title
        const titleDiv = document.createElement('div');
        titleDiv.className = 'resolution-master-preset-add-title';
        titleDiv.textContent = 'Add Presets to Category';
        container.appendChild(titleDiv);

        // Category selection section
        const categorySection = this.createCategorySection();
        container.appendChild(categorySection);

        // Quick add form (shown only when category is selected)
        if (this.parentDialog.selectedCategory) {
            this.renderQuickAddForm(container);
            
            // Validation message
            const validationMsg = document.createElement('div');
            validationMsg.id = 'validation-msg';
            validationMsg.style.cssText = `
                color: var(--destructive, var(--error-text, #f55));
                font-size: 12px;
                margin-top: 4px;
                margin-bottom: 8px;
                min-height: 14px;
            `;
            container.appendChild(validationMsg);

            // Preset preview section
            this.renderPresetPreview(container);
        }
    }

    /**
     * Creates the category selection section
     * @returns {HTMLElement} Category section
     */
    createCategorySection() {
        const categorySection = document.createElement('div');
        categorySection.className = 'resolution-master-preset-add-category-section';

        const categoryLabel = document.createElement('div');
        categoryLabel.className = 'resolution-master-preset-add-category-label';
        categoryLabel.textContent = 'Category';
        categorySection.appendChild(categoryLabel);

        // Container for category button and rename button
        const categoryButtonContainer = document.createElement('div');
        categoryButtonContainer.className = 'resolution-master-preset-add-category-btn-container';

        const categoryButton = this.createCategoryButton();
        categoryButtonContainer.appendChild(categoryButton);

        // Rename category button (only shown when category is selected)
        if (this.parentDialog.selectedCategory) {
            const renameCategoryBtn = this.createRenameCategoryButton();
            categoryButtonContainer.appendChild(renameCategoryBtn);
        }

        categorySection.appendChild(categoryButtonContainer);
        return categorySection;
    }

    /**
     * Creates the category selection button
     * @returns {HTMLElement} Category button
     */
    createCategoryButton() {
        const categoryButton = document.createElement('button');
        categoryButton.id = 'category-select-btn';
        categoryButton.className = 'resolution-master-preset-add-category-btn';
        if (!this.parentDialog.selectedCategory) {
            categoryButton.classList.add('placeholder');
        }
        categoryButton.textContent = this.parentDialog.selectedCategory || 'Click to select category...';

        categoryButton.addEventListener('click', (e) => {
            this.parentDialog.showCategoryDropdown(e);
        });

        return categoryButton;
    }

    /**
     * Creates the rename category button
     * @returns {HTMLElement} Rename button
     */
    createRenameCategoryButton() {
        const renameCategoryBtn = document.createElement('button');
        renameCategoryBtn.className = 'resolution-master-preset-add-rename-category-btn';
        renameCategoryBtn.innerHTML = glyphMarkup("edit");
        renameCategoryBtn.setAttribute("aria-label","Rename category");
        // Tooltip handled by tooltip_manager

        renameCategoryBtn.addEventListener('click', () => {
            this.parentDialog.renameDialogManager.showRenameCategoryDialog(this.parentDialog.selectedCategory);
        });

        return renameCategoryBtn;
    }

    /**
     * Renders the quick add form
     * @param {HTMLElement} container - Container to render into
     */
    renderQuickAddForm(container) {
        const isEditMode = this.parentDialog.editingPresetData !== null;
        const sectionBorderColor = isEditMode ? 'color-mix(in srgb, var(--success, var(--input-text, #ddd)) 50%, transparent)' : 'color-mix(in srgb, var(--foreground, var(--input-text, #ddd)) 30%, transparent)';
        const sectionBgColor = isEditMode ? 'color-mix(in srgb, var(--success, var(--input-text, #ddd)) 10%, transparent)' : 'color-mix(in srgb, var(--foreground, var(--input-text, #ddd)) 10%, transparent)';
        const titleColor = isEditMode ? 'var(--success, var(--input-text, #ddd))' : 'var(--foreground, var(--input-text, #ddd))';
        
        const quickAddSection = document.createElement('div');
        quickAddSection.style.cssText = `
            margin-bottom: 12px;
            padding: 10px;
            background: ${sectionBgColor};
            border: 1px solid ${sectionBorderColor};
            border-radius: 6px;
        `;

        const quickAddTitle = document.createElement('div');
        quickAddTitle.id = 'quick-add-title';
        quickAddTitle.textContent = this.parentDialog.editingPresetData ? `Quick Edit Preset: ${this.parentDialog.editingPresetData.name}` : 'Quick Add Preset';
        quickAddTitle.style.cssText = `color: ${titleColor}; font-size: 13px; font-weight: bold; margin-bottom: 6px;`;
        quickAddSection.appendChild(quickAddTitle);

        const quickAddForm = this.createQuickAddForm();
        quickAddSection.appendChild(quickAddForm);

        container.appendChild(quickAddSection);
    }

    /**
     * Creates the quick add form
     * @returns {HTMLElement} Form element
     */
    createQuickAddForm() {
        const quickAddForm = document.createElement('div');
        quickAddForm.style.cssText = 'display: flex; flex-direction: column; gap: 4px;';

        // Name input with error message
        const nameGroup = this.createNameInput();
        quickAddForm.appendChild(nameGroup);

        // Width and Height in a row
        const dimensionsRow = this.createDimensionsRow();
        quickAddForm.appendChild(dimensionsRow);

        // Preview container for shape visualization
        const previewContainer = this.createPreviewContainer();
        quickAddForm.appendChild(previewContainer);

        // Button container for + and X buttons
        const buttonContainer = this.createButtonContainer();
        quickAddForm.appendChild(buttonContainer);
        this.setupFormValidation(quickAddForm);

        return quickAddForm;
    }

    /**
     * Creates the name input group
     * @returns {HTMLElement} Name group
     */
    createNameInput() {
        const nameGroup = document.createElement('div');
        nameGroup.style.cssText = 'display: flex; flex-direction: column; gap: 4px;';
        
        const nameLabel = document.createElement('label');
        nameLabel.textContent = 'Name';
        nameLabel.style.cssText = 'color: var(--foreground, var(--input-text, #ddd)); font-size: 11px; font-weight: bold;';
        
        const nameInput = document.createElement('input');
        nameInput.id = 'quick-name-input';
        nameInput.type = 'text';
        nameInput.placeholder = 'Preset name';
        nameInput.value = this.parentDialog.editingPresetData ? this.parentDialog.editingPresetData.name : '';
        nameInput.style.cssText = `
            padding: 6px;
            border: 1px solid var(--border, var(--border-color, #666));
            border-radius: 4px;
            background: var(--input, var(--comfy-input-bg, #222));
            color: var(--foreground, var(--input-text, #ddd));
            font-size: 13px;
            outline: none;
        `;
        
        const nameErrorMsg = document.createElement('div');
        nameErrorMsg.id = 'name-error-msg';
        nameErrorMsg.style.cssText = `
            color: var(--destructive, var(--error-text, #f55));
            font-size: 11px;
            margin-top: 2px;
            min-height: 14px;
        `;
        
        nameGroup.appendChild(nameLabel);
        nameGroup.appendChild(nameInput);
        nameGroup.appendChild(nameErrorMsg);
        
        return nameGroup;
    }

    /**
     * Creates the dimensions row (width + height)
     * @returns {HTMLElement} Dimensions row
     */
    createDimensionsRow() {
        const dimensionsRow = document.createElement('div');
        dimensionsRow.style.cssText = 'display: flex; gap: 6px;';

        // Width input
        const widthGroup = this.createDimensionInput('Width', 'quick-width-input', 'width-error-msg', 
            this.parentDialog.editingPresetData ? this.parentDialog.editingPresetData.width : '');
        dimensionsRow.appendChild(widthGroup);

        // Height input
        const heightGroup = this.createDimensionInput('Height', 'quick-height-input', 'height-error-msg',
            this.parentDialog.editingPresetData ? this.parentDialog.editingPresetData.height : '');
        dimensionsRow.appendChild(heightGroup);

        return dimensionsRow;
    }

    /**
     * Creates a dimension input group (width or height)
     */
    createDimensionInput(label, inputId, errorId, value) {
        const group = document.createElement('div');
        group.style.cssText = 'flex: 1; display: flex; flex-direction: column; gap: 4px;';
        
        const labelEl = document.createElement('label');
        labelEl.textContent = label;
        labelEl.style.cssText = 'color: var(--foreground, var(--input-text, #ddd)); font-size: 11px; font-weight: bold;';
        
        const input = document.createElement('input');
        input.id = inputId;
        input.type = 'number';
        input.placeholder = '512';
        input.min = '64';
        input.step = '1';
        input.value = value;
        input.style.cssText = `
            padding: 6px;
            border: 1px solid var(--border, var(--border-color, #666));
            border-radius: 4px;
            background: var(--input, var(--comfy-input-bg, #222));
            color: var(--foreground, var(--input-text, #ddd));
            font-size: 13px;
            outline: none;
        `;
        
        const errorMsg = document.createElement('div');
        errorMsg.id = errorId;
        errorMsg.style.cssText = `
            color: var(--destructive, var(--error-text, #f55));
            font-size: 11px;
            margin-top: 2px;
            min-height: 14px;
        `;
        
        group.appendChild(labelEl);
        group.appendChild(input);
        group.appendChild(errorMsg);
        
        return group;
    }

    /**
     * Creates the preview container
     * @returns {HTMLElement} Preview container
     */
    createPreviewContainer() {
        const previewContainer = document.createElement('div');
        previewContainer.style.cssText = `
            margin-top: 6px;
            padding: 8px;
            background: rgba(0, 0, 0, 0.2);
            border: 1px solid var(--border, var(--border-color, #666));
            border-radius: 4px;
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 6px;
        `;

        const previewLabel = document.createElement('div');
        previewLabel.textContent = 'Preview:';
        const labelColor = this.parentDialog.editingPresetData ? 'var(--success, var(--input-text, #ddd))' : 'var(--foreground, var(--input-text, #ddd))';
        previewLabel.style.cssText = `color: ${labelColor}; font-size: 11px; font-weight: bold;`;

        const previewCanvas = document.createElement('div');
        previewCanvas.id = 'preview-canvas';
        previewCanvas.style.cssText = `
            width: 160px;
            height: 120px;
            display: flex;
            align-items: center;
            justify-content: center;
            position: relative;
        `;

        const previewShape = document.createElement('div');
        previewShape.id = 'preview-shape';
        previewShape.style.cssText = `
            border: 2px solid var(--foreground, var(--input-text, #ddd));
            background: color-mix(in srgb, var(--foreground, var(--input-text, #ddd)) 10%, transparent);
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            transition: all 0.2s;
        `;

        const previewText = document.createElement('div');
        previewText.id = 'preview-text';
        previewText.style.cssText = `
            color: var(--foreground, var(--input-text, #ddd));
            font-size: 11px;
            font-weight: bold;
            text-align: center;
            line-height: 1.4;
        `;

        previewShape.appendChild(previewText);
        previewCanvas.appendChild(previewShape);
        previewContainer.appendChild(previewLabel);
        previewContainer.appendChild(previewCanvas);

        return previewContainer;
    }

    /**
     * Sets up form validation and preview updates
     */
    setupFormValidation(form) {
        const nameInput = form.querySelector('#quick-name-input');
        const widthInput = form.querySelector('#quick-width-input');
        const heightInput = form.querySelector('#quick-height-input');
        
        if (!nameInput || !widthInput || !heightInput) return;

        // Function to update preview shape
        const updatePreviewShape = () => {
            const width = parsePresetDimension(widthInput.value) || 0;
            const height = parsePresetDimension(heightInput.value) || 0;
            const previewShape = form.querySelector('#preview-shape');
            const previewText = form.querySelector('#preview-text');
            const previewCanvas = form.querySelector('#preview-canvas');
            
            if (!previewShape || !previewText) return;
            
            if (width > 0 && height > 0) {
                const maxWidth = 145;
                const maxHeight = 105;
                const scale = Math.min(maxWidth / width, maxHeight / height);
                
                const scaledWidth = width * scale;
                const scaledHeight = height * scale;
                
                previewShape.style.width = `${scaledWidth}px`;
                previewShape.style.height = `${scaledHeight}px`;
                
                const isEditMode = this.parentDialog.editingPresetData !== null;
                const borderColor = isEditMode ? 'var(--success, var(--input-text, #ddd))' : 'var(--foreground, var(--input-text, #ddd))';
                const bgColor = isEditMode ? 'color-mix(in srgb, var(--success, var(--input-text, #ddd)) 10%, transparent)' : 'color-mix(in srgb, var(--foreground, var(--input-text, #ddd)) 10%, transparent)';
                const textColor = isEditMode ? 'var(--success, var(--input-text, #ddd))' : 'var(--foreground, var(--input-text, #ddd))';
                
                previewShape.style.border = `2px solid ${borderColor}`;
                previewShape.style.background = bgColor;
                
                const ratioStr = aspectRatioString(width, height);
                
                previewText.innerHTML = `
                    <div style="color: ${textColor};">${width}×${height}</div>
                    <div style="font-size: 10px; color: var(--muted-foreground, var(--descrip-text, #999));">${ratioStr}</div>
                `;
                
                if (previewCanvas.parentElement) {
                    previewCanvas.parentElement.style.display = 'flex';
                }
            } else {
                if (previewCanvas.parentElement) {
                    previewCanvas.parentElement.style.display = 'none';
                }
            }
        };

        // Validation function
        const validateForm = () => {
            const nameErrorMsg = form.querySelector('#name-error-msg');
            const widthErrorMsg = form.querySelector('#width-error-msg');
            const heightErrorMsg = form.querySelector('#height-error-msg');
            const addButton = form.querySelector('#quick-add-button');
            
            if (!nameErrorMsg || !widthErrorMsg || !heightErrorMsg || !addButton) return;
            
            const enteredName = nameInput.value.trim();
            const width = parsePresetDimension(widthInput.value);
            const height = parsePresetDimension(heightInput.value);
            
            let isValid = true;
            
            // Reset all borders and error messages
            nameInput.style.borderColor = 'var(--border, var(--border-color, #666))';
            widthInput.style.borderColor = 'var(--border, var(--border-color, #666))';
            heightInput.style.borderColor = 'var(--border, var(--border-color, #666))';
            nameErrorMsg.textContent = '';
            widthErrorMsg.textContent = '';
            heightErrorMsg.textContent = '';
            
            // Check if name is empty
            if (!isPresetKey(enteredName) || !isPresetKey(this.parentDialog.selectedCategory)) {
                nameInput.style.borderColor = 'var(--destructive, var(--error-text, #f55))';
                setGlyphLabel(nameErrorMsg, "warning", !enteredName ? 'Name is required' : 'Choose a valid, non-reserved category and preset name', {size:12,after:3});
                isValid = false;
            } else {
                const customPresets = this.parentDialog.manager.getCustomPresets();
                const categoryPresets = customPresets[this.parentDialog.selectedCategory] || {};
                const nameExists = Object.keys(categoryPresets).includes(enteredName);
                
                if (this.parentDialog.editingPresetName) {
                    if (enteredName !== this.parentDialog.editingPresetName && nameExists) {
                        nameInput.style.borderColor = 'var(--destructive, var(--error-text, #f55))';
                        setGlyphLabel(nameErrorMsg, "warning", `Preset "${enteredName}" already exists`, {size:12,after:3});
                        isValid = false;
                    }
                } else {
                    if (nameExists) {
                        nameInput.style.borderColor = 'var(--destructive, var(--error-text, #f55))';
                        setGlyphLabel(nameErrorMsg, "warning", `Preset "${enteredName}" already exists`, {size:12,after:3});
                        isValid = false;
                    }
                }
            }
            
            // Check width
            if (!width || width < 64) {
                widthInput.style.borderColor = 'var(--destructive, var(--error-text, #f55))';
                setGlyphLabel(widthErrorMsg, "warning", 'Width must be a whole number of at least 64px', {size:12,after:3});
                isValid = false;
            }
            
            // Check height
            if (!height || height < 64) {
                heightInput.style.borderColor = 'var(--destructive, var(--error-text, #f55))';
                setGlyphLabel(heightErrorMsg, "warning", 'Height must be a whole number of at least 64px', {size:12,after:3});
                isValid = false;
            }
            
            // Update button state
            if (isValid) {
                addButton.disabled = false;
                addButton.style.background = 'var(--foreground, var(--input-text, #ddd))';
                addButton.style.color = 'var(--background, var(--bg-color, #222))';
                addButton.style.cursor = 'pointer';
                addButton.style.opacity = '1';
            } else {
                addButton.disabled = true;
                addButton.style.background = 'var(--border, var(--border-color, #666))';
                addButton.style.color = 'var(--muted-foreground, var(--descrip-text, #999))';
                addButton.style.cursor = 'not-allowed';
                addButton.style.opacity = '0.5';
            }
        };
        
        // Add event listeners
        nameInput.addEventListener('input', validateForm);
        widthInput.addEventListener('input', () => {
            validateForm();
            updatePreviewShape();
        });
        heightInput.addEventListener('input', () => {
            validateForm();
            updatePreviewShape();
        });

        // Initial validation and preview
        validateForm();
        updatePreviewShape();
    }

    /**
     * Creates the button container (add/OK and cancel buttons)
     * @returns {HTMLElement} Button container
     */
    createButtonContainer() {
        const buttonContainer = document.createElement('div');
        buttonContainer.style.cssText = 'display: flex; flex-direction: row; gap: 4px;';

        const isEditMode = this.parentDialog.editingPresetData !== null;
        
        // Add/OK button
        const addButton = document.createElement('button');
        addButton.id = 'quick-add-button';
        addButton.textContent = isEditMode ? 'OK' : '+';
        addButton.setAttribute('aria-label', isEditMode ? 'Save preset' : 'Add preset');
        // Tooltip handled by tooltip_manager
        const buttonFontSize = isEditMode ? '14px' : '20px';
        
        addButton.style.cssText = `
            padding: 6px 12px;
            border: none;
            border-radius: 4px;
            background: var(--foreground, var(--input-text, #ddd));
            color: var(--background, var(--bg-color, #222));
            font-size: ${buttonFontSize};
            font-weight: bold;
            cursor: pointer;
            transition: all 0.2s;
        `;
        addButton.addEventListener('click', () => this.parentDialog.quickAddPreset());
        addButton.addEventListener('mouseenter', () => {
            if (!addButton.disabled) {
                addButton.style.background = 'var(--foreground, var(--input-text, #ddd))';
            }
        });
        addButton.addEventListener('mouseleave', () => {
            if (!addButton.disabled) {
                addButton.style.background = 'var(--foreground, var(--input-text, #ddd))';
            }
        });
        buttonContainer.appendChild(addButton);

        // Cancel button (only visible when editing)
        if (this.parentDialog.editingPresetName) {
            const cancelButton = document.createElement('button');
            cancelButton.textContent = '✕';
            cancelButton.setAttribute('aria-label', 'Cancel preset edit');
            // Tooltip handled by tooltip_manager
            cancelButton.style.cssText = `
                padding: 4px 12px;
                border: 1px solid var(--border, var(--border-color, #666));
                border-radius: 4px;
                background: color-mix(in srgb, var(--foreground, var(--input-text, #ddd)) 10%, transparent);
                color: var(--foreground, var(--input-text, #ddd));
                font-size: 14px;
                font-weight: bold;
                cursor: pointer;
                transition: all 0.2s;
            `;
            cancelButton.addEventListener('click', () => this.parentDialog.cancelEdit());
            cancelButton.addEventListener('mouseenter', () => {
                cancelButton.style.background = 'color-mix(in srgb, var(--foreground, var(--input-text, #ddd)) 20%, transparent)';
                cancelButton.style.borderColor = 'var(--muted-foreground, var(--descrip-text, #999))';
            });
            cancelButton.addEventListener('mouseleave', () => {
                cancelButton.style.background = 'color-mix(in srgb, var(--foreground, var(--input-text, #ddd)) 10%, transparent)';
                cancelButton.style.borderColor = 'var(--border, var(--border-color, #666))';
            });
            buttonContainer.appendChild(cancelButton);
        }

        return buttonContainer;
    }

    /**
     * Renders the preset preview section
     * @param {HTMLElement} container - Container to render into
     */
    renderPresetPreview(container) {
        this.parentDialog.presetPreviewContainer = document.createElement('div');
        this.parentDialog.presetPreviewContainer.id = 'preset-preview';
        this.parentDialog.presetPreviewContainer.style.cssText = `
            margin-top: 12px;
            padding: 10px;
            background: rgba(0, 0, 0, 0.2);
            border: 1px solid var(--border, var(--border-color, #666));
            border-radius: 6px;
            max-height: 550px;
            display: flex;
            flex-direction: column;
        `;

        const previewTitle = document.createElement('div');
        previewTitle.textContent = `Presets in "${this.parentDialog.selectedCategory}"`;
        previewTitle.style.cssText = `
            color: var(--foreground, var(--input-text, #ddd));
            font-size: 13px;
            font-weight: bold;
            margin-bottom: 8px;
            padding-bottom: 6px;
            border-bottom: 1px solid var(--border, var(--border-color, #666));
        `;
        this.parentDialog.presetPreviewContainer.appendChild(previewTitle);

        const presetsGrid = document.createElement('div');
        presetsGrid.id = 'presets-grid';
        presetsGrid.style.cssText = `
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
            gap: 8px;
        `;
        this.parentDialog.presetPreviewContainer.appendChild(presetsGrid);
        
        // Store reference
        this.parentDialog.presetsGrid = presetsGrid;

        container.appendChild(this.parentDialog.presetPreviewContainer);

        // Update preview
        this.parentDialog.updatePresetPreview();
    }

    /**
     * Build the live preset column, using the shared ratio geometry.
     */
    createRatioColumn(ratio, presetList) {
        const column = document.createElement('div');
        column.className = 'resolution-master-aspect-ratio-column';
        const firstPreset = presetList[0];
        const icon = document.createElement('div');
        icon.className = 'resolution-master-aspect-ratio-column-icon';
        icon.appendChild(AspectRatioUtils.createAspectRatioSilhouette(firstPreset?.width, firstPreset?.height));
        column.appendChild(icon);

        const title = document.createElement('div');
        title.className = 'resolution-master-aspect-ratio-column-title';
        title.textContent = ratio;
        column.appendChild(title);

        const list = document.createElement('div');
        list.className = 'resolution-master-aspect-ratio-column-list';
        for (const preset of presetList) list.appendChild(this.createPresetItemForColumn(preset));
        column.appendChild(list);
        return column;
    }

    /**
     * Creates a preset item for the column view
     */
    createPresetItemForColumn(preset) {
        const presetItem = document.createElement('div');
        presetItem.className = 'resolution-master-aspect-ratio-preset-item resolution-master-aspect-ratio-preset-item-column' + (preset.isHidden ? ' resolution-master-preset-is-hidden' : '');
        // Preset name with custom icon if applicable
        const nameDiv = document.createElement('div');
        nameDiv.className = 'resolution-master-aspect-ratio-preset-item-name';
        nameDiv.textContent = preset.name;
        if (preset.isCustom) {
            const marker = document.createElement('span');
            marker.className = 'resolution-master-aspect-ratio-preset-custom-icon';
            marker.innerHTML = glyphMarkup("custom",{size:12});
            nameDiv.appendChild(marker);
        }
        
        // Dimensions below name
        const dimensionsDiv = document.createElement('div');
        dimensionsDiv.className = 'resolution-master-aspect-ratio-preset-item-dims';
        dimensionsDiv.textContent = `${preset.width}×${preset.height}`;

        // Action button
        if (preset.isCustom) {
            const deleteBtn = this.createDeleteButton(preset);
            presetItem.appendChild(deleteBtn);
        } else {
            const toggleBtn = this.createToggleButton(preset);
            presetItem.appendChild(toggleBtn);
        }

        presetItem.appendChild(nameDiv);
        presetItem.appendChild(dimensionsDiv);

        // Click to load preset values into quick add form
        presetItem.addEventListener('click', () => {
            if (preset.isCustom) {
                this.parentDialog.editingPresetName = preset.name;
                this.parentDialog.editingPresetData = {
                    name: preset.name,
                    width: preset.width,
                    height: preset.height
                };
            } else {
                this.parentDialog.editingPresetName = null;
                this.parentDialog.editingPresetData = {
                    name: preset.name,
                    width: preset.width,
                    height: preset.height
                };
            }
            
            this.parentDialog.renderDialog();
        });

        return presetItem;
    }

    /**
     * Creates delete button for custom preset
     */
    createDeleteButton(preset) {
        const deleteBtn = document.createElement('button');
        deleteBtn.className = 'resolution-master-aspect-ratio-preset-action-btn delete';
        // Tooltip handled by tooltip_manager
        
        deleteBtn.innerHTML = glyphMarkup("delete");
        deleteBtn.setAttribute("aria-label","Delete custom preset");

        deleteBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (confirm(`Delete custom preset "${preset.name}"?`)) {
                const m=this.parentDialog.manager;
                if(!m.deletePreset(this.parentDialog.selectedCategory,preset.name)){alert(m.lastError||'Could not delete preset.');return;}
                this.parentDialog.updatePresetPreview();
                this.parentDialog.attachTooltips(); // Re-attach tooltips to new DOM elements
            }
        });
        
        return deleteBtn;
    }

    /**
     * Creates toggle button for built-in preset
     */
    createToggleButton(preset) {
        const isHidden = this.parentDialog.manager.isBuiltInPresetHidden(this.parentDialog.selectedCategory, preset.name);
        
        const toggleBtn = document.createElement('button');
        toggleBtn.className = 'resolution-master-aspect-ratio-preset-action-btn' + (isHidden ? ' unhide' : ' hide');
        // Tooltip handled by tooltip_manager
        
        toggleBtn.innerHTML = glyphMarkup("delete");
        toggleBtn.setAttribute("aria-label",isHidden ? "Unhide built-in preset" : "Hide built-in preset");

        toggleBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const m=this.parentDialog.manager;
            m.toggleBuiltInPresetVisibility(this.parentDialog.selectedCategory,preset.name);
            if(m.lastError){alert(m.lastError);return;}
            this.parentDialog.updatePresetPreview();
            this.parentDialog.attachTooltips(); // Re-attach tooltips to new DOM elements
        });
        
        return toggleBtn;
    }
}
