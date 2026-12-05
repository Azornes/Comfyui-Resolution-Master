import { formatEditorMethods } from "./format_editor_methods.js";
import { mpFromPosition } from "../canvas/format_model.js";
import { activateControl, isSliderControl } from "./reference_controls.js";
import { editDimensions } from "../canvas/reference_dimensions.js";
import { isManualControlDisabled } from "../drawing/section_layout.js";
import { createModuleLogger } from "../log_system/log_funcs.js";
import { inlineSvgIcons } from "../utils/icon_utils.js";
import { performanceDiagnostics } from "../utils/performance_diagnostics.js";
import { roundSliderValue } from "../utils/slider_precision.js";

const log = createModuleLogger('resolution_master_interaction_methods');
const HELP_DIALOG_SCALE = 0.7;

export const interactionMethods = {
    ...formatEditorMethods,
    handleMouseDown(e, pos, canvas) {
        const node = this.node;
        const props = node.properties;

        const relX = e.canvasX - node.pos[0];
        const relY = e.canvasY - node.pos[1];

        for(const [key,axis] of [["formatHandleX","x"],["formatHandleY","y"],["formatHandleLeft","x"],["formatHandleBottom","y"]]){
            if(this.controls[key]&&this.isPointInControl(relX,relY,this.controls[key]))return this.beginFormatDrag(axis,relX,relY);
        }

        for (const key in this.controls) {
            if (this.isPointInControl(relX, relY, this.controls[key])) {
                log.debug(`Mouse down on control: ${key} at (${relX}, ${relY})`);

                if (isManualControlDisabled(key, props)) return true;
                if (isSliderControl(key)) {
                    this.activeDrag = key;
                    
                    this.updateSliderValue(key, relX - this.controls[key].x, this.controls[key].w);
                    return true;
                }
                if (activateControl(this,key,e)) return true;
            }
        }

        log.debug(`No control found at (${relX}, ${relY}). Available controls:`, Object.keys(this.controls));

        return false;
    },

    handleMouseMove(e, pos, canvas) {
        const diagnosticsToken = performanceDiagnostics.start("handleMouseMove");
        try {
            const node = this.node;

            if (!this.activeDrag) return false;
            if (e.buttons === 0) {
                this.handleMouseUp(e);
                return true;
            }

            const relX = e.canvasX - node.pos[0];
            const relY = e.canvasY - node.pos[1];

            if(this.activeDrag==="format"){
                this.moveFormatDrag(relX,relY,Boolean(e.shiftKey));
                return true;
            }

            if (isSliderControl(this.activeDrag)) {
                const control = this.controls[this.activeDrag];
                if (control) {
                    this.updateSliderValue(this.activeDrag, relX - control.x, control.w);
                }
                return true;
            }

            return false;
        } finally {
            performanceDiagnostics.end(diagnosticsToken);
        }
    },

    handleMouseHover(e, pos, canvas) {
        const node = this.node;
        const relX = e.canvasX - node.pos[0];
        const relY = e.canvasY - node.pos[1];

        let newHover = null;
        {
            for (const sliderName in this.sliderKnobAreas || {}) {
                if (this.isPointInControl(relX, relY, this.sliderKnobAreas[sliderName])) {
                    newHover = sliderName;
                    break;
                }
            }
            for (const element in this.controls) {
                if (!newHover
                    && !isSliderControl(element)
                    && element !== 'canvas2dRightHandle' && element !== 'canvas2dTopHandle' &&
                    this.isPointInControl(relX, relY, this.controls[element])) {
                    newHover = element;
                    break;
                }
            }
        }
        if (newHover !== this.hoverElement) {
            this.hoverElement = newHover;
            this.requestCanvasUpdate(true);
        }
    },

    handleMouseUp(e) {
        const node = this.node;

        if (!this.activeDrag) return false;

        this.activeDrag = false;
        this.formatDrag = null;
        

        this.updateRescaleValue();
        this.requestCanvasUpdate();

        return true;
    },

    handlePropertyChange(property) {
        this.handleNativePropertyChange?.(property);
    },

    handleButtonClick(buttonName) {
        if (isManualControlDisabled(buttonName, this.node.properties)) return;
        const actions = {
            swapBtn: () => this.swapFormat(),
            megapixelLockBtn: () => this.toggleMegapixelLock(),
            aspectLockBtn: () => {const p=this.node.properties;p.aspectLock=!p.aspectLock;p.aspectLockRatio=p.aspectLock?Number(this.widthWidget?.value??p.valueX)/Math.max(1,Number(this.heightWidget?.value??p.valueY)):null;this.requestCanvasUpdate(true);},
            liveHeaderBtn: () => this.handleDetectedClick(),
            snapBtn: () => this.handleSnap(),
            scaleBtn: () => this.handleScaleMode('manual'),
            resolutionBtn: () => this.handleScaleMode('resolution'),
            megapixelsBtn: () => this.handleScaleMode('megapixels'),
            autoFitBtn: () => this.handleAutoFit(),
            autoResizeBtn: () => this.handleAutoResize(),
            autoSnapBtn: () => this.handleSnap(),
            autoCalcBtn: () => this.handleAutoCalc(),
            detectedInfo: () => this.handleDetectedClick(),
            managePresetsBtn: () => this.handleManagePresets(),
            compactHelpBtn: () => this.showHelpDialog()
        };
        actions[buttonName]?.();
    },

    showWorkspaceStatus() {
        this.closeWorkspaceStatus();
        if(typeof document==="undefined"||!this.workspaceFeedback)return;
        const dialog=document.createElement("dialog");
        dialog.setAttribute("aria-label","Resolution Master status");
        dialog.style.cssText="background:var(--popover,var(--comfy-menu-bg,#222));color:var(--foreground,var(--fg-color,#ddd));border:1px solid var(--border,var(--border-color,#666));border-radius:var(--node-radius,8px);padding:20px;max-width:min(440px,90vw);font-family:inherit;font-size:14px";
        const title=document.createElement("h3");title.textContent="Workspace status";
        const details=document.createElement("p");details.style.whiteSpace="pre-wrap";details.style.lineHeight="1.5";details.textContent=this.workspaceFeedback.details;
        const close=document.createElement("button");close.textContent="Close";close.type="button";close.addEventListener("click",()=>this.closeWorkspaceStatus());
        dialog.addEventListener("close",()=>{dialog.remove();if(this.workspaceStatusDialog===dialog)this.workspaceStatusDialog=null;});
        dialog.addEventListener("keydown",event=>event.stopPropagation());
        dialog.append(title,details,close);document.body.append(dialog);
        this.workspaceStatusDialog=dialog;dialog.showModal();close.focus();
    },
    closeWorkspaceStatus() {
        const dialog=this.workspaceStatusDialog;if(!dialog)return;
        this.workspaceStatusDialog=null;dialog.close();dialog.remove();
    },

    showHelpDialog() {
        this.closeHelpDialog();

        const overlay = document.createElement('div');
        this.helpDialogOverlay = overlay;
        overlay.style.cssText = `
            position: fixed; inset: 0; background: rgba(0,0,0,0.62);
            z-index: 9999; display: flex; align-items: center; justify-content: center;
            padding: 24px; box-sizing: border-box; backdrop-filter: blur(2px);
        `;
        overlay.addEventListener('mousedown', (e) => {
            if (e.target === overlay) this.closeHelpDialog();
        });

        const dialog = document.createElement('div');
        this.helpDialog = dialog;
        dialog.addEventListener('mousedown', (e) => e.stopPropagation());
        dialog.style.cssText = `
            width: min(860px, calc(100vw - 32px)); max-height: calc(100vh - 40px);
            overflow: auto; box-sizing: border-box;
            background: var(--popover, var(--comfy-menu-bg, #222));
            border: 1px solid var(--border, var(--border-color, #666));
            border-radius: var(--node-radius, 8px); box-shadow: 0 24px 70px var(--shadow-color, rgba(0,0,0,.5));
            color: var(--foreground, var(--fg-color, #ddd)); font-family: inherit; padding: 0;
            transform: scale(${HELP_DIALOG_SCALE}); transform-origin: center center;
        `;

        dialog.innerHTML = `
            <div style="padding:28px 40px 22px;">
                <div style="display:flex; align-items:center; justify-content:space-between; gap:18px; margin-bottom:30px;">
                    <div style="font-size:36px; line-height:1.1; font-weight:800; color:inherit; letter-spacing:0;">Resolution Master Help</div>
                    <button type="button" data-close aria-label="Close" style="width:50px; height:50px; border-radius:9px; border:1px solid var(--border,var(--border-color,#666)); background:var(--input,var(--comfy-input-bg,#222)); color:inherit; cursor:pointer; font-size:28px; line-height:1; ">&times;</button>
                </div>

                <section style="margin-bottom:30px;font-size:18px;line-height:1.55;">
                    <h2>Format editor</h2>
                    <p>Drag any colored handle to change only the requested aspect ratio. Choose Landscape or Portrait pills, Custom for a numeric ratio, or Swap to rotate the format.</p>
                    <p>MP lock preserves the requested pixel budget across format edits; unlocked mode preserves the requested long edge when possible. Exact size edits and automation reset the budget even while locked. The Resolution tab sets 0.1–30 MP. Base alignment defaults to the latent divisor and is separate from scaling/automation snap. Incompatible target requests retain the previous dimensions.</p>
                    <p>Scaling controls the separate rescale factor. Apply explicitly changes base dimensions. Automation and exact presets may replace the base dimensions.</p>
                    <p>Use Tab to focus controls and Enter or Space to activate them; use arrow keys to adjust sliders.</p>
                </section>

                <section>
                    <div style="display:grid; grid-template-columns:26px minmax(0, 1fr); align-items:center; column-gap:10px; color:inherit;">
                        <span style="display:flex; align-items:center; justify-content:center; width:26px; color:inherit;">${inlineSvgIcons.tip}</span>
                        <div style="font-size:24px; line-height:1.2; font-weight:800; color:inherit;">Tip</div>
                    </div>
                    <div style="margin:13px 0 0 36px; color:var(--muted-foreground,var(--descrip-text,#999)); font-size:18px; line-height:1.45;">Click most numeric values to enter a custom value.</div>
                </section>
            </div>
            <div style="display:flex; align-items:center; justify-content:space-between; gap:18px; flex-wrap:wrap; padding:20px 40px 24px; border-top:1px solid var(--border,var(--border-color,#666));">
                <div style="display:flex; align-items:center; gap:14px; min-width:0; color:var(--muted-foreground,var(--descrip-text,#999)); font-size:18px; line-height:1.4;">
                    <span style="display:inline-flex; align-items:center; justify-content:center; width:40px; height:40px; border-radius:50%; color:var(--warning,var(--input-text,#ddd)); background:var(--input,var(--comfy-input-bg,#222)); border:1px solid var(--border,var(--border-color,#666));">${inlineSvgIcons.star}</span>
                    <span>If this node helps you, please consider <span style="color:inherit; font-weight:700;">starring</span> the repository.</span>
                </div>
                <a href="https://github.com/Azornes/Comfyui-Resolution-Master" target="_blank" rel="noopener noreferrer" style="display:inline-flex; align-items:center; justify-content:center; gap:10px; min-height:44px; padding:0 18px; border:1px solid var(--border,var(--border-color,#666)); border-radius:7px; color:inherit; background:var(--input,var(--comfy-input-bg,#222)); text-decoration:none; font-size:18px; white-space:nowrap;">
                    <span style="color:inherit;">${inlineSvgIcons.github}</span>
                    <span>Go to GitHub</span>
                </a>
            </div>
        `;

        dialog.querySelector('[data-close]')?.addEventListener('click', () => this.closeHelpDialog());
        overlay.appendChild(dialog);
        document.body.appendChild(overlay);
    },

    closeHelpDialog() {
        if (this.helpDialogOverlay?.parentNode) {
            this.helpDialogOverlay.parentNode.removeChild(this.helpDialogOverlay);
        }
        this.helpDialogOverlay = null;
        this.helpDialog = null;
    },

    handleToggleClick(toggleName) {
        const props = this.node.properties;
        if (isManualControlDisabled(toggleName, props)) return;
        if (toggleName === 'autoDetectToggle') {
            props.autoDetect = !props.autoDetect;
            this.setAutoDetectSource('backend');
            if (props.autoDetect) this.startAutoDetect();
            else this.stopAutoDetect();
            const widget = this.node.widgets?.find(w => w.name === 'auto_detect');
            if (widget) widget.value = props.autoDetect;
            this.syncBackendFallbackWidgets();
            this.requestCanvasUpdate(true);
        } else if (toggleName === 'smartFitToggle' && props.selectedCategory) {
            props.smartFit = !props.smartFit;
            this.syncBackendFallbackWidgets();
            this.requestCanvasUpdate(true);
        } else if (toggleName === 'calcInfoToggle' && props.selectedCategory) {
            this.withWorkspaceChange(()=>{
                if(this.isCompactWorkspace()||props.mode==="Manual Sliders"){
                    props.showCalcInfo=true;
                    if(props.mode==="Manual Sliders")this.setWorkspaceMode("Manual");
                    if(this.isCompactWorkspace())this.setFocusMode(false,{record:false});
                    else this.resizeWorkspace(true);
                }else{props.showCalcInfo=!props.showCalcInfo;this.resizeWorkspace(true,true);}
            });
        }
    },

    handleCheckboxClick(checkboxName) {
        const props = this.node.properties;
        if (isManualControlDisabled(checkboxName, props)) return;
        if (checkboxName === 'autoFitCheckbox' && props.selectedCategory) {
            props.autoFitOnChange = !props.autoFitOnChange;
        } else if (checkboxName === 'autoResizeCheckbox') {
            props.autoResizeOnChange = !props.autoResizeOnChange;
        } else if (checkboxName === 'autoSnapCheckbox') {
            props.autoSnapOnChange = !props.autoSnapOnChange;
        } else if (checkboxName === 'customCalcCheckbox') {
            props.useCustomCalc = !props.useCustomCalc;
        } else if (checkboxName === 'preserveScalingRatioCheckbox') {
            props.preserveScalingRatio = !props.preserveScalingRatio;
        } else if (checkboxName === 'preserveScalingSnapCheckbox') {
            props.preserveScalingSnap = !props.preserveScalingSnap;
        }
        this.syncBackendFallbackWidgets();
        this.updateRescaleValue();
        this.requestCanvasUpdate(true);
    },

    handleRadioClick(radioName) {
        const props = this.node.properties;
        const radioMap = {
            upscaleRadio: 'manual',
            resolutionRadio: 'resolution',
            megapixelsRadio: 'megapixels'
        };
        props.rescaleMode = radioMap[radioName];
        this.updateRescaleValue();
        this.requestCanvasUpdate(true);
    },

    setReferenceDimension(axis,value) {
        const p=this.node.properties;
        const next=editDimensions({width:this.widthWidget?.value??p.valueX,height:this.heightWidget?.value??p.valueY,axis,value,locked:p.aspectLock,ratio:p.aspectLockRatio});
        this.setDimensions(next.width,next.height,{keepAspectLock:true});
    },

    showReferenceSnapMenu(e) {
        const p=this.node.properties;
        const steps=[1,8,16,32,64,128,256,512,1024];
        const items=[...new Set([...steps,Number(p.snapValue)||64])].sort((a,b)=>a-b).map(String);
        items.push("Custom…","Apply snap now");
        this.searchableDropdown.show(items,{event:e,title:"Snap step (px)",callback:value=>{
            if(value==="Custom…")this.customValueDialogManager.showCustomValueDialog("snapValueArea",e);
            else if(value==="Apply snap now")this.handleSnap();
            else {p.snapValue=Number(value);this.syncBackendFallbackWidgets();this.updateRescaleValue();this.requestCanvasUpdate(true);}
        }});
    },

    showReferenceMenu(e) {
        const p=this.node.properties;
        const commands=new Map([
            ["Manage presets",()=>this.handleManagePresets()],
            ["Apply snap now",()=>this.handleSnap()],
            ["Scaling / automation snap step",()=>this.showReferenceSnapMenu(e)],
            [p.smartFit?"Smart fit: on — turn off":"Smart fit: off — turn on",()=>this.handleToggleClick("smartFitToggle")],
            [this.isCompactWorkspace()||p.mode==="Manual Sliders"?"Show model info (Expand)":p.showCalcInfo?"Model info: on — hide":"Model info: off — show",()=>this.handleToggleClick("calcInfoToggle")],
            ...(p.mode==="Manual Sliders"?[]:[[this.isCompactWorkspace()?"Expand workspace":"Compact workspace",()=>this.toggleWorkspaceView()]]),
            ...["Manual","Manual Sliders","Common Resolutions","Aspect Ratios"].filter(mode=>mode!==p.mode).map(mode=>["Mode: "+mode,()=>this.setWorkspaceMode(mode)]),
            ["Help",()=>this.showHelpDialog()]
        ]);
        this.searchableDropdown.show([...commands.keys()],{event:e,title:"Resolution Master",callback:value=>commands.get(value)?.()});
    },

    toggleWorkspaceView() { this.setFocusMode(!this.isCompactWorkspace()); },

    updateSliderValue(sliderName, x, w) {
        const props = this.node.properties;
        if(!(w>0))return;
        let value = Math.max(0, Math.min(1, x / w));
        if(sliderName==="baseMPSlider"){this.setBaseTargetMP(mpFromPosition(value));return;}

        const sliderConfig = {
            snapSlider: { prop: 'snapValue', min: props.action_slider_snap_min, max: props.action_slider_snap_max, step: props.action_slider_snap_step },
            scaleSlider: { prop: 'upscaleValue', min: props.scaling_slider_min, max: props.scaling_slider_max, step: props.scaling_slider_step, updateOn: 'manual' },
            megapixelsSlider: { prop: 'targetMegapixels', min: props.megapixels_slider_min, max: props.megapixels_slider_max, step: props.megapixels_slider_step, updateOn: 'megapixels' },
            widthSlider: { prop: 'valueX', min: props.manual_slider_min_w, max: props.manual_slider_max_w, step: props.manual_slider_step_w },
            heightSlider: { prop: 'valueY', min: props.manual_slider_min_h, max: props.manual_slider_max_h, step: props.manual_slider_step_h }
        };

        const config = sliderConfig[sliderName];
        if (config) {
            let newValue = config.min + value * (config.max - config.min);
            newValue=Math.round(newValue / config.step)*config.step;
            if(sliderName==="widthSlider"||sliderName==="heightSlider"){
                this.setReferenceDimension(sliderName==="widthSlider"?"width":"height",newValue);
                return;
            }
            props[config.prop] = newValue;

            if (sliderName === 'megapixelsSlider' || sliderName === 'scaleSlider') {
                props[config.prop] = roundSliderValue(props[config.prop], config.step);
            }

            if (config.updateOn) {
                this.updateRescaleValue();
            }

            if(sliderName.includes('Slider'))this.handlePropertyChange();
        }

        this.requestCanvasUpdate(true);
    },

    showPresetSelector(e) {
        const p=this.node.properties,category=p.selectedCategory;
        const presets=this.getAllPresets()[category];
        if(!presets)return;
        const names=new Map();
        const items=Object.entries(presets).filter(([,dims])=>!dims.isHidden).map(([name,dims])=>{
            const text=name+" ("+dims.width+"×"+dims.height+")";
            names.set(text,name);
            return {text,isCustom:this.customPresetsManager.isCustomPreset(category,name)};
        });
        this.searchableDropdown.show(items,{event:e,title:"Select exact resolution preset",initialExpanded:p.dropdown_preset_expanded||false,
            onExpandedChange:v=>{p.dropdown_preset_expanded=v;},
            callback:value=>{const name=names.get(value);if(name&&p.selectedCategory===category)this.applyPreset(category,name);}
        });
    },

    showLatentTypeSelector(e) {
        if (!this.latentTypeWidget) {
            log.debug("Latent type selector: latent_type widget not found");
            return;
        }

        const currentValue = this.latentTypeWidget.value || 'latent_4x8';

        const latentTypes = [
            { text: '4x8 (Standard SD/SDXL/Flux)', value: 'latent_4x8' },
            { text: '128x16 (Flux.2)', value: 'latent_128x16' }
        ];

        const items = latentTypes.map(type => ({
            text: type.text,
            value: type.value,
            isCustom: type.value === currentValue
        }));

        this.searchableDropdown.show(items, {
            event: e,
            title: 'Select Latent Type',
            callback: (selectedText) => {
                const selectedType = latentTypes.find(t => t.text === selectedText);
                if (selectedType && this.latentTypeWidget) {
                    this.changeLatentFormat(selectedType.value);
                }
            }
        });
    },

    showDropdownMenu(dropdownName, e) {
        const props = this.node.properties;
        let items, callback, title, propertyKey;

        if (dropdownName === 'categoryDropdown') {
            const allPresets = this.getAllPresets();
            items = Object.keys(allPresets)
                .filter(categoryName => {
                    const categoryPresets = allPresets[categoryName];
                    const hasVisiblePresets = Object.values(categoryPresets).some(preset => !preset.isHidden);

                    return hasVisiblePresets;
                })
                .map(categoryName => {
                    const isCustomCategory = this.customPresetsManager.categoryExists(categoryName);
                    return {
                        text: categoryName,
                        isCustom: isCustomCategory
                    };
                });

            title = 'Select Category';
            propertyKey = 'dropdown_category_expanded';
            callback = (value) => {
                props.selectedCategory = value;
                props.selectedPreset = null;
                this.syncBackendFallbackWidgets();
                this.updateRescaleValue();
                this.requestCanvasUpdate(true);
            };
        } else if (dropdownName === 'presetDropdown' && props.selectedCategory) {
            this.showPresetSelector(e);
            return;
        } else if (dropdownName === 'resolutionDropdown') {
            items = this.resolutions;
            title = 'Select Resolution';
            propertyKey = 'dropdown_resolution_expanded';
            callback = (value) => {
                let resolutionValue = value.trim();
                if (!resolutionValue.endsWith('p')) {
                    resolutionValue = resolutionValue + 'p';
                }
                props.targetResolution = parseInt(resolutionValue);
                this.updateRescaleValue();
                this.requestCanvasUpdate(true);
            };
        }

        if (items?.length && propertyKey) {
            this.searchableDropdown.show(items, {
                event: e,
                callback,
                title,
                allowCustomValues: dropdownName === 'resolutionDropdown',
                initialExpanded: props[propertyKey] || false,
                onExpandedChange: (isExpanded) => {
                    props[propertyKey] = isExpanded;
                }
            });
        }
    },

    handleDetectedClick() {
        if (!this.detectedDimensions) {
            log.debug("Detected click: No detected dimensions available");
            return;
        }

        if (!this.widthWidget || !this.heightWidget) {
            log.debug("Detected click: Width or height widget not found");
            return;
        }
        this.setDimensions(this.detectedDimensions.width, this.detectedDimensions.height);

        log.debug(`Detected click applied: Set dimensions to ${this.detectedDimensions.width}x${this.detectedDimensions.height}`);
    },

    handleManagePresets() {
        log.debug("Manage Presets button clicked - opening dialog");
        this.presetManagerDialog.show();
    }
};
