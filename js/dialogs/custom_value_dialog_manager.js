import { STALE_CALCULATION } from "../calculations/calculation_request.js";
import { createModuleLogger } from "../log_system/log_funcs.js";
import { SCALING_LIMITS, finiteNumber } from "../calculations/calculation_settings.js";
import { formatScaleFactor, formatScalingValue } from "../scaling/scaling_math.js";
import { createModalWrapper } from "../utils/dialog_helper.js";

const log = createModuleLogger('custom_value_dialog_manager');

export class CustomValueDialogManager {
    constructor(resolutionMasterInstance) {
        this.rm = resolutionMasterInstance;
        this.customInputDialog = null;
        this.customInputOverlay = null;
        this.inputDialogActive = false;
        this.closeWrapper = null;
        this.pendingResolution = null;
    }
    
    /**
     * Shows a custom value input dialog
     * @param {string} valueAreaKey - The control key that was clicked
     * @param {Event} e - The mouse event
     */
    showCustomValueDialog(valueAreaKey, e) {
        if (this.inputDialogActive) return;
        
        log.debug(`Clicked on value area: ${valueAreaKey}`);
        
        let valueType, currentValue, propertyName, minValue = 0.01, integerOnly = false;
        
        if(valueAreaKey==="baseMPValueArea"){
            valueType="Base Megapixels";
            currentValue=this.rm.getFormatState().targetMP;
            propertyName="baseTargetMegapixels";
            minValue=0.1;
        } else if (valueAreaKey === 'scaleValueArea') {
            valueType = 'Scale Factor';
            currentValue = this.rm.node.properties.upscaleValue;
            propertyName = 'upscaleValue';
            minValue = 0;
        } else if (valueAreaKey === 'resolutionValueArea') {
            valueType = 'Resolution Scale';
            currentValue = this.rm.getScaleFactor('resolution');
            propertyName = 'targetResolution';
        } else if (valueAreaKey === 'megapixelsValueArea') {
            valueType = 'Megapixels';
            currentValue = this.rm.node.properties.targetMegapixels;
            propertyName = 'targetMegapixels';
            minValue = 0;
        } else if (valueAreaKey === 'snapValueArea') {
            valueType = 'Snap Value';
            currentValue = this.rm.node.properties.snapValue;
            propertyName = 'snapValue';
            minValue = 1;
            integerOnly = true;
        } else if (valueAreaKey === 'widthValueArea') {
            valueType = 'Width';
            currentValue = this.rm.widthWidget ? this.rm.widthWidget.value : this.rm.node.properties.valueX;
            propertyName = 'width';
            minValue = this.rm.getResolutionGrid?.()??1;
            integerOnly = true;
        } else if (valueAreaKey === 'heightValueArea') {
            valueType = 'Height';
            currentValue = this.rm.heightWidget ? this.rm.heightWidget.value : this.rm.node.properties.valueY;
            propertyName = 'height';
            minValue = this.rm.getResolutionGrid?.()??1;
            integerOnly = true;
        } else if (valueAreaKey === 'batchSizeValueArea') {
            valueType = 'Batch Size';
            currentValue = this.rm.batchSizeWidget ? this.rm.batchSizeWidget.value : 1;
            propertyName = 'batch_size';
            minValue = 1;
            integerOnly = true;
        } else {
            log.debug(`Unknown value area key: ${valueAreaKey}`);
            return;
        }
        
        log.debug(`Opening dialog for ${valueType} with current value: ${currentValue}`);
        this.createCustomInputDialog(valueType, currentValue, propertyName, minValue, integerOnly, e);
    }
    
