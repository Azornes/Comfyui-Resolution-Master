// custom_presets_manager.js - Manages custom user presets with persistence
import { createModuleLogger } from "../log_system/log_funcs.js";

const log = createModuleLogger('custom_presets_manager');

// Keep the existing plain-object JSON/API contract. Reject keys that could
// traverse or shadow object prototypes at every storage ingress.
export function isPresetKey(value) {
    return typeof value === "string" && value.trim().length > 0 &&
        value !== "prototype" && !Object.hasOwn(Object.prototype, value);
}
const isRecord = value => value !== null && typeof value === "object" && !Array.isArray(value);
const own = (record, key) => isRecord(record) && Object.hasOwn(record, key);
const dimension = value => Number.isSafeInteger(value) && value > 0;

function normalizePresetData(data) {
    if (!isRecord(data)) throw new Error("Invalid preset document");
    // Preserve legacy direct-category JSON and the existing wrapped format.
    const wrapped = own(data, "customPresets");
    const presets = wrapped ? data.customPresets : data;
    const hidden = wrapped && own(data, "hiddenBuiltInPresets") ? data.hiddenBuiltInPresets : {};
    if (!isRecord(presets) || !isRecord(hidden)) throw new Error("Invalid preset collections");
    const customPresets = {}, hiddenBuiltInPresets = {};
    for (const [category, entries] of Object.entries(presets)) {
        if (!isPresetKey(category) || !isRecord(entries)) throw new Error("Invalid category");
        const normalized = {};
        for (const [name, dims] of Object.entries(entries)) {
            if (!isPresetKey(name) || !isRecord(dims) || !own(dims,"width") || !own(dims,"height") ||
                !dimension(dims.width) || !dimension(dims.height)) throw new Error("Invalid preset");
            normalized[name] = {width:dims.width,height:dims.height};
        }
        if (Object.keys(normalized).length) customPresets[category] = normalized;
    }
    for (const [category, names] of Object.entries(hidden)) {
        if (!isPresetKey(category) || !Array.isArray(names) || !names.every(isPresetKey)) {
            throw new Error("Invalid hidden preset collection");
        }
        if (names.length) hiddenBuiltInPresets[category] = [...new Set(names)];
    }
    return {customPresets,hiddenBuiltInPresets};
}


/**
 * Reorders keys in an object by moving one entry to a new index.
 *
 * @param {Object} obj - Source dictionary object
 * @param {string} key - Key of the entry to move
 * @param {number} newIndex - Target index
 * @returns {Object|null} Reordered object or null if key not found
 */
export function reorderObjectEntries(obj, key, newIndex) {
    if (!obj || typeof obj !== 'object') return null;
    const entries = Object.entries(obj);
    const currentIndex = entries.findIndex(([k]) => k === key);
    if (currentIndex === -1) return null;
    const [movedEntry] = entries.splice(currentIndex, 1);
    entries.splice(Math.max(0, Math.min(entries.length, newIndex)), 0, movedEntry);
    return Object.fromEntries(entries);
}

/**
 * Updates a key and/or value in an object while strictly preserving entry order.
 *
 * @param {Object} obj - Source dictionary object
 * @param {string} oldKey - Existing key
 * @param {string} newKey - New key name
 * @param {Function} [valueUpdater] - Optional transformer function receiving current value
 * @returns {Object|null} Updated object or null if oldKey not found
 */
export function updateObjectKeyOrderPreserved(obj, oldKey, newKey, valueUpdater = (v) => v) {
    if (!obj || typeof obj !== 'object') return null;
    const entries = Object.entries(obj);
    const index = entries.findIndex(([k]) => k === oldKey);
    if (index === -1) return null;
    entries[index] = [newKey, valueUpdater(entries[index][1])];
    return Object.fromEntries(entries);
}

