import { FORMAT_PRESETS, TABS, TAB_LABELS, parseRatio } from "../canvas/format_model.js";
import { tooltips } from "../config/resolution_master_tooltips.js";
export const LABELS=Object.freeze({
    ...Object.fromEntries(FORMAT_PRESETS.map(r=>["format_"+r,"Aspect ratio "+r])),
    ...Object.fromEntries(TABS.map(t=>["tab_"+t,TAB_LABELS[t]])),
    widthLockBtn:"Lock width",heightLockBtn:"Lock height",formatCustomBtn:"Custom aspect ratio",megapixelLockBtn:"Lock megapixels",baseMPSlider:"Base target megapixels",baseMPValueArea:"Edit base target megapixels",
    ...Object.fromEntries([0.1,1,2,4,8,16,20,30].map(n=>["baseMP_"+n,"Set base target "+n+" megapixels"])),
    workspaceStatusBtn:"Workspace status details",compactToggleBtn:"Compact workspace",compactHelpBtn:"Show Resolution Master help",
    widthSlider:"Width",heightSlider:"Height",
    liveHeaderBtn:"Use detected image size",headerLatValueArea:"Select latent format",menuBtn:"Resolution Master options",
    widthValueArea:"Edit output width",heightValueArea:"Edit output height",batchSizeValueArea:"Edit batch size",
    categoryDropdown:"Select model profile",presetDropdown:"Select resolution preset",
    aspectLockBtn:"Lock aspect ratio",swapBtn:"Swap dimensions",snapStepDropdown:"Select snap step or apply snap",
    upscaleRadio:"Factor",resolutionRadio:"Preset",megapixelsRadio:"Megapixels",
    scaleSlider:"Scale factor",megapixelsSlider:"Output megapixels",resolutionDropdown:"Output preset (16:9 equivalent)",scaleValueArea:"Edit scale factor",resolutionValueArea:"Set preset via factor",megapixelsValueArea:"Edit output megapixels",
    preserveScalingRatioCheckbox:"Prioritize ratio during scaling",preserveScalingSnapCheckbox:"Prioritize snap during scaling",
    autoDetectToggle:"Detect connected image",detectedInfo:"Apply detected dimensions",
    autoFitBtn:tooltips.autoFitBtn,autoFitCheckbox:"Automatically fit to preset",autoResizeBtn:tooltips.autoResizeBtn,autoResizeCheckbox:"Automatically resize",autoSnapBtn:tooltips.autoSnapBtn,autoSnapCheckbox:"Automatically snap",autoCalcBtn:tooltips.autoCalcBtn,customCalcCheckbox:"Automatically apply model rules"
});
export const LOCK_BUTTONS=Object.freeze({widthLockBtn:"width",heightLockBtn:"height",aspectLockBtn:"ratio",megapixelLockBtn:"mp"});
export const BOOLEAN={preserveScalingRatioCheckbox:"preserveScalingRatio",preserveScalingSnapCheckbox:"preserveScalingSnap",autoDetectToggle:"autoDetect",autoFitCheckbox:"autoFitOnChange",autoResizeCheckbox:"autoResizeOnChange",autoSnapCheckbox:"autoSnapOnChange",customCalcCheckbox:"useCustomCalc"};
export const RADIO={upscaleRadio:"manual",resolutionRadio:"resolution",megapixelsRadio:"megapixels"};
export const SLIDER={baseMPSlider:["baseTargetMegapixels","base_mp_min","base_mp_max","base_mp_step"],scaleSlider:["upscaleValue","scaling_slider_min","scaling_slider_max","scaling_slider_step"],megapixelsSlider:["targetMegapixels","megapixels_slider_min","megapixels_slider_max","megapixels_slider_step"],
    widthSlider:["valueX","manual_slider_min_w","manual_slider_max_w"],
    heightSlider:["valueY","manual_slider_min_h","manual_slider_max_h"]};

const ACTIONS = Object.freeze({
    menuBtn: ["showReferenceMenu"],
    workspaceStatusBtn:["showWorkspaceStatus"],
    formatCustomBtn:["showCustomRatio"],
    snapStepDropdown: ["showReferenceSnapMenu"],
    headerLatValueArea: ["showLatentTypeSelector"],
    compactToggleBtn: ["toggleWorkspaceView"],
    compactHelpBtn: ["showHelpDialog"],
    detectedInfo: ["handleButtonClick", "detectedInfo"],
});
const BUTTONS = new Set(["swapBtn","autoFitBtn","autoResizeBtn","autoSnapBtn","autoCalcBtn","liveHeaderBtn","snapBtn","managePresetsBtn"]);
const DROPDOWNS = new Set(["categoryDropdown","presetDropdown","resolutionDropdown"]);
const VALUES = Object.freeze({
    baseMPValueArea:"baseMPValueArea",
    widthValueArea:"widthValueArea",heightValueArea:"heightValueArea",
    scaleValueArea:"scaleValueArea",resolutionValueArea:"resolutionValueArea",megapixelsValueArea:"megapixelsValueArea",batchSizeValueArea:"batchSizeValueArea",snapValueArea:"snapValueArea"
});
const TOGGLES = new Set(["autoDetectToggle","smartFitToggle","calcInfoToggle"]);
// Semantic actions are shared by pointer and keyboard; coordinates are only
// passed to menus/dialogs as an anchor, never used to find the control again.
export function activateControl(controller, key, anchor) {
    if(controller.isResolutionControlDisabled?.(key))return false;
    if(key.startsWith("format_")){
        const ratio=parseRatio(key.slice(7));if(ratio===null)return false;controller.selectFormatRatio(ratio);return true;
    }
    if(key.startsWith("tab_")&&TABS.includes(key.slice(4))){controller.selectWorkspaceTab(key.slice(4));return true;}
    if(key.startsWith("baseMP_")){controller.setBaseTargetMP(Number(key.slice(7)));return true;}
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
