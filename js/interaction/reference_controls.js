import { FORMAT_PRESETS, TABS, TAB_LABELS, parseRatio } from "../canvas/format_model.js";

export const LABELS=Object.freeze({
    ...Object.fromEntries(FORMAT_PRESETS.map(r=>["format_"+r,"Aspect ratio "+r])),
    ...Object.fromEntries(TABS.map(t=>["tab_"+t,TAB_LABELS[t]])),
    widthLockBtn:"Lock width",heightLockBtn:"Lock height",formatCustomBtn:"Custom aspect ratio",megapixelLockBtn:"Lock megapixels",baseMPSlider:"Base target megapixels",baseMPValueArea:"Edit base target megapixels",
    ...Object.fromEntries([0.1,1,2,4,8,16,20,30].map(n=>["baseMP_"+n,"Set base target "+n+" megapixels"])),
    workspaceStatusBtn:"Workspace status details",compactToggleBtn:"Compact workspace",compactHelpBtn:"Show Resolution Master help",
    widthSlider:"Width",heightSlider:"Height",
    ratioBtn:"Edit aspect ratio",scaleShortcut:"Open Scale",headerLatValueArea:"Select latent format",menuBtn:"Resolution Master options",
    widthValueArea:"Edit output width",heightValueArea:"Edit output height",batchSizeValueArea:"Edit batch size",
    presetDropdown:"Select size preset",
    aspectLockBtn:"Lock aspect ratio",swapBtn:"Swap dimensions",
    upscaleRadio:"Factor",resolutionRadio:"16:9 equivalent",megapixelsRadio:"Scale to MP",
    scaleSlider:"Scale factor",megapixelsSlider:"Output megapixels",resolutionDropdown:"Output preset (16:9 equivalent)",scaleValueArea:"Edit scale factor",resolutionValueArea:"Calculate from factor",megapixelsValueArea:"Edit output megapixels",
    autoDetectToggle:"Follow image",detectedInfo:"Use image size",
    autoFitBtn:"Fit to preset",autoFitCheckbox:"Fit to preset",autoResizeBtn:"Apply to base",autoResizeCheckbox:"Apply scale"
});
export const LOCK_BUTTONS=Object.freeze({widthLockBtn:"width",heightLockBtn:"height",aspectLockBtn:"ratio",megapixelLockBtn:"mp"});
export function lockLabel(mode,axis){
    const name=axis==="mp"?"MP":axis;
    return (mode===axis?"Unlock ":mode==="all"?"Keep only ":"Keep ")+name;
}
export const BOOLEAN={autoDetectToggle:"autoDetect",autoFitCheckbox:"autoFitOnChange",autoResizeCheckbox:"autoResizeOnChange"};
export const RADIO={upscaleRadio:"manual",resolutionRadio:"resolution",megapixelsRadio:"megapixels"};
export const SLIDER={baseMPSlider:[],scaleSlider:["upscaleValue","scaling_slider_min","scaling_slider_max","scaling_slider_step"],megapixelsSlider:["targetMegapixels","megapixels_slider_min","megapixels_slider_max","megapixels_slider_step"],
    widthSlider:["valueX",null,"manual_slider_max_w"],
    heightSlider:["valueY",null,"manual_slider_max_h"]};

const ACTIONS = Object.freeze({
    menuBtn: ["showReferenceMenu"],
    workspaceStatusBtn:["showWorkspaceStatus"],
    formatCustomBtn:["showCustomRatio"],
    headerLatValueArea: ["showLatentTypeSelector"],
    compactToggleBtn: ["toggleWorkspaceView"],
    compactHelpBtn: ["showHelpDialog"],
    detectedInfo:["handleDetectedClick"],
    ratioBtn:["showCustomRatio"],
    scaleShortcut:["openWorkspaceTab","scaling"],
    ruleScaleBtn:["openWorkspaceTab","scaling"],
    stepsBtn:["openWorkspaceTab","automation"],
    backBtn:["setWorkspaceMode","Manual"],
    clearLockBtn:["toggleResolutionLock","none"],
});
const BUTTONS = new Set(["swapBtn","autoFitBtn","autoResizeBtn","runStepsBtn","managePresetsBtn"]);
const DROPDOWNS = new Set(["presetDropdown","resolutionDropdown"]);
const VALUES = Object.freeze({
    baseMPValueArea:"baseMPValueArea",
    widthValueArea:"widthValueArea",heightValueArea:"heightValueArea",
    scaleValueArea:"scaleValueArea",resolutionValueArea:"resolutionValueArea",megapixelsValueArea:"megapixelsValueArea",batchSizeValueArea:"batchSizeValueArea"
});
const TOGGLES = new Set(["autoDetectToggle"]);
// Semantic actions are shared by pointer and keyboard; coordinates are only
// passed to menus/dialogs as an anchor, never used to find the control again.
export function activateControl(controller, key, anchor) {
    if(controller.isResolutionControlDisabled?.(key))return false;
    if(key.startsWith("format_")){
        const ratio=parseRatio(key.slice(7));if(ratio===null)return false;controller.selectFormatRatio(ratio);return true;
    }
    if(key.startsWith("tab_")&&TABS.includes(key.slice(4))){controller.selectWorkspaceTab(key.slice(4));return true;}
    if(key.startsWith("baseMP_")){controller.setBaseTargetMP(Number(key.slice(7)));return true;}
    if(controller.withWorkspaceChange&&(LOCK_BUTTONS[key]||BOOLEAN[key]||RADIO[key]||key==="clearLockBtn"||key==="backBtn")){
        return controller.withWorkspaceChange(()=>dispatch(controller,key,anchor));
    }
    return dispatch(controller,key,anchor);
}

function dispatch(controller,key,anchor){
    const action = ACTIONS[key];
    if (action) {
        const [method, arg] = action;
        controller[method](arg ?? anchor);
    } else if (BUTTONS.has(key) || Object.hasOwn(LOCK_BUTTONS,key)) {
        controller.handleButtonClick(key);
    } else if (TOGGLES.has(key)) {
        controller.handleToggleClick(key);
    } else if (Object.hasOwn(BOOLEAN,key)) {
        controller.handleCheckboxClick(key);
    } else if (Object.hasOwn(RADIO,key)) {
        controller.handleRadioClick(key);
    } else if (DROPDOWNS.has(key)) {
        controller.showDropdownMenu(key,anchor);
    } else if (Object.hasOwn(VALUES,key)) {
        controller.customValueDialogManager.showCustomValueDialog(VALUES[key],anchor);
    } else return false;
    return true;
}
