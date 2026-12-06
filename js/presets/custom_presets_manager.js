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
// UI accepts decimal integer text, never truncates or coerces booleans/arrays.
export function parsePresetDimension(value) {
    if (typeof value === "string" && /^\d+$/.test(value.trim())) value = Number(value.trim());
    return dimension(value) ? value : null;
}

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
        this.lastError = null;
        this.recoveryJSON = null;
        const raw = this.rm.node.properties.customPresetsJSON;
        try {
            const state = normalizePresetData(raw ? JSON.parse(raw) : {});
            this.customPresets = state.customPresets;
            this.hiddenBuiltInPresets = state.hiddenBuiltInPresets;
        } catch (error) {
            // Fail closed. Keep the original bytes available for export/repair.
            // No regular mutation or merge may replace a damaged document.
            this.recoveryJSON = typeof raw === "string" ? raw : JSON.stringify(raw);
            this.customPresets = {};
            this.hiddenBuiltInPresets = {};
            this.fail("Saved preset data is invalid. Export the original or repair it using Edit JSON.",error);
        }
    }

    get needsRecovery() { return this.recoveryJSON !== null; }

    fail(message,error) {
        this.lastError = message;
        log.warn(message,error);
        return false;
    }

    snapshot() {
        return normalizePresetData({
            customPresets:this.customPresets,hiddenBuiltInPresets:this.hiddenBuiltInPresets
        });
    }

    commit(next,{replace=false,afterCommit}={}) {
        if(this.needsRecovery && !replace) return this.fail("Repair or explicitly replace the saved preset data first.");
        try {
            const state=normalizePresetData(next);
            // Validate and persist detached data before updating the live model.
            this.rm.node.properties.customPresetsJSON=JSON.stringify(state);
            this.customPresets=state.customPresets;
            this.hiddenBuiltInPresets=state.hiddenBuiltInPresets;
            this.recoveryJSON=null;
            this.lastError=null;
        }catch(error){return this.fail("Could not save preset data.",error);}
        // Notifications cannot turn an already committed write into a failure.
        try { afterCommit?.(); this.rm.reconcileExactPreset?.(); }
        catch(error){log.error("Preset notification failed after commit:",error);}
        return true;
    }

    mutate(edit,afterCommit) {
        if(this.needsRecovery)return this.fail("Repair or explicitly replace the saved preset data first.");
        this.lastError=null;
        try {
            const next=this.snapshot();
            if(!edit(next))return this.fail("Preset change is invalid or conflicts with an existing entry.");
            return this.commit(next,{afterCommit});
        }catch(error){return this.fail("Could not change preset data.",error);}
    }

    /**
     * Saves custom presets to node properties
     */
    saveCustomPresets() {
        return this.commit({customPresets:this.customPresets,hiddenBuiltInPresets:this.hiddenBuiltInPresets});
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
    addPreset(category,name,width,height) {
        width=parsePresetDimension(width);height=parsePresetDimension(height);
        if(!isPresetKey(category)||!isPresetKey(name)||width===null||height===null)
            return this.fail("Choose a valid preset name and positive whole-number dimensions.");
        return this.mutate(({customPresets})=>{
            (customPresets[category]??={})[name]={width,height};
            return true;
        });
    }
    
    /**
     * Deletes a preset
     * @param {string} category - Category name
     * @param {string} name - Preset name
     * @returns {boolean} Success status
     */
    deletePreset(category,name) {
        return this.deletePresets([[category,name]]);
    }

    deletePresets(entries) {
        return this.mutate(({customPresets})=>{
            for(const [category,name] of entries){
                if(!isPresetKey(category)||!isPresetKey(name)||!own(customPresets,category)||!own(customPresets[category],name))return false;
                delete customPresets[category][name];
            }
            return true;
        });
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
    updatePreset(category,oldName,newName,width,height) {
        width=parsePresetDimension(width);height=parsePresetDimension(height);
        if(![category,oldName,newName].every(isPresetKey)||width===null||height===null)
            return this.fail("Choose a valid preset name and positive whole-number dimensions.");
        return this.mutate(({customPresets})=>{
            const entries=customPresets[category];
            if(!own(entries,oldName)||(oldName!==newName&&own(entries,newName)))return false;
            customPresets[category]=updateObjectKeyOrderPreserved(entries,oldName,newName,()=>({width,height}));
            return true;
        });
    }
    
    /**
     * Renames a category while preserving its position in the list
     * @param {string} oldName - Current category name
     * @param {string} newName - New category name
     * @returns {boolean} Success status
     */
    renameCategory(oldName,newName) {
        if(typeof newName!=="string")return this.fail("Choose a valid category name.");
        newName=newName.trim();
        if(![oldName,newName].every(isPresetKey))return this.fail("Choose a valid, non-reserved category name.");
        return this.mutate(next=>{
            const entries=next.customPresets;
            if(!own(entries,oldName)||(oldName!==newName&&own(entries,newName)))return false;
            next.customPresets=updateObjectKeyOrderPreserved(entries,oldName,newName);
            return true;
        });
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
    duplicatePreset(sourceCategory,sourceName,targetCategory,targetName,builtInPresets,targetIndex=-1) {
        if(![sourceCategory,sourceName,targetCategory,targetName].every(isPresetKey)||!Number.isInteger(targetIndex))
            return this.fail("Invalid preset clone.");
        const source=this.presetExists(sourceCategory,sourceName)?this.customPresets[sourceCategory][sourceName]:
            own(builtInPresets,sourceCategory)&&own(builtInPresets[sourceCategory],sourceName)?builtInPresets[sourceCategory][sourceName]:null;
        if(!source)return this.fail("Source preset does not exist.");
        return this.mutate(({customPresets})=>{
            const target=customPresets[targetCategory]??={};
            if(own(target,targetName))return false;
            target[targetName]={width:source.width,height:source.height};
            if(targetIndex>=0)customPresets[targetCategory]=reorderObjectEntries(target,targetName,targetIndex);
            return true;
        });
    }
    
    /**
     * Exports custom presets and hidden built-in presets to JSON string
     * @returns {string} JSON string of custom presets and hidden built-in presets
     */
    exportToJSON() {
        return this.needsRecovery ? this.recoveryJSON : JSON.stringify({
            customPresets:this.customPresets,hiddenBuiltInPresets:this.hiddenBuiltInPresets
        },null,2);
    }
    
    /**
     * Imports presets from JSON string
     * Supports both old format (direct presets) and new format (with customPresets and hiddenBuiltInPresets)
     * @param {string} jsonString - JSON string to import
     * @param {boolean} merge - If true, merge with existing. If false, replace.
     * @returns {boolean} Success status
     */
    importFromJSON(jsonString,merge=true) {
        if(this.needsRecovery&&merge)return this.fail("Repair or explicitly replace the saved preset data first.");
        try {
            const incoming=normalizePresetData(JSON.parse(jsonString));
            if(!merge)return this.commit(incoming,{replace:true});
            return this.mutate(next=>{
                for(const [category,entries] of Object.entries(incoming.customPresets)){
                    next.customPresets[category]={...(next.customPresets[category]||{}),...entries};
                }
                for(const [category,names] of Object.entries(incoming.hiddenBuiltInPresets)){
                    next.hiddenBuiltInPresets[category]=[...new Set([...(next.hiddenBuiltInPresets[category]||[]),...names])];
                }
                return true;
            });
        }catch(error){return this.fail("Invalid preset document.",error);}
    }

    /**
     * Clears all custom presets
     * @returns {boolean} Success status
     */
    clearAllPresets() {
        return this.mutate(next=>{next.customPresets={};return true;});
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
    reorderCategories(categoryName,newIndex) {
        if(!isPresetKey(categoryName)||!Number.isInteger(newIndex))return this.fail("Invalid category order.");
        return this.mutate(next=>{
            const reordered=reorderObjectEntries(next.customPresets,categoryName,newIndex);
            if(!reordered)return false;
            next.customPresets=reordered;
            return true;
        });
    }
    
    /**
     * Reorders presets within a category
     * @param {string} category - Category name
     * @param {string} presetName - Preset to move
     * @param {number} newIndex - New position index
     * @returns {boolean} Success status
     */
    reorderPresets(category,presetName,newIndex) {
        if(![category,presetName].every(isPresetKey)||!Number.isInteger(newIndex))return this.fail("Invalid preset order.");
        return this.mutate(({customPresets})=>{
            const reordered=reorderObjectEntries(customPresets[category],presetName,newIndex);
            if(!reordered)return false;
            customPresets[category]=reordered;
            return true;
        });
    }
    
    /**
     * Moves a preset from one category to another
     * @param {string} sourceCategory - Source category name
     * @param {string} presetName - Preset name to move
     * @param {string} targetCategory - Target category name
     * @param {number} targetIndex - Index in target category (optional, defaults to end)
     * @returns {boolean} Success status
     */
    movePreset(sourceCategory,presetName,targetCategory,targetIndex=-1) {
        if(![sourceCategory,presetName,targetCategory].every(isPresetKey)||!Number.isInteger(targetIndex)||sourceCategory===targetCategory)
            return this.fail("Invalid preset move.");
        return this.mutate(({customPresets})=>{
            const source=customPresets[sourceCategory],target=customPresets[targetCategory]??={};
            if(!own(source,presetName)||own(target,presetName))return false;
            target[presetName]=source[presetName];
            delete source[presetName];
            if(targetIndex>=0)customPresets[targetCategory]=reorderObjectEntries(target,presetName,targetIndex);
            return true;
        });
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
    toggleBuiltInPresetVisibility(category,name) {
        const previous=this.isBuiltInPresetHidden(category,name);
        if(![category,name].every(isPresetKey)){this.fail("Invalid built-in preset.");return previous;}
        const success=this.mutate(({hiddenBuiltInPresets})=>{
            const names=hiddenBuiltInPresets[category]??=[];
            if(previous)names.splice(names.indexOf(name),1);
            else names.push(name);
            return true;
        },()=>{
            const props=this.rm.node.properties;
            if(!previous&&!this.presetExists(category,name)&&props.selectedCategory===category&&props.selectedPreset===name){
                props.selectedPreset=null;
            }
        });
        if(!success)return previous;
        this.rm.syncBackendFallbackWidgets?.();
        this.rm.requestCanvasUpdate?.(true);
        return !previous;
    }
}