export class CustomPresetsManager {
    constructor(resolutionMasterInstance) {
        this.rm = resolutionMasterInstance;
        this.customPresets = {};
        this.hiddenBuiltInPresets = {};
        this.loadCustomPresets();
    }
    
    /**
     * Loads custom presets from node properties
     */
    loadCustomPresets() {
        try {
            const json = this.rm.node.properties.customPresetsJSON;
            const state = normalizePresetData(json ? JSON.parse(json) : {});
            this.customPresets = state.customPresets;
            this.hiddenBuiltInPresets = state.hiddenBuiltInPresets;
        } catch (error) {
            // Do not overwrite an invalid persisted workflow on load.
            log.error("Error loading custom presets:", error);
            this.customPresets = {};
            this.hiddenBuiltInPresets = {};
        }
    }

    /**
     * Saves custom presets to node properties
     */
    saveCustomPresets() {
        try {
            // Clean up empty categories before saving
            this.cleanEmptyCategories();
            
            const data = {
                customPresets: this.customPresets,
                hiddenBuiltInPresets: this.hiddenBuiltInPresets
            };
            this.rm.node.properties.customPresetsJSON = JSON.stringify(data);
            this.rm.reconcileExactPreset?.();
            log.debug('Saved custom presets and hidden built-in presets to node properties');
        } catch (error) {
            log.error('Error saving custom presets:', error);
        }
    }
    
    /**
     * Removes empty categories from customPresets
     */
    cleanEmptyCategories() {
        Object.keys(this.customPresets).forEach(category => {
            if (!this.customPresets[category] || 
                typeof this.customPresets[category] !== 'object' ||
                Object.keys(this.customPresets[category]).length === 0) {
                delete this.customPresets[category];
                log.debug(`Removed empty category: ${category}`);
            }
        });
    }
    
    /**
     * Gets all custom presets
     * @returns {Object} Custom presets object
     */
    getCustomPresets() {
        return this.customPresets;
    }
    
    /**
     * Gets merged presets (built-in + custom)
     * Custom presets OVERRIDE built-in presets with the same name
     * Hidden built-in presets are retained and marked for Preset Manager use
     * @param {Object} builtInPresets - Built-in preset categories
     * @returns {Object} Merged presets with custom indicator and hidden flag
     */
    getMergedPresets(builtInPresets) {
        // Start with deep copy of built-in presets
        const merged = {};
        
        // First, copy all built-in presets (including hidden ones, but mark them)
        Object.entries(builtInPresets).forEach(([categoryName, presets]) => {
            merged[categoryName] = {};
            Object.entries(presets).forEach(([presetName, dimensions]) => {
                // Mark as hidden if in hiddenBuiltInPresets list
                const isHidden = this.isBuiltInPresetHidden(categoryName, presetName);
                
                merged[categoryName][presetName] = {
                    width: dimensions.width,
                    height: dimensions.height,
                    isCustom: false,
                    isHidden: isHidden
                };
            });
        });
        
        // Then, add/override with custom presets
        Object.entries(this.customPresets).forEach(([categoryName, presets]) => {
            if (!merged[categoryName]) {
                // New custom category
                merged[categoryName] = {};
            }
            
            Object.entries(presets).forEach(([presetName, dimensions]) => {
                // This will override built-in preset if it exists
                merged[categoryName][presetName] = {
                    width: dimensions.width,
                    height: dimensions.height,
                    isCustom: true,
                    isHidden: false,
                    originalCategory: categoryName
                };
            });
        });
        
        return merged;
    }
    
    /**
     * Adds a new preset or updates existing one
     * @param {string} category - Category name
     * @param {string} name - Preset name
     * @param {number} width - Width value
     * @param {number} height - Height value
     * @returns {boolean} Success status
     */
    addPreset(category, name, width, height) {
        try {
            if (!isPresetKey(category) || !isPresetKey(name) || !dimension(Number(width)) || !dimension(Number(height))) return false;
            if (!this.customPresets[category]) {
                this.customPresets[category] = {};
            }
            
            this.customPresets[category][name] = {
                width: Number(width),
                height: Number(height)
            };
            
            this.saveCustomPresets();
            log.debug(`Added/Updated preset: ${category}/${name} (${width}x${height})`);
            return true;
        } catch (error) {
            log.error('Error adding preset:', error);
            return false;
        }
    }
    