    /**
     * Creates and displays a custom input dialog
     * @param {string} valueType - The type of value being edited
     * @param {number} currentValue - The current value
     * @param {string} propertyName - The property name to update
     * @param {number} minValue - Minimum allowed value
     * @param {boolean} integerOnly - Whether to allow only integer values
     * @param {Event} e - The mouse event for positioning
     */
    createCustomInputDialog(valueType, currentValue, propertyName, minValue, integerOnly, e) {
        this.inputDialogActive = true;
        log.debug(`Creating dialog for ${valueType}, current: ${currentValue}`);
        
        const wrapper = createModalWrapper({
            className: 'litegraph-custom-input-dialog',
            overlayStyle: `
                position: fixed; top: 0; left: 0; width: 100%; height: 100%;
                background: rgba(0,0,0,0.5); z-index: 9999;
            `,
            dialogStyle: `
                position: fixed;
                background: var(--popover, var(--comfy-menu-bg, #222)); color: var(--foreground, var(--fg-color, #ddd));
                border: 1px solid var(--border, var(--border-color, #666)); border-radius: var(--node-radius, 8px); padding: 20px;
                box-shadow: 0 8px 32px rgba(0,0,0,0.8); z-index: 10000;
                font-family: inherit; min-width: 280px;
            `,
            onClose: () => {
                this.pendingResolution = null;
                this.customInputDialog = null;
                this.customInputOverlay = null;
                this.inputDialogActive = false;
                this.closeWrapper = null;
            }
        });

        this.customInputOverlay = wrapper.overlay;
        this.customInputDialog = wrapper.dialog;
        this.closeWrapper = wrapper.close;
        const dialog = wrapper.dialog;
        
        const x = e.clientX ? e.clientX + 20 : (window.innerWidth - 280) / 2;
        const y = e.clientY ? e.clientY + 20 : (window.innerHeight - 200) / 2;
        dialog.style.left = `${Math.max(10, Math.min(x, window.innerWidth - 300))}px`;
        dialog.style.top = `${Math.max(10, Math.min(y, window.innerHeight - 200))}px`;
        
        const inputStep = integerOnly ? '1' : '0.01';
        dialog.innerHTML = `
            <div style="color: var(--foreground, var(--input-text, #ddd)); font-size: 16px; font-weight: bold; margin-bottom: 15px; text-align: center;">Set Custom ${valueType}</div>
            <div style="margin-bottom: 10px;">
                <label style="color: var(--muted-foreground, var(--descrip-text, #999)); font-size: 12px; display: block; margin-bottom: 5px;">Current: ${this.formatValueForDisplay(currentValue, valueType)}</label>
            <input type="${valueType === 'Scale Factor' ? 'text' : 'number'}" id="customValueInput" value="${currentValue}" step="${inputStep}" min="${minValue}"
                       style="width: 100%; padding: 8px; border: 1px solid var(--border, var(--border-color, #666)); border-radius: var(--node-widget-radius, 4px); background: var(--input, var(--comfy-input-bg, #222)); color: var(--foreground, var(--input-text, #ddd)); font-size: 14px; box-sizing: border-box;">
            </div>
            <div id="validationMessage" style="color: var(--destructive, var(--error-text, #f55)); font-size: 11px; margin-bottom: 5px; min-height: 15px;"></div>
            <div id="infoMessage" style="color: var(--muted-foreground, var(--descrip-text, #999)); font-size: 11px; margin-bottom: 10px; min-height: 15px; text-align: center;"></div>
            <div style="display: flex; gap: 10px; justify-content: flex-end;">
                <button id="cancelBtn" style="padding: 8px 16px; border: 1px solid var(--border, var(--border-color, #666)); border-radius: var(--node-widget-radius, 4px); background: var(--secondary, var(--comfy-menu-secondary-bg, #333)); color: var(--muted-foreground, var(--descrip-text, #999)); cursor: pointer; font-size: 12px;">Cancel</button>
                <button id="applyBtn" style="padding: 8px 16px; border: 1px solid var(--primary, var(--border-color, #666)); border-radius: var(--node-widget-radius, 4px); background: var(--input, var(--comfy-input-bg, #222)); color: var(--foreground, var(--input-text, #ddd)); cursor: pointer; font-size: 12px;">Apply</button>
            </div>
        `;
        
        const input = dialog.querySelector('#customValueInput');
        const validationMsg = dialog.querySelector('#validationMessage');
        const infoMsg = dialog.querySelector('#infoMessage');
        const cancelBtn = dialog.querySelector('#cancelBtn');
        const applyBtn = dialog.querySelector('#applyBtn');
        
        if(valueType==="Base Megapixels")infoMsg.textContent="Supported target: 0.1–30 MP (0.1 MP steps).";
        if (valueType === 'Scale Factor') {
            infoMsg.textContent = 'Tip: Use /2 for 0.5x, /4 for 0.25x, etc.';
        }
        
        // Block decimal characters for integer-only inputs
        if (integerOnly) {
            input.addEventListener('keydown', (e) => {
                const allowedKeys = ['Backspace', 'Delete', 'Tab', 'Escape', 'Enter', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
                
                const blockedChars = ['.', ',', 'e', 'E', '+', '-'];
                
                if (allowedKeys.includes(e.key)) {
                    return; // Allow these keys
                }
                
                // Allow Ctrl/Cmd combinations (copy, paste, select all, etc.)
                if (e.ctrlKey || e.metaKey) {
                    return;
                }
                
                if (blockedChars.includes(e.key)) {
                    e.preventDefault();
                    return;
                }
                
                if (!/^\d$/.test(e.key)) {
                    e.preventDefault();
                }
            });
        }
        
        setTimeout(() => { input.focus(); input.select(); }, 50);
        
        const validateInput = () => {
            const value = this.parseCustomInputValue(input.value, valueType);
            const maxValue = valueType === "Base Megapixels" ? 30 :
                valueType === "Resolution Scale" ? (SCALING_LIMITS.targetResolution + 0.5) / Math.sqrt(Math.max(1, this.rm.widthWidget?.value * this.rm.heightWidget?.value) / (16/9)) :
                SCALING_LIMITS[propertyName] ?? Infinity;
            if (isNaN(value) || value < minValue) {
                let errorMsg = `Value must be ≥ ${minValue}`;
                if (typeof input.value === 'string' && input.value.startsWith('/')) {
                    const divisor = finiteNumber(input.value.substring(1), NaN);
                    if (isNaN(divisor) || divisor === 0) errorMsg = 'Invalid divisor after /';
                }
                validationMsg.textContent = errorMsg;
                applyBtn.disabled = true; applyBtn.style.opacity = '0.5';
                return false;
            } else if (!Number.isFinite(value) || value > maxValue) {
                validationMsg.textContent=Number.isFinite(value) ? (valueType === "Resolution Scale" ? "Target resolution must be ≤ 32768p" : `Value must be ≤ ${maxValue}`) : "Enter a finite value";
                applyBtn.disabled=true;applyBtn.style.opacity="0.5";return false;
            } else if (integerOnly && !Number.isInteger(value)) {
                validationMsg.textContent = 'Value must be a whole number';
                applyBtn.disabled = true; applyBtn.style.opacity = '0.5';
                return false;
            } else {
                validationMsg.textContent = '';
                applyBtn.disabled = false; applyBtn.style.opacity = '1';
                return true;
            }
        };
        
        input.addEventListener('input', validateInput);
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && validateInput()) {
                this.applyCustomValue(propertyName, this.parseCustomInputValue(input.value, valueType), valueType);
            } else if (e.key === 'Escape') {
                this.closeCustomInputDialog();
            }
        });
        cancelBtn.addEventListener('click', () => this.closeCustomInputDialog());
        applyBtn.addEventListener('click', () => {
            if (validateInput()) {
                this.applyCustomValue(propertyName, this.parseCustomInputValue(input.value, valueType), valueType);
            }
        });
        
        validateInput();
    }
    
    closeCustomInputDialog() {
        this.pendingResolution = null;
        if (this.closeWrapper) {
            this.closeWrapper();
            this.closeWrapper = null;
        } else {
            if (this.customInputDialog) {
                document.body.removeChild(this.customInputDialog);
                this.customInputDialog = null;
            }
            if (this.customInputOverlay) {
                document.body.removeChild(this.customInputOverlay);
                this.customInputOverlay = null;
            }
            this.inputDialogActive = false;
        }
    }
    
    /**
     * Parses custom input value, handling special syntax like /2 for division
     * @param {string|number} rawValue - The raw input value
     * @param {string} valueType - The type of value being parsed
     * @returns {number} The parsed numeric value
     */
    parseCustomInputValue(rawValue, valueType) {
        if (valueType === 'Scale Factor' && typeof rawValue === 'string' && rawValue.startsWith('/')) {
            const divisor = finiteNumber(rawValue.substring(1), NaN);
            return Number.isFinite(divisor) && divisor !== 0 ? 1 / divisor : NaN;
        }
        return finiteNumber(rawValue, NaN);
    }
    
    /**
     * Applies a custom value to the appropriate property
     * @param {string} propertyName - The property to update
     * @param {number} value - The value to apply
     * @param {string} valueType - The type of value
     */
    async applyCustomValue(propertyName, value, valueType) {
        const props = this.rm.node.properties;
        if (this.rm._disposed || this.rm.hasLinkedParameter?.()) return;
        
        if(propertyName==="baseTargetMegapixels"){
            this.rm.setBaseTargetMP(value);
        } else if (["upscaleValue", "targetMegapixels", "snapValue"].includes(propertyName)) {
            this.rm.commitScalingSetting(propertyName,value);
            this.closeCustomInputDialog();
            return;
        } else if (propertyName === 'targetResolution') {
            if (this.rm.validateWidgets()) {
                const operation = {};
                this.pendingResolution = operation;
                const result = await this.rm.requestBackendCalculation('target_resolution_from_scale', {
                    scale_value: value
                });
                // A close or a newer Apply invalidates only this dialog operation.
                if (this.pendingResolution !== operation) return;
                if (result !== STALE_CALCULATION && result?.target_resolution) {
                    this.rm.commitScalingSetting('targetResolution',result.target_resolution);
                }
            }
            this.closeCustomInputDialog();
            return;
        } else if (propertyName === 'width') {
            const newWidth = Math.round(value);
            const currentHeight = this.rm.heightWidget ? this.rm.heightWidget.value : props.valueY;
            if(this.rm.setReferenceDimension) this.rm.setReferenceDimension("width",newWidth);
            else this.rm.setDimensions(newWidth,currentHeight);
        } else if (propertyName === 'height') {
            const newHeight = Math.round(value);
            const currentWidth = this.rm.widthWidget ? this.rm.widthWidget.value : props.valueX;
            if(this.rm.setReferenceDimension) this.rm.setReferenceDimension("height",newHeight);
            else this.rm.setDimensions(currentWidth,newHeight);
        } else if (propertyName === 'batch_size') {
            const newBatchSize = Math.max(1, Math.min(4096, Math.round(value)));
            props.batch_size = newBatchSize;
            if (this.rm.batchSizeWidget) {
                this.rm.batchSizeWidget.value = newBatchSize;
            }
        }
        
        this.closeCustomInputDialog();
        this.rm.syncBackendFallbackWidgets?.();
        this.rm.updateRescaleValue?.();
        this.rm.requestCanvasUpdate(true);
        
        log.debug(`Applied custom ${valueType}: ${value}`);
    }
    
    /**
     * Formats a value for display with appropriate units
     * @param {number} value - The value to format
     * @param {string} valueType - The type of value
     * @returns {string} Formatted value with units
     */
    formatValueForDisplay(value, valueType) {
        if (valueType === 'Scale Factor') {
            return formatScalingValue(value,"×");
        } else if (valueType === 'Resolution Scale') {
            return formatScaleFactor(value);
        } else if (valueType === 'Megapixels') {
            return formatScalingValue(value," MP");
        } else if (valueType==='Base Megapixels') {
            return value.toFixed(1) + 'MP';
        } else if (valueType === 'Width' || valueType === 'Height') {
            return value.toString() + 'px';
        } else if (valueType === 'Batch Size') {
            return value.toString();
        } else {
            return value.toString();
        }
    }
}
