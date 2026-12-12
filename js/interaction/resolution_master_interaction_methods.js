import { formatEditorMethods } from "./format_editor_methods.js";
import { mpFromPosition } from "../canvas/format_model.js";
import { resolveSize } from "../canvas/resolution_math.js";
import { createModuleLogger } from "../log_system/log_funcs.js";
import { lockLabel } from "./reference_controls.js";
import { baseScalePreview } from "../scaling/scaling_math.js";
import { roundSliderValue } from "../utils/slider_precision.js";

const log = createModuleLogger('resolution_master_interaction_methods');


export const interactionMethods = {
    ...formatEditorMethods,
    handlePropertyChange(property) {
        this.handleNativePropertyChange?.(property);
    },

    handleButtonClick(buttonName) {
        if (this.isResolutionControlDisabled?.(buttonName)) return;
        const actions = {
            swapBtn: () => this.swapFormat(),
            megapixelLockBtn: () => this.toggleMegapixelLock(),
            aspectLockBtn: () => this.toggleResolutionLock("ratio"),
            widthLockBtn: () => this.toggleResolutionLock("width"),
            heightLockBtn: () => this.toggleResolutionLock("height"),
            runStepsBtn: () => this.runImageSteps(),
            autoFitBtn: () => this.handleAutoFit(),
            autoResizeBtn: () => this.handleAutoResize(),

            managePresetsBtn: () => this.handleManagePresets(),
            compactHelpBtn: () => this.showHelpDialog()
        };
        actions[buttonName]?.();
    },

    showWorkspaceStatus() {
        this.closeWorkspaceStatus();
        if(!this.workspaceFeedback)return;
        const dialog=this.showInfo("Workspace status",this.workspaceFeedback.details);
        this.workspaceStatusDialog=dialog;
        if(this.workspaceFeedback.canUse){
            const use=document.createElement("button");
            use.type="button";use.textContent="Use image size";
            use.onclick=()=>{this.closeWorkspaceStatus();this.handleDetectedClick();};
            dialog.lastChild.before(use);
        }
    },
    closeWorkspaceStatus() {
        this.workspaceStatusDialog?.close();
        this.workspaceStatusDialog=null;
    },
    showInfo(title,content){
        const dialog=document.createElement("dialog");
        dialog.setAttribute("aria-label",title);
        dialog.style.cssText="background:var(--popover,var(--comfy-menu-bg,#222));color:var(--foreground,var(--fg-color,#ddd));border:1px solid var(--border,var(--border-color,#666));border-radius:var(--node-radius,8px);padding:20px;max-width:min(480px,90vw);max-height:90vh;overflow:auto;font-family:inherit;font-size:14px";
        const heading=document.createElement("h3");heading.textContent=title;
        const details=document.createElement("p");details.style.cssText="white-space:pre-wrap;line-height:1.55;overflow-wrap:anywhere;margin:12px 0";details.textContent=content;
        const close=document.createElement("button");close.textContent="Close";close.type="button";close.onclick=()=>dialog.close();
        dialog.addEventListener("close",()=>dialog.remove(),{once:true});
        dialog.addEventListener("keydown",event=>event.stopPropagation());
        dialog.append(heading,details,close);document.body.append(dialog);
        dialog.showModal();close.focus();
        return dialog;
    },
    showHelpDialog(){
        this.closeHelpDialog();
        this.helpDialogOverlay=this.showInfo("Resolution Master Help",[
            "Choose a size preset or edit width, height or Base MP target. Drag a handle (Shift snaps), use arrows or select Custom. The center shows the projected pixel count.",
            "Keep one value with its lock. Another lock replaces it. Use the menu to freeze both dimensions. Unlock or unfreeze to edit again. Escape cancels a dialog. Use graph Undo after an edit.",
            "Connect MODEL in Auto to resolve the grid at execution. Connect width, height and latent to matching consumers. Check status for the run size.",
            "For a downstream scaler, connect rescale_factor and set Factor to /2 for half size. To double the base itself, choose 2× and Apply to base. Applying that factor again downstream would quadruple the original.",
            "Connect input_image and enable Follow image. Fit runs before Scale on new images. Use image size restores raw sizing through the grid. Toggle following off and on to refresh a replaced file with the same name."
        ].join("\n\n"));
    },
    closeHelpDialog(){
        this.helpDialogOverlay?.close();
        this.helpDialogOverlay=null;
    },

    openWorkspaceTab(tab){
        this.selectWorkspaceTab(tab);
        this.setFocusMode(false);
        const root=this.workspaceSurface?.root;
        requestAnimationFrame(()=>root?.querySelector('[data-control="tab_'+tab+'"]')?.focus({preventScroll:true}));
    },

    async handleAutoResize(){
        if(this.applyingScale||!this.validateWidgets())return;
        const preview=baseScalePreview(this);
        if(preview.reason||preview.key!==this.displayedScaleKey){
            this.requestCanvasUpdate(true);
            return;
        }
        this.applyingScale=true;
        this.requestCanvasUpdate(true);
        try{
            const result=await this.requestBackendCalculation("auto_resize");
            if(!result?.resolution_action||baseScalePreview(this).key!==preview.key)return;
            const [step]=result.resolution_action.steps;
            if(result.width!==preview.pair[0]||result.height!==preview.pair[1]||
                step?.kind!=="resize"||step.width!==preview.step.width||step.height!==preview.step.height)
                return this.formatFailure("Scale result differs from the preview. Check the current size and settings.");
            return this.applyBackendCalculationResult(result);
        }finally{
            this.applyingScale=false;
            this.requestCanvasUpdate(true);
        }
    },

    handleToggleClick(toggleName) {
        const props = this.node.properties;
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
        }
    },

    handleCheckboxClick(checkboxName) {
        const props = this.node.properties;
        if(!this.imageInFlight?.())this.cancelBackendCalculation?.();
        if (checkboxName === 'autoFitCheckbox') {
            props.autoFitOnChange = !props.autoFitOnChange;
        } else if (checkboxName === 'autoResizeCheckbox') {
            props.autoResizeOnChange = !props.autoResizeOnChange;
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
        if (!this.imageInFlight?.()&&props.rescaleMode !== radioMap[radioName]) this.cancelBackendCalculation?.();
        props.rescaleMode = radioMap[radioName];
        this.updateRescaleValue();
        this.requestCanvasUpdate(true);
    },

    setReferenceDimension(axis,value) {
        return this.commitResolution({kind:axis,value:Number(value)});
    },

    isResolutionControlDisabled(key){
        if(!/^(widthValueArea|widthSlider|heightValueArea|heightSlider|format_|ratioBtn|autoFitBtn|formatCustomBtn|baseMP_|baseMPSlider|baseMPValueArea|presetDropdown|swapBtn)/.test(key))return false;
        const s=this.getFormatState();
        if(key==="widthValueArea"||key==="widthSlider")return s.widthLocked;
        if(key==="heightValueArea"||key==="heightSlider")return s.heightLocked;
        if(key.startsWith("format_")||key==="ratioBtn"||key==="formatCustomBtn")return s.ratioLocked;
        if(key.startsWith("baseMP_")||["baseMPSlider","baseMPValueArea"].includes(key))return s.locked;
        if(key==="presetDropdown"||key==="autoFitBtn")return s.lockMode==="all";
        if(key==="swapBtn"){
            const intent=this.getResolutionIntent();
            return s.lockMode==="all"||!intent||!resolveSize({current:this.currentResolution(),
                lock:intent.lock,target:intent.target,divisor:this.getResolutionGrid(),action:{kind:"swap"}});
        }
        return false;
    },

    showReferenceMenu(e) {
        const p=this.node.properties;
        const mode=this.getResolutionIntent()?.lock;
        const lock=axis=>()=>this.withWorkspaceChange(()=>this.toggleResolutionLock(axis));
        const commands=new Map([
            ["Manage presets",()=>this.handleManagePresets()],
            ...["width","height","ratio","mp"].map(axis=>[lockLabel(mode,axis),lock(axis)]),
            mode==="all"?["Unfreeze",lock("none")]:["Freeze size",lock("all")],
            ...(mode!=="none"?[["Clear constraint",lock("none")]]:[]),
            ...(p.mode==="Manual Sliders"?[]:[[this.isCompactWorkspace()?"Expand workspace":"Compact workspace",()=>this.toggleWorkspaceView()]]),
            [p.mode==="Manual Sliders"?"Back to editor":"Manual Sliders",()=>this.withWorkspaceChange(()=>this.setWorkspaceMode(p.mode==="Manual Sliders"?"Manual":"Manual Sliders"))],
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
        const p=this.node.properties,items=[];
        for(const [group,presets] of Object.entries(this.getAllPresets())){
            for(const [name,dims] of Object.entries(presets)){
                if(dims.isHidden)continue;
                items.push({group,key:JSON.stringify([group,name]),width:dims.width,height:dims.height,
                    text:name+" · "+dims.width+"×"+dims.height+" · "+(dims.width*dims.height/1e6).toFixed(2)+" MP",
                    isCustom:Boolean(dims.isCustom)});
            }
        }
        items.push({text:"Manage presets…",key:"manage"});
        this.searchableDropdown.show(items,{event:e,title:"Size preset",initialExpanded:p.dropdown_preset_expanded||false,
            onExpandedChange:v=>{p.dropdown_preset_expanded=v;},
            callback:value=>{
                if(value==="manage"){this.handleManagePresets();return;}
                const [group,name]=JSON.parse(value);
                this.applyPreset(group,name);
            }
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

        if (dropdownName === 'presetDropdown') {
            this.showPresetSelector(e);
            return;
        } else if (dropdownName === 'resolutionDropdown') {
            items = this.resolutions;
            title = 'Output preset (16:9 equivalent)';
            propertyKey = 'dropdown_resolution_expanded';
            callback = (value) => {
                const resolutionValue = value.trim();
                if (!/^\d+\s*p?$/i.test(resolutionValue)||!(parseInt(resolutionValue,10)>=1&&parseInt(resolutionValue,10)<=32768))
                    return this.formatFailure("Enter an equivalent height from 1 to 32768 px");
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

    handleManagePresets() {
        log.debug("Manage Presets button clicked - opening dialog");
        this.presetManagerDialog.show();
    }
};