    /**
     * Deletes a preset
     * @param {string} category - Category name
     * @param {string} name - Preset name
     * @returns {boolean} Success status
     */
    deletePreset(category, name) {
        try {
            if (![category,name].every(isPresetKey)) return false;
            if (this.customPresets[category] && this.customPresets[category][name]) {
                delete this.customPresets[category][name];
                
                // Remove category if empty
                if (Object.keys(this.customPresets[category]).length === 0) {
                    delete this.customPresets[category];
                }
                
                this.saveCustomPresets();
                log.debug(`Deleted preset: ${category}/${name}`);
                return true;
            }
            return false;
        } catch (error) {
            log.error('Error deleting preset:', error);
            return false;
        }
    }
    
    /**
     * Updates a preset (name and/or dimensions) while preserving its position in the list
     * @param {string} category - Category name
     * @param {string} oldName - Current preset name
     * @param {string} newName - New preset name
     * @param {number} width - New width value
     * @param {number} height - New height value
     * @returns {boolean} Success status
     */
    updatePreset(category, oldName, newName, width, height) {
        try {
            if (![category,oldName,newName].every(isPresetKey) || !dimension(Number(width)) || !dimension(Number(height))) return false;
            if (!this.customPresets[category] || !this.customPresets[category][oldName]) {
                log.warn(`Preset ${category}/${oldName} does not exist`);
                return false;
            }
            
            // If both name and dimensions are the same, no update needed
            const oldPreset = this.customPresets[category][oldName];
            if (oldName === newName && 
                oldPreset.width === Number(width) && 
                oldPreset.height === Number(height)) {
                return true;
            }
            
            // Check if new name already exists (and it's not the same preset)
            if (oldName !== newName && this.customPresets[category][newName]) {
                log.warn(`Preset ${category}/${newName} already exists`);
                return false;
            }

            const updatedCategory = updateObjectKeyOrderPreserved(
                this.customPresets[category],
                oldName,
                newName,
                () => ({
                    width: Number(width),
                    height: Number(height)
                })
            );

            if (!updatedCategory) {
                log.warn(`Preset ${category}/${oldName} not found in entries`);
                return false;
            }

            this.customPresets[category] = updatedCategory;
            this.saveCustomPresets();
            log.debug(`Updated preset: ${category}/${oldName} -> ${newName} (${width}x${height})`);
            return true;
        } catch (error) {
            log.error('Error updating preset:', error);
            return false;
        }
    }
    
    /**
     * Renames a category while preserving its position in the list
     * @param {string} oldName - Current category name
     * @param {string} newName - New category name
     * @returns {boolean} Success status
     */
    renameCategory(oldName, newName) {
        // Validate input
        if (!isPresetKey(oldName) || typeof newName !== "string") return false;
        const trimmedNewName = newName.trim();
        if (!isPresetKey(trimmedNewName)) {
            log.warn('New category name cannot be empty');
            return false;
        }

        // Check if old category exists
        if (!this.customPresets[oldName]) {
            log.warn(`Category ${oldName} does not exist`);
            return false;
        }

        // Check if new name already exists (and it's not the same category)
        if (oldName !== trimmedNewName && this.customPresets[trimmedNewName]) {
            log.warn(`Category ${trimmedNewName} already exists`);
            return false;
        }

        // If names are the same (after trim), no change needed
        if (oldName === trimmedNewName) {
            return true;
        }

        const updated = updateObjectKeyOrderPreserved(
            this.customPresets,
            oldName,
            trimmedNewName
        );

        if (!updated) {
            log.warn(`Category ${oldName} not found in entries`);
            return false;
        }

        this.customPresets = updated;
        this.saveCustomPresets();
        log.debug(`Renamed category: ${oldName} -> ${trimmedNewName}`);
        return true;
    }
    
