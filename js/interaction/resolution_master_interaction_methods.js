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
    handleMouseDown(e, pos, canvas) {
        const node = this.node;
        const props = node.properties;

        const relX = e.canvasX - node.pos[0];
        const relY = e.canvasY - node.pos[1];

        if (props.mode !== "Manual Sliders") {
            if (this.controls.canvas2dRightHandle && this.isPointInControl(relX, relY, this.controls.canvas2dRightHandle)) {
                this.activeDrag = 'canvas2dRightHandle';
                
                return true;
            }

            if (this.controls.canvas2dTopHandle && this.isPointInControl(relX, relY, this.controls.canvas2dTopHandle)) {
                this.activeDrag = 'canvas2dTopHandle';
                
                return true;
            }
            const c2d = this.controls.canvas2d;
            if (c2d && this.isPointInControl(relX, relY, c2d)) {
                this.activeDrag = 'canvas2d';
                this.canvasDragAspectLock = this.createAspectLock();
                
                this.updateCanvasValue(relX - c2d.x, relY - c2d.y, c2d.w, c2d.h, e.shiftKey || props.aspectLock, e.ctrlKey);
                return true;
            }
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

            if (this.activeDrag === 'canvas2d') {
                const c2d = this.controls.canvas2d;
                if (c2d) {
                    this.updateCanvasValue(relX - c2d.x, relY - c2d.y, c2d.w, c2d.h, e.shiftKey || node.properties.aspectLock, e.ctrlKey);
                }
                return true;
            }

            if (this.activeDrag === 'canvas2dRightHandle') {
                const c2d = this.controls.canvas2d;
                if (c2d) {
                    this.updateCanvasValueWidth(relX - c2d.x, c2d.w, e.ctrlKey);
                }
                return true;
            }

            if (this.activeDrag === 'canvas2dTopHandle') {
                const c2d = this.controls.canvas2d;
                if (c2d) {
                    this.updateCanvasValueHeight(relY - c2d.y, c2d.h, e.ctrlKey);
                }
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
        if (this.controls.canvas2dRightHandle && this.isPointInControl(relX, relY, this.controls.canvas2dRightHandle)) {
            newHover = 'canvas2dRightHandle';
        } else if (this.controls.canvas2dTopHandle && this.isPointInControl(relX, relY, this.controls.canvas2dTopHandle)) {
            newHover = 'canvas2dTopHandle';
        } else {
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
        this.canvasDragAspectLock = null;
        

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
            swapBtn: () => this.handleSwap(),
            aspectLockBtn: () => {const p=this.node.properties;p.aspectLock=!p.aspectLock;p.aspectLockRatio=p.aspectLock?Number(this.widthWidget?.value??p.valueX)/Math.max(1,Number(this.heightWidget?.value??p.valueY)):null;this.requestCanvasUpdate(true);},
            baseWidthUpBtn: () => this.stepReferenceDimension("width",1),
            baseWidthDownBtn: () => this.stepReferenceDimension("width",-1),
            baseHeightUpBtn: () => this.stepReferenceDimension("height",1),
            baseHeightDownBtn: () => this.stepReferenceDimension("height",-1),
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
            background: linear-gradient(135deg, rgba(37,37,37,0.98) 0%, rgba(20,20,20,0.98) 100%);
            border: 1px solid rgba(210, 220, 235, 0.28);
            border-radius: 14px; box-shadow: 0 24px 70px rgba(0,0,0,0.82), inset 0 1px 0 rgba(255,255,255,0.05);
            color: #ddd; font-family: Arial, sans-serif; padding: 0;
            transform: scale(${HELP_DIALOG_SCALE}); transform-origin: center center;
        `;

        dialog.innerHTML = `
            <div style="padding:28px 40px 22px;">
                <div style="display:flex; align-items:center; justify-content:space-between; gap:18px; margin-bottom:30px;">
                    <div style="font-size:36px; line-height:1.1; font-weight:800; color:#e9e9e9; letter-spacing:0; text-shadow:0 2px 18px rgba(255,255,255,0.13);">Resolution Master Help</div>
                    <button type="button" data-close aria-label="Close" style="width:50px; height:50px; border-radius:9px; border:1px solid rgba(210,220,235,0.25); background:linear-gradient(180deg, rgba(80,80,80,0.85), rgba(45,45,45,0.9)); color:#eee; cursor:pointer; font-size:28px; line-height:1; box-shadow:inset 0 1px 0 rgba(255,255,255,0.08), 0 8px 18px rgba(0,0,0,0.35);">&times;</button>
                </div>

                <section style="margin-bottom:30px;">
                    <div style="display:grid; grid-template-columns:26px minmax(0, 1fr); align-items:center; column-gap:10px; margin-bottom:14px; color:#d9d9d9;">
                        <span style="display:flex; align-items:center; justify-content:center; width:26px; color:#bfc3c7;">${inlineSvgIcons.keyboard}</span>
                        <div style="font-size:24px; line-height:1.2; font-weight:800; color:#e4e4e4;">2D Canvas Shortcuts</div>
                    </div>
                    <div style="border:1px solid rgba(210,220,235,0.16); border-radius:8px; overflow:hidden; background:rgba(10,10,10,0.17);">
                        <div style="display:grid; grid-template-columns:minmax(0, 1fr) minmax(0, 1.15fr); align-items:center; min-height:60px; border-bottom:1px solid rgba(210,220,235,0.12);">
                            <div style="display:flex; align-items:center; flex-wrap:wrap; gap:8px; min-width:0; padding:10px 24px;">
                                <span style="display:inline-flex; align-items:center; gap:8px; min-height:36px; padding:0 13px; border:1px solid rgba(210,220,235,0.17); border-radius:6px; background:linear-gradient(180deg, rgba(78,78,78,0.78), rgba(40,40,40,0.8)); box-shadow:inset 0 1px 0 rgba(255,255,255,0.08); color:#f0f0f0; font-size:18px; white-space:nowrap;">${inlineSvgIcons.mouse}<span>Drag</span></span>
                            </div>
                            <div style="padding:10px 22px; color:#e2e2e2; font-size:18px; line-height:1.35; border-left:1px solid rgba(210,220,235,0.08);">Set width and height</div>
                        </div>
                        <div style="display:grid; grid-template-columns:minmax(0, 1fr) minmax(0, 1.15fr); align-items:center; min-height:60px; border-bottom:1px solid rgba(210,220,235,0.12);">
                            <div style="display:flex; align-items:center; flex-wrap:wrap; gap:8px; min-width:0; padding:10px 24px;">
                                <span style="display:inline-flex; align-items:center; min-height:36px; padding:0 13px; border:1px solid rgba(210,220,235,0.17); border-radius:6px; background:linear-gradient(180deg, rgba(78,78,78,0.78), rgba(40,40,40,0.8)); box-shadow:inset 0 1px 0 rgba(255,255,255,0.08); color:#f0f0f0; font-size:18px; white-space:nowrap;">Shift</span>
                                <span style="color:#f0f0f0; font-weight:700;">+</span>
                                <span style="display:inline-flex; align-items:center; gap:8px; min-height:36px; padding:0 13px; border:1px solid rgba(210,220,235,0.17); border-radius:6px; background:linear-gradient(180deg, rgba(78,78,78,0.78), rgba(40,40,40,0.8)); box-shadow:inset 0 1px 0 rgba(255,255,255,0.08); color:#f0f0f0; font-size:18px; white-space:nowrap;">${inlineSvgIcons.mouse}<span>Drag</span></span>
                            </div>
                            <div style="padding:10px 22px; color:#e2e2e2; font-size:18px; line-height:1.35; border-left:1px solid rgba(210,220,235,0.08);">Keep aspect ratio</div>
                        </div>
                        <div style="display:grid; grid-template-columns:minmax(0, 1fr) minmax(0, 1.15fr); align-items:center; min-height:60px; border-bottom:1px solid rgba(210,220,235,0.12);">
                            <div style="display:flex; align-items:center; flex-wrap:wrap; gap:8px; min-width:0; padding:10px 24px;">
                                <span style="display:inline-flex; align-items:center; min-height:36px; padding:0 13px; border:1px solid rgba(210,220,235,0.17); border-radius:6px; background:linear-gradient(180deg, rgba(78,78,78,0.78), rgba(40,40,40,0.8)); box-shadow:inset 0 1px 0 rgba(255,255,255,0.08); color:#f0f0f0; font-size:18px; white-space:nowrap;">Ctrl</span>
                                <span style="color:#f0f0f0; font-weight:700;">+</span>
                                <span style="display:inline-flex; align-items:center; gap:8px; min-height:36px; padding:0 13px; border:1px solid rgba(210,220,235,0.17); border-radius:6px; background:linear-gradient(180deg, rgba(78,78,78,0.78), rgba(40,40,40,0.8)); box-shadow:inset 0 1px 0 rgba(255,255,255,0.08); color:#f0f0f0; font-size:18px; white-space:nowrap;">${inlineSvgIcons.mouse}<span>Drag</span></span>
                            </div>
                            <div style="padding:10px 22px; color:#e2e2e2; font-size:18px; line-height:1.35; border-left:1px solid rgba(210,220,235,0.08);">Disable canvas snap (when host passes Ctrl; otherwise use menu)</div>
                        </div>
                        <div style="display:grid; grid-template-columns:minmax(0, 1fr) minmax(0, 1.15fr); align-items:center; min-height:60px;">
                            <div style="display:flex; align-items:center; flex-wrap:wrap; gap:8px; min-width:0; padding:10px 24px;">
                                <span style="display:inline-flex; align-items:center; min-height:36px; padding:0 13px; border:1px solid rgba(210,220,235,0.17); border-radius:6px; background:linear-gradient(180deg, rgba(78,78,78,0.78), rgba(40,40,40,0.8)); box-shadow:inset 0 1px 0 rgba(255,255,255,0.08); color:#f0f0f0; font-size:18px; white-space:nowrap;">Ctrl</span>
                                <span style="color:#f0f0f0; font-weight:700;">+</span>
                                <span style="display:inline-flex; align-items:center; min-height:36px; padding:0 13px; border:1px solid rgba(210,220,235,0.17); border-radius:6px; background:linear-gradient(180deg, rgba(78,78,78,0.78), rgba(40,40,40,0.8)); box-shadow:inset 0 1px 0 rgba(255,255,255,0.08); color:#f0f0f0; font-size:18px; white-space:nowrap;">Shift</span>
                                <span style="color:#f0f0f0; font-weight:700;">+</span>
                                <span style="display:inline-flex; align-items:center; gap:8px; min-height:36px; padding:0 13px; border:1px solid rgba(210,220,235,0.17); border-radius:6px; background:linear-gradient(180deg, rgba(78,78,78,0.78), rgba(40,40,40,0.8)); box-shadow:inset 0 1px 0 rgba(255,255,255,0.08); color:#f0f0f0; font-size:18px; white-space:nowrap;">${inlineSvgIcons.mouse}<span>Drag</span></span>
                            </div>
                            <div style="padding:10px 22px; color:#e2e2e2; font-size:18px; line-height:1.35; border-left:1px solid rgba(210,220,235,0.08);">Keep aspect ratio with canvas snap disabled (when host passes Ctrl)</div>
                        </div>
                    </div>
                </section>

                <section>
                    <div style="display:grid; grid-template-columns:26px minmax(0, 1fr); align-items:center; column-gap:10px; color:#d9d9d9;">
                        <span style="display:flex; align-items:center; justify-content:center; width:26px; color:#bfc3c7;">${inlineSvgIcons.tip}</span>
                        <div style="font-size:24px; line-height:1.2; font-weight:800; color:#e4e4e4;">Tip</div>
                    </div>
                    <div style="margin:13px 0 0 36px; color:#b9b9b9; font-size:18px; line-height:1.45;">Click most numeric values to enter a custom value.</div>
                </section>
            </div>
            <div style="display:flex; align-items:center; justify-content:space-between; gap:18px; flex-wrap:wrap; padding:20px 40px 24px; border-top:1px solid rgba(210,220,235,0.18); background:rgba(255,255,255,0.02);">
                <div style="display:flex; align-items:center; gap:14px; min-width:0; color:#bdbdbd; font-size:18px; line-height:1.4;">
                    <span style="display:inline-flex; align-items:center; justify-content:center; width:40px; height:40px; border-radius:50%; color:#f2cc60; background:rgba(242,204,96,0.14); border:1px solid rgba(242,204,96,0.42); box-shadow:0 0 20px rgba(242,204,96,0.12);">${inlineSvgIcons.star}</span>
                    <span>If this node helps you, please consider <span style="color:#f2cc60; font-weight:700;">starring</span> the repository.</span>
                </div>
                <a href="https://github.com/Azornes/Comfyui-Resolution-Master" target="_blank" rel="noopener noreferrer" style="display:inline-flex; align-items:center; justify-content:center; gap:10px; min-height:44px; padding:0 18px; border:1px solid rgba(210,220,235,0.18); border-radius:7px; color:#f2f2f2; background:linear-gradient(180deg, rgba(48,48,48,0.72), rgba(26,26,26,0.88)); box-shadow:inset 0 1px 0 rgba(255,255,255,0.06), 0 6px 16px rgba(0,0,0,0.25); text-decoration:none; font-size:18px; white-space:nowrap;">
                    <span style="color:#f2f2f2;">${inlineSvgIcons.github}</span>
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
            props.showCalcInfo = !props.showCalcInfo;
            this.requestCanvasUpdate(true);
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

    stepReferenceDimension(axis, direction) {
        const p=this.node.properties;
        const current=axis==="width"?this.widthWidget?.value??p.valueX:this.heightWidget?.value??p.valueY;
        this.setReferenceDimension(axis,Number(current)+direction*Math.max(1,Number(p.snapValue)||1));
    },

    setReferenceDimension(axis,value,options={}) {
        const p=this.node.properties;
        const next=editDimensions({width:this.widthWidget?.value??p.valueX,height:this.heightWidget?.value??p.valueY,axis,value,locked:p.aspectLock,ratio:p.aspectLockRatio,props:p,canvas:!!options.canvas});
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
            [p.canvas_snap !== false ? "Canvas grid snap: on — turn off" : "Canvas grid snap: off — turn on",()=>{
                p.canvas_snap = p.canvas_snap === false;
                this.requestCanvasUpdate(true);
            }],
            [p.smartFit?"Smart fit: on — turn off":"Smart fit: off — turn on",()=>this.handleToggleClick("smartFitToggle")],
            [p.showCalcInfo?"Model info: on — hide":"Model info: off — show",()=>this.handleToggleClick("calcInfoToggle")],
            [this.collapsedSections.extraControls?"Full workspace":"Canvas only",()=>this.handleSectionHeaderClick("extraControlsHeader")],
            ...["Manual","Manual Sliders","Common Resolutions","Aspect Ratios"].filter(mode=>mode!==p.mode).map(mode=>["Mode: "+mode,()=>this.setWorkspaceMode(mode)]),
            ["Help",()=>this.showHelpDialog()]
        ]);
        this.searchableDropdown.show([...commands.keys()],{event:e,title:"Resolution Master",callback:value=>commands.get(value)?.()});
    },

    handleSectionHeaderClick(headerKey) {
        if(headerKey==="extraControlsHeader")this.setFocusMode(!this.collapsedSections.extraControls);
    },

    updateSliderValue(sliderName, x, w) {
        const props = this.node.properties;
        let value = Math.max(0, Math.min(1, x / w));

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
            props[config.prop] = Math.round(newValue / config.step) * config.step;

            if (sliderName === 'megapixelsSlider' || sliderName === 'scaleSlider') {
                props[config.prop] = roundSliderValue(props[config.prop], config.step);
            }

            if (config.updateOn) {
                this.updateRescaleValue();
            }

            if (sliderName === 'widthSlider') {
                this.setDimensions(props.valueX, this.heightWidget.value);
            } else if (sliderName === 'heightSlider') {
                this.setDimensions(this.widthWidget.value, props.valueY);
            } else if (sliderName.includes('Slider')) {
                this.handlePropertyChange();
            }
        }

        this.requestCanvasUpdate(true);
    },

    showPresetSelector(e, mode) {
        const props = this.node.properties;
        const allPresets = this.getAllPresets();
        const presets = allPresets[props.selectedCategory];
        if (!presets) return;

        const commonCallback = (presetName) => {
            this.applyPreset(props.selectedCategory, presetName);
        };

        const commonModeChange = (newMode) => {
            props.preset_selector_mode = newMode;
            this.showPresetSelector(e, newMode);
        };

        if (mode === 'list') {
            const presetItems = Object.entries(presets)
                .filter(([name, dims]) => !dims.isHidden)
                .map(([name, dims]) => {
                    const isCustom = this.customPresetsManager.isCustomPreset(props.selectedCategory, name);
                    return {
                        text: `${name} (${dims.width}\u00d7${dims.height})`,
                        isCustom: isCustom
                    };
                });

            this.searchableDropdown.show(presetItems, {
                event: e,
                title: 'Select Preset',
                currentMode: 'list',
                initialExpanded: props.dropdown_preset_expanded || false,
                onExpandedChange: (isExpanded) => {
                    props.dropdown_preset_expanded = isExpanded;
                },
                callback: (selectedItem) => {
                    const presetName = selectedItem.replace(/\s*\([^)]*\)$/, '');
                    commonCallback(presetName);
                },
                onModeChange: () => commonModeChange('visual')
            });
        } else {
            this.aspectRatioSelector.show(presets, {
                event: e,
                selectedPreset: props.selectedPreset,
                currentMode: 'visual',
                callback: commonCallback,
                onModeChange: () => commonModeChange('list')
            });
        }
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
                    this.latentTypeWidget.value = selectedType.value;
                    log.debug(`Latent type manually changed to: ${selectedType.value}`);
                    this.requestCanvasUpdate(true);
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
            const selectorMode = props.preset_selector_mode || 'visual';
            this.showPresetSelector(e, selectorMode);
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

    handleSwap() {
        if (!this.validateWidgets()) return;

        const newWidth = this.heightWidget.value;
        const newHeight = this.widthWidget.value;
        this.setDimensions(newWidth, newHeight);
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
