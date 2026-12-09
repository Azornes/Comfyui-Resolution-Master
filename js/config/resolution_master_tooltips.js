export const tooltips = {
    compactToggleBtn: "Switch between compact and expanded workspace without changing settings.",
    // Primary controls
    swapBtn: "Swap width and height.",
    
    // Output value areas (editable)
    widthValueArea: "Click to enter width manually.",
    heightValueArea: "Click to enter height manually.",
    batchSizeValueArea: "Click to set how many images to create in one batch.",
    
    // Scaling controls (buttons and dropdowns only)
    upscaleRadio: "Use this multiplier for the Rescale Factor output.",
    scaleValueArea: "Click to enter a scale multiplier, for example 2 or /2.",
    
    resolutionDropdown: "Choose the equivalent pixel count of a 16:9 resolution, preserving the base aspect ratio.",
    resolutionRadio: "Use the selected p-resolution for the Rescale Factor output.",
    resolutionValueArea: "Click to enter a scale value. Resolution Master will convert it to a p-resolution.",
    
    megapixelsRadio: "Use the megapixel target for the Rescale Factor output.",
    megapixelsValueArea: "Click to enter the target megapixels.",
    
    // Auto-detect controls
    autoDetectToggle: "Detect the size from the connected input image.",
    autoFitBtn: "Fit the current size to the closest preset now.",
    autoFitCheckbox: "When a new image is detected, fit it to the closest preset automatically.",
    autoResizeBtn: "Resize the current size using the selected scaling mode now.",
    autoResizeCheckbox: "When a new image is detected, resize it automatically using the selected scaling mode.",
    detectedInfo: "Click to use the detected image size directly.",
    
    // Preset controls
    presetDropdown: "Choose a resolution preset.",
    managePresetsBtn: "Open the preset manager to add, edit, hide, or delete presets.",
    compactHelpBtn: "Open shortcuts and the project link.",
    
    // Reference workspace
    widthLockBtn: "Keep the exact current width across all sizing operations.",
    heightLockBtn: "Keep the exact current height across all sizing operations.",
    aspectLockBtn: "Keep the requested aspect ratio across all sizing operations, within the native grid tolerance.",
    megapixelLockBtn: "Keep the requested pixel budget across all sizing operations, within the native grid tolerance.",
    baseMPValueArea: "Enter the base resolution target (0.1–30 MP). This does not change the scaling target.",
    baseMPSlider: "Adjust the base pixel count independently of aspect ratio.",
    formatCustomBtn: "Enter a custom aspect ratio, for example 5:4.",
    formatHandleX: "Drag horizontally to change aspect ratio.",
    formatHandleLeft: "Drag horizontally to change aspect ratio.",
    formatHandleY: "Drag vertically to change aspect ratio.",
    formatHandleBottom: "Drag vertically to change aspect ratio.",
    menuBtn: "Open preset management, resolution locks, focus mode and help.",
    headerLatValueArea: "Choose manual 4x8, Flux.2 128x16 or Auto (native MODEL at execution; 4x8 without MODEL). Native execution resolves the original sizing request on the effective grid. Width, Height and latent geometry agree.",
    liveHeaderBtn: "Apply detected dimensions."
};

// Tooltips for Preset Manager Dialog
export const presetManagerTooltips = {
    // Footer buttons
    'add-preset-btn': 'Add a custom resolution preset.',
    'delete-selected-btn': 'Delete the selected custom presets. Use Shift+Click to select a range.',
    'import-btn': 'Merge presets from a JSON file; if stored data is damaged, confirm an explicit replacement instead.',
    'export-btn': 'Export your custom presets and hidden built-in presets to a JSON file.',
    'edit-json-btn': 'Edit the full preset configuration as JSON.',
    'back-btn': 'Return to the preset list.',
    
    // Add/Edit view
    'category-select-btn': 'Choose an existing category or type a new one.',
    'resolution-master-preset-add-rename-category-btn': 'Rename the selected category.',
    'quick-add-button': 'Add this preset or save the current preset changes.',
    
    // List view
    'resolution-master-preset-list-edit-btn': 'Edit this preset.',
    'resolution-master-preset-list-delete-btn': 'Delete this custom preset.',
    'resolution-master-preset-list-edit-category-btn': 'Open this category for adding or editing presets.',
    'resolution-master-preset-list-category-header': 'Drag to reorder categories.',
    'resolution-master-preset-list-category-name': 'Double-click to rename this category.',
    'resolution-master-preset-list-name': 'Double-click to rename this preset.',
    'resolution-master-preset-list-checkbox': 'Select this preset for bulk deletion.',
    'resolution-master-preset-list-clone-handle': 'Drag to duplicate this preset.',
    'resolution-master-aspect-ratio-preset-action-btn': {
        'delete': 'Delete this custom preset.',
        'hide': 'Hide this built-in preset from the main preset list.',
        'unhide': 'Show this built-in preset in the main preset list again.'
    },
    
    // JSON Editor Dialog
    'json-editor-close-btn': 'Close the JSON editor without saving.',
    'json-editor-cancel-btn': 'Discard changes and close the editor.',
    'json-editor-apply-btn': 'Apply this JSON and replace the current preset configuration.'
};