    /**
     * Duplicates a preset (works with both built-in and custom)
     * @param {string} sourceCategory - Source category name
     * @param {string} sourceName - Source preset name
     * @param {string} targetCategory - Target category name
     * @param {string} targetName - Target preset name
     * @param {Object} builtInPresets - Built-in presets to check
     * @returns {boolean} Success status
     */
    duplicatePreset(sourceCategory, sourceName, targetCategory, targetName, builtInPresets) {
        try {
            if (![sourceCategory,sourceName,targetCategory,targetName].every(isPresetKey)) return false;
            let sourcePreset = null;
            
            // Check custom presets first
            if (this.customPresets[sourceCategory] && this.customPresets[sourceCategory][sourceName]) {
                sourcePreset = this.customPresets[sourceCategory][sourceName];
            }
            // Check built-in presets
            else if (own(builtInPresets,sourceCategory) && own(builtInPresets[sourceCategory],sourceName)) {
                sourcePreset = builtInPresets[sourceCategory][sourceName];
            }
            
            if (sourcePreset) {
                return this.addPreset(targetCategory, targetName, sourcePreset.width, sourcePreset.height);
            }
            
            return false;
        } catch (error) {
            log.error('Error duplicating preset:', error);
            return false;
        }
    }
    
    /**
     * Exports custom presets and hidden built-in presets to JSON string
     * @returns {string} JSON string of custom presets and hidden built-in presets
     */
    exportToJSON() {
        try {
            const data = {
                customPresets: this.customPresets,
                hiddenBuiltInPresets: this.hiddenBuiltInPresets
            };
            return JSON.stringify(data, null, 2);
        } catch (error) {
            log.error('Error exporting presets:', error);
            return null;
        }
    }
    
    /**
     * Imports presets from JSON string
     * Supports both old format (direct presets) and new format (with customPresets and hiddenBuiltInPresets)
     * @param {string} jsonString - JSON string to import
     * @param {boolean} merge - If true, merge with existing. If false, replace.
     * @returns {boolean} Success status
     */
    importFromJSON(jsonString, merge = true) {
        try {
            // Validate and normalize the complete document before touching
            // live state. Merge into detached, normalized collections.
            const incoming = normalizePresetData(JSON.parse(jsonString));
            const next = merge ? normalizePresetData({
                customPresets:this.customPresets,hiddenBuiltInPresets:this.hiddenBuiltInPresets
            }) : incoming;
            if (merge) {
                for (const [category, entries] of Object.entries(incoming.customPresets)) {
                    next.customPresets[category] = {...(next.customPresets[category] || {}),...entries};
                }
                for (const [category, names] of Object.entries(incoming.hiddenBuiltInPresets)) {
                    next.hiddenBuiltInPresets[category] = [...new Set([...(next.hiddenBuiltInPresets[category] || []),...names])];
                }
            }
            const serialized = JSON.stringify(next);
            // Persist first; if the assignment throws, live state is untouched.
            this.rm.node.properties.customPresetsJSON = serialized;
            this.customPresets = next.customPresets;
            this.hiddenBuiltInPresets = next.hiddenBuiltInPresets;
            try { this.rm.reconcileExactPreset?.(); }
            catch (error) { log.error("Preset reconciliation failed after import:",error); }
            return true;
        } catch (error) {
            log.error("Error importing presets:", error);
            return false;
        }
    }

    /**
     * Clears all custom presets
     * @returns {boolean} Success status
     */
    clearAllPresets() {
        try {
            this.customPresets = {};
            this.saveCustomPresets();
            log.debug('Cleared all custom presets');
            return true;
        } catch (error) {
            log.error('Error clearing presets:', error);
            return false;
        }
    }
    
