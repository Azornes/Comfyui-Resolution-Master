import { FORMAT_PRESETS, TABS, parseRatio } from "../canvas/format_model.js";
export const LABELS=Object.freeze({
    ...Object.fromEntries(FORMAT_PRESETS.map(r=>["format_"+r,"Aspect ratio "+r])),
    ...Object.fromEntries(TABS.map(t=>["tab_"+t,t[0].toUpperCase()+t.slice(1)])),
    baseAlignmentDropdown:"Base alignment",formatCustomBtn:"Custom aspect ratio",megapixelLockBtn:"Lock megapixels",baseMPSlider:"Base target megapixels",baseMPValueArea:"Edit base target megapixels",
    ...Object.fromEntries([0.1,1,2,4,8,16,20,30].map(n=>["baseMP_"+n,"Set base target "+n+" megapixels"])),
    compactToggleBtn:"Expand full workspace",compactHelpBtn:"Show Resolution Master help",
    widthSlider:"Width",heightSlider:"Height",
    liveHeaderBtn:"Use detected image size",headerLatValueArea:"Select latent format",menuBtn:"Resolution Master options",
    widthValueArea:"Edit output width",heightValueArea:"Edit output height",batchSizeValueArea:"Edit batch size",latValueArea:"Select output latent format",
    categoryDropdown:"Select model profile",presetDropdown:"Select resolution preset",
    baseWidthValueArea:"Edit base width",baseHeightValueArea:"Edit base height",baseWidthUpBtn:"Increase width",baseWidthDownBtn:"Decrease width",baseHeightUpBtn:"Increase height",baseHeightDownBtn:"Decrease height",
    aspectLockBtn:"Lock aspect ratio",swapBtn:"Swap dimensions",snapStepDropdown:"Select snap step or apply snap",
    upscaleRadio:"Use multiplier for output factor",resolutionRadio:"Use target resolution for output factor",megapixelsRadio:"Use megapixels for output factor",
    scaleSlider:"Multiplier",megapixelsSlider:"Target megapixels",resolutionDropdown:"Target resolution",scaleValueArea:"Edit multiplier",resolutionValueArea:"Edit resolution factor",megapixelsValueArea:"Edit target megapixels",
    scaleBtn:"Apply multiplier",resolutionBtn:"Apply target resolution",megapixelsBtn:"Apply target megapixels",
    preserveScalingRatioCheckbox:"Prioritize ratio during scaling",preserveScalingSnapCheckbox:"Prioritize snap during scaling",
    autoDetectToggle:"Detect connected image",detectedInfo:"Apply detected dimensions",
    autoFitBtn:"Fit to preset now",autoFitCheckbox:"Automatically fit to preset",autoResizeBtn:"Resize now",autoResizeCheckbox:"Automatically resize",autoSnapBtn:"Snap now",autoSnapCheckbox:"Automatically snap",autoCalcBtn:"Apply model rules now",customCalcCheckbox:"Automatically apply model rules"
});
export const BOOLEAN={megapixelLockBtn:"megapixelLock",aspectLockBtn:"aspectLock",preserveScalingRatioCheckbox:"preserveScalingRatio",preserveScalingSnapCheckbox:"preserveScalingSnap",autoDetectToggle:"autoDetect",autoFitCheckbox:"autoFitOnChange",autoResizeCheckbox:"autoResizeOnChange",autoSnapCheckbox:"autoSnapOnChange",customCalcCheckbox:"useCustomCalc"};
export const RADIO={upscaleRadio:"manual",resolutionRadio:"resolution",megapixelsRadio:"megapixels"};
export const SLIDER={baseMPSlider:["baseTargetMegapixels","base_mp_min","base_mp_max","base_mp_step"],scaleSlider:["upscaleValue","scaling_slider_min","scaling_slider_max","scaling_slider_step"],megapixelsSlider:["targetMegapixels","megapixels_slider_min","megapixels_slider_max","megapixels_slider_step"],
    widthSlider:["valueX","manual_slider_min_w","manual_slider_max_w","manual_slider_step_w"],
    heightSlider:["valueY","manual_slider_min_h","manual_slider_max_h","manual_slider_step_h"]};

const ACTIONS = Object.freeze({
    menuBtn: ["showReferenceMenu"],
    formatCustomBtn:["showCustomRatio"],
    baseAlignmentDropdown:["showBaseAlignment"],
    snapStepDropdown: ["showReferenceSnapMenu"],
    headerLatValueArea: ["showLatentTypeSelector"],
    latValueArea: ["showLatentTypeSelector"],
    compactToggleBtn: ["handleSectionHeaderClick", "extraControlsHeader"],
    extraControlsHeader: ["handleSectionHeaderClick", "extraControlsHeader"],
    compactHelpBtn: ["showHelpDialog"],
    detectedInfo: ["handleButtonClick", "detectedInfo"],
});
const BUTTONS = new Set(["baseWidthUpBtn","baseWidthDownBtn","baseHeightUpBtn","baseHeightDownBtn","swapBtn","scaleBtn","resolutionBtn","megapixelsBtn","autoFitBtn","autoResizeBtn","autoSnapBtn","autoCalcBtn","liveHeaderBtn","snapBtn","managePresetsBtn"]);
const DROPDOWNS = new Set(["categoryDropdown","presetDropdown","resolutionDropdown"]);
const VALUES = Object.freeze({
    baseMPValueArea:"baseMPValueArea",
    widthValueArea:"widthValueArea",heightValueArea:"heightValueArea",baseWidthValueArea:"widthValueArea",baseHeightValueArea:"heightValueArea",
    scaleValueArea:"scaleValueArea",resolutionValueArea:"resolutionValueArea",megapixelsValueArea:"megapixelsValueArea",batchSizeValueArea:"batchSizeValueArea",snapValueArea:"snapValueArea"
});
const TOGGLES = new Set(["autoDetectToggle","smartFitToggle","calcInfoToggle"]);
export function isSliderControl(key) {
    return Object.hasOwn(SLIDER,key) || ["widthSlider","heightSlider","snapSlider"].includes(key);
}
// Semantic actions are shared by pointer and keyboard; coordinates are only
// passed to menus/dialogs as an anchor, never used to find the control again.
export function activateControl(controller, key, anchor) {
    if(key.startsWith("format_")){
        const ratio=parseRatio(key.slice(7));if(ratio===null)return false;controller.selectFormatRatio(ratio);return true;
    }
    if(key.startsWith("tab_")&&TABS.includes(key.slice(4))){controller.selectWorkspaceTab(key.slice(4));return true;}
    if(key.startsWith("baseMP_")){controller.setBaseTargetMP(Number(key.slice(7)));return true;}
    const action = ACTIONS[key];
    if (action) {
        const [method, arg] = action;
        controller[method](arg ?? anchor);
    } else if (BUTTONS.has(key) || key === "aspectLockBtn" || key==="megapixelLockBtn") {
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
