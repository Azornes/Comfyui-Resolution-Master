import { formatEditorMethods } from "./format_editor_methods.js";
import { mpFromPosition } from "../canvas/format_model.js";
import { resolveSize } from "../canvas/resolution_math.js";
import { isManualControlDisabled } from "../drawing/section_layout.js";
import { createModuleLogger } from "../log_system/log_funcs.js";
import { glyphMarkup } from "../utils/semantic_glyphs.js";
import { roundSliderValue } from "../utils/slider_precision.js";

const log = createModuleLogger('resolution_master_interaction_methods');
const HELP_DIALOG_SCALE = 0.7;

export const interactionMethods = {
    ...formatEditorMethods,
    handlePropertyChange(property) {
        this.handleNativePropertyChange?.(property);
    },

    handleButtonClick(buttonName) {
        if (isManualControlDisabled(buttonName, this.node.properties)||this.isResolutionControlDisabled?.(buttonName)) return;
        const actions = {
            swapBtn: () => this.swapFormat(),
            megapixelLockBtn: () => this.toggleMegapixelLock(),
            aspectLockBtn: () => this.toggleResolutionLock("ratio"),
            widthLockBtn: () => this.toggleResolutionLock("width"),
            heightLockBtn: () => this.toggleResolutionLock("height"),
            liveHeaderBtn: () => this.handleDetectedClick(),
            snapBtn: () => this.handleSnap(),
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
                    <p>MP lock preserves the requested pixel budget across format edits; unlocked mode preserves the requested long edge when possible. Exact size edits and automation reset the budget even while locked. The Resolution tab sets 0.1–30 MP. Base alignment uses the manual latent divisor or provisional 8px in Auto mode and is separate from scaling/automation snap. Incompatible target requests retain the previous dimensions.</p>
                    <p>Output Scaling configures the downstream factor without changing the base dimensions. Use Resize using scaling in Automation to apply the selected mode to the base size.</p>
                    <p>Use Tab to focus controls and Enter or Space to activate them; use arrow keys to adjust sliders.</p>
                </section>

                <section>
                    <div style="display:grid; grid-template-columns:26px minmax(0, 1fr); align-items:center; column-gap:10px; color:inherit;">
                        <span style="display:flex; align-items:center; justify-content:center; width:26px; color:inherit;">${glyphMarkup("tip",{size:24})}</span>
                        <div style="font-size:24px; line-height:1.2; font-weight:800; color:inherit;">Tip</div>
                    </div>
                    <div style="margin:13px 0 0 36px; color:var(--muted-foreground,var(--descrip-text,#999)); font-size:18px; line-height:1.45;">Click most numeric values to enter a custom value.</div>
                </section>
            </div>
            <div style="display:flex; align-items:center; justify-content:space-between; gap:18px; flex-wrap:wrap; padding:20px 40px 24px; border-top:1px solid var(--border,var(--border-color,#666));">
                <div style="display:flex; align-items:center; gap:14px; min-width:0; color:var(--muted-foreground,var(--descrip-text,#999)); font-size:18px; line-height:1.4;">
                    <span style="display:inline-flex; align-items:center; justify-content:center; width:40px; height:40px; border-radius:50%; color:var(--warning,var(--input-text,#ddd)); background:var(--input,var(--comfy-input-bg,#222)); border:1px solid var(--border,var(--border-color,#666));">${glyphMarkup("star",{size:18})}</span>
                    <span>If this node helps you, please consider <span style="color:inherit; font-weight:700;">starring</span> the repository.</span>
                </div>
                <a href="https://github.com/Azornes/Comfyui-Resolution-Master" target="_blank" rel="noopener noreferrer" style="display:inline-flex; align-items:center; justify-content:center; gap:10px; min-height:44px; padding:0 18px; border:1px solid var(--border,var(--border-color,#666)); border-radius:7px; color:inherit; background:var(--input,var(--comfy-input-bg,#222)); text-decoration:none; font-size:18px; white-space:nowrap;">
                    <span style="color:inherit;">${glyphMarkup("github",{size:18})}</span>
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
    },

    handleToggleClick(toggleName) {
        const props = this.node.properties;
        if (isManualControlDisabled(toggleName, props)) return;
        if (toggleName === 'autoDetectToggle') {
            props.autoDetect = !props.autoDetect;
            if (props.autoDetect) {
                this.cancelBackendCalculation?.({preserveDetection:true});
                this.startAutoDetect({refresh:true});
            } else this.stopAutoDetect({cancelAll:true});
            const widget = this.node.widgets?.find(w => w.name === 'auto_detect');
            if (widget) widget.value = props.autoDetect;
            this.syncBackendFallbackWidgets();
            this.requestCanvasUpdate(true);
        } else if (toggleName === 'smartFitToggle' && props.selectedCategory) {
            this.cancelBackendCalculation?.();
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
        this.cancelBackendCalculation?.();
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
        if (props.rescaleMode !== radioMap[radioName]) this.cancelBackendCalculation?.();
        props.rescaleMode = radioMap[radioName];
        this.updateRescaleValue();
        this.requestCanvasUpdate(true);
    },

    setReferenceDimension(axis,value) {
        return this.commitResolution({kind:axis,value:Number(value)});
    },

    isResolutionControlDisabled(key){
        if(!/^(widthValueArea|widthSlider|heightValueArea|heightSlider|format_|formatCustomBtn|baseMP_|baseMPSlider|baseMPValueArea|presetDropdown|swapBtn)/.test(key))return false;
        const s=this.getFormatState();
        if(key==="widthValueArea"||key==="widthSlider")return s.widthLocked;
        if(key==="heightValueArea"||key==="heightSlider")return s.heightLocked;
        if(key.startsWith("format_")||key==="formatCustomBtn")return s.ratioLocked;
        if(key.startsWith("baseMP_")||["baseMPSlider","baseMPValueArea"].includes(key))return s.locked;
        if(key==="presetDropdown")return s.lockMode==="all";
        if(key==="swapBtn"){
            const intent=this.getResolutionIntent();
            return s.lockMode==="all"||!intent||!resolveSize({current:this.currentResolution(),
                lock:intent.lock,target:intent.target,divisor:this.getResolutionGrid(),action:{kind:"swap"}});
        }
        return false;
    },

    showReferenceSnapMenu(e) {
        const p=this.node.properties;
        const steps=[1,8,16,32,64,128,256,512,1024];
        const items=[...new Set([...steps,Number(p.snapValue)||64])].sort((a,b)=>a-b).map(String);
        items.push("Custom…","Apply snap now");
        this.searchableDropdown.show(items,{event:e,title:"Snap step (px)",callback:value=>{
            if(value==="Custom…")this.customValueDialogManager.showCustomValueDialog("snapValueArea",e);
            else if(value==="Apply snap now")this.handleSnap();
            else this.commitScalingSetting("snapValue",value);
        }});
    },

    showReferenceMenu(e) {
        const p=this.node.properties;
        const commands=new Map([
            ["Manage presets",()=>this.handleManagePresets()],
            ...["width","height","ratio","mp"].map(axis=>[(this.getResolutionIntent()?.lock===axis||this.getResolutionIntent()?.lock==="all"?"Unlock ":"Lock ")+axis,()=>this.toggleResolutionLock(axis)]),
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

        if(sliderName==="widthSlider"||sliderName==="heightSlider"){
            const axis=sliderName==="widthSlider"?"width":"height",d=this.getResolutionGrid();
            const max=Math.floor(Math.max(props[axis==="width"?"manual_slider_max_w":"manual_slider_max_h"],this.currentResolution()[axis==="width"?0:1])/d)*d;
            return this.setReferenceDimension(axis,d+value*(max-d));
        }
        const sliderConfig = {
            snapSlider: { prop: 'snapValue', min: props.action_slider_snap_min, max: props.action_slider_snap_max, step: props.action_slider_snap_step },
            scaleSlider: { prop: 'upscaleValue', min: props.scaling_slider_min, max: props.scaling_slider_max, step: props.scaling_slider_step },
            megapixelsSlider: { prop: 'targetMegapixels', min: props.megapixels_slider_min, max: props.megapixels_slider_max, step: props.megapixels_slider_step }
        };

        const config = sliderConfig[sliderName];
        if (config) {
            let newValue = config.min + value * (config.max - config.min);
            newValue=Math.round(newValue / config.step)*config.step;
            if (sliderName === 'megapixelsSlider' || sliderName === 'scaleSlider') {
                newValue = roundSliderValue(newValue, config.step);
            }
            this.commitScalingSetting(config.prop, newValue);
            return;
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
            { text: 'Auto (MODEL at execution)', value: 'latent_auto' },
            { text: '4x8 (Standard SD/SDXL)', value: 'latent_4x8' },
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
                if (props.selectedCategory !== value) this.cancelBackendCalculation?.();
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
            title = 'Output preset (16:9 equivalent)';
            propertyKey = 'dropdown_resolution_expanded';
            callback = (value) => {
                const resolutionValue = value.trim();
                if (!/^\d+\s*p?$/i.test(resolutionValue)) return;
                this.commitScalingSetting('targetResolution', Number(resolutionValue.replace(/p$/i,"")));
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
        if (!this.detectedDimensions || ["waiting","empty","disconnected"].includes(this.getAutoDetectLiveStatus?.()?.code)) {
            log.debug("Detected click: No detected dimensions available");
            return;
        }

        if (!this.widthWidget || !this.heightWidget) {
            log.debug("Detected click: Width or height widget not found");
            return;
        }
        this.setDimensions(this.detectedDimensions.width, this.detectedDimensions.height,{actionKind:"detect"});

        log.debug(`Detected click applied: Set dimensions to ${this.detectedDimensions.width}x${this.detectedDimensions.height}`);
    },

    handleManagePresets() {
        log.debug("Manage Presets button clicked - opening dialog");
        this.presetManagerDialog.show();
    }
};