    /**
     * Gets preset count statistics
     * @returns {Object} Statistics object
     */
    getStatistics() {
        let totalCategories = 0;
        let totalPresets = 0;
        
        Object.entries(this.customPresets).forEach(([category, presets]) => {
            totalCategories++;
            totalPresets += Object.keys(presets).length;
        });
        
        return {
            categories: totalCategories,
            presets: totalPresets
        };
    }
    
    /**
     * Checks if a preset name exists in a category
     * @param {string} category - Category name
     * @param {string} name - Preset name
     * @returns {boolean} True if exists
     */
    presetExists(category, name) {
        return isPresetKey(category) && isPresetKey(name) && own(this.customPresets,category) && own(this.customPresets[category],name);
    }
    
    /**
     * Checks if a category exists
     * @param {string} category - Category name
     * @returns {boolean} True if exists
     */
    categoryExists(category) {
        return isPresetKey(category) && own(this.customPresets,category);
    }
    
    /**
     * Checks if a preset is a custom preset (vs built-in)
     * @param {string} category - Category name
     * @param {string} name - Preset name
     * @returns {boolean} True if custom preset
     */
    isCustomPreset(category, name) {
        return this.presetExists(category, name);
    }
    
    /**
     * Reorders categories by moving one category to a new position
     * @param {string} categoryName - Category to move
     * @param {number} newIndex - New position index
     * @returns {boolean} Success status
     */
    reorderCategories(categoryName, newIndex) {
        try {
            if (!isPresetKey(categoryName) || !Number.isInteger(newIndex)) return false;
            const reordered = reorderObjectEntries(this.customPresets, categoryName, newIndex);
            if (!reordered) {
                log.warn(`Category ${categoryName} not found`);
                return false;
            }

            this.customPresets = reordered;
            this.saveCustomPresets();
            log.debug(`Reordered category ${categoryName} to index ${newIndex}`);
            return true;
        } catch (error) {
            log.error('Error reordering categories:', error);
            return false;
        }
    }
    
    /**
     * Reorders presets within a category
     * @param {string} category - Category name
     * @param {string} presetName - Preset to move
     * @param {number} newIndex - New position index
     * @returns {boolean} Success status
     */
    reorderPresets(category, presetName, newIndex) {
        try {
            if (![category,presetName].every(isPresetKey) || !Number.isInteger(newIndex)) return false;
            if (!this.customPresets[category]) {
                log.warn(`Category ${category} not found`);
                return false;
            }

            const reordered = reorderObjectEntries(this.customPresets[category], presetName, newIndex);
            if (!reordered) {
                log.warn(`Preset ${presetName} not found in category ${category}`);
                return false;
            }

            this.customPresets[category] = reordered;
            this.saveCustomPresets();
            log.debug(`Reordered preset ${category}/${presetName} to index ${newIndex}`);
            return true;
        } catch (error) {
            log.error('Error reordering presets:', error);
            return false;
        }
    }
    
    /**
     * Moves a preset from one category to another
     * @param {string} sourceCategory - Source category name
     * @param {string} presetName - Preset name to move
     * @param {string} targetCategory - Target category name
     * @param {number} targetIndex - Index in target category (optional, defaults to end)
     * @returns {boolean} Success status
     */
    movePreset(sourceCategory, presetName, targetCategory, targetIndex = -1) {
        try {
            if (![sourceCategory,presetName,targetCategory].every(isPresetKey) || !Number.isInteger(targetIndex) || sourceCategory === targetCategory) return false;
            // Check if source preset exists
            if (!this.customPresets[sourceCategory] || !this.customPresets[sourceCategory][presetName]) {
                log.warn(`Source preset ${sourceCategory}/${presetName} not found`);
                return false;
            }
            
            // Get the preset data
            const presetData = this.customPresets[sourceCategory][presetName];
            
            // Create target category if it doesn't exist
            if (!this.customPresets[targetCategory]) {
                this.customPresets[targetCategory] = {};
            }
            
            // Check if preset with same name already exists in target
            if (this.customPresets[targetCategory][presetName]) {
                log.warn(`Preset ${presetName} already exists in category ${targetCategory}`);
                return false;
            }
            
            // Convert target category to array for insertion at specific index
            const targetEntries = Object.entries(this.customPresets[targetCategory]);
            
            // Insert at specified index (or end if -1)
            if (targetIndex === -1 || targetIndex >= targetEntries.length) {
                targetEntries.push([presetName, presetData]);
            } else {
                targetEntries.splice(targetIndex, 0, [presetName, presetData]);
            }
            
            // Rebuild target category
            this.customPresets[targetCategory] = Object.fromEntries(targetEntries);
            
            // Remove from source category
            delete this.customPresets[sourceCategory][presetName];
            
            // Remove source category if empty
            if (Object.keys(this.customPresets[sourceCategory]).length === 0) {
                delete this.customPresets[sourceCategory];
            }
            
            this.saveCustomPresets();
            log.debug(`Moved preset ${presetName} from ${sourceCategory} to ${targetCategory} at index ${targetIndex}`);
            return true;
        } catch (error) {
            log.error('Error moving preset:', error);
            return false;
        }
    }
    
    /**
     * Gets all hidden built-in presets
     * @returns {Object} Hidden built-in presets object
     */
    getHiddenBuiltInPresets() {
        return this.hiddenBuiltInPresets;
    }
    
    /**
     * Checks if a built-in preset is hidden
     * @param {string} category - Category name
     * @param {string} name - Preset name
     * @returns {boolean} True if hidden
     */
    isBuiltInPresetHidden(category, name) {
        return isPresetKey(category) && isPresetKey(name) && own(this.hiddenBuiltInPresets,category) && this.hiddenBuiltInPresets[category].includes(name);
    }
    
    /**
     * Toggles visibility of a built-in preset (hide/unhide)
     * @param {string} category - Category name
     * @param {string} name - Preset name
     * @returns {boolean} New visibility state (true = now hidden, false = now visible)
     */
    toggleBuiltInPresetVisibility(category, name) {
        try {
            if (![category,name].every(isPresetKey)) return false;
            if (!this.hiddenBuiltInPresets[category]) {
                this.hiddenBuiltInPresets[category] = [];
            }
            
            const index = this.hiddenBuiltInPresets[category].indexOf(name);
            
            if (index === -1) {
                // Not hidden yet - hide it
                this.hiddenBuiltInPresets[category].push(name);
                log.debug(`Hidden built-in preset: ${category}/${name}`);

                const props = this.rm.node.properties;
                const hasActiveCustomOverride = !!this.customPresets[category]?.[name];
                if (!hasActiveCustomOverride &&
                    props.selectedCategory === category &&
                    props.selectedPreset === name) {
                    props.selectedPreset = null;
                }
                
                this.saveCustomPresets();
                this.rm.syncBackendFallbackWidgets?.();
                this.rm.requestCanvasUpdate?.(true);
                return true; // Now hidden
            } else {
                // Already hidden - unhide it
                this.hiddenBuiltInPresets[category].splice(index, 1);
                
                // Remove category if empty
                if (this.hiddenBuiltInPresets[category].length === 0) {
                    delete this.hiddenBuiltInPresets[category];
                }
                
                log.debug(`Unhidden built-in preset: ${category}/${name}`);
                
                this.saveCustomPresets();
                this.rm.syncBackendFallbackWidgets?.();
                this.rm.requestCanvasUpdate?.(true);
                return false; // Now visible
            }
        } catch (error) {
            log.error('Error toggling built-in preset visibility:', error);
            return this.isBuiltInPresetHidden(category, name);
        }
    }
}
