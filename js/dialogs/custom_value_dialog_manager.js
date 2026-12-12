import { STALE_CALCULATION } from "../calculations/calculation_request.js";
import { SCALING_LIMITS } from "../calculations/calculation_settings.js";
import { MP_MIN, MP_MAX, parseDecimal, parseRatio, ratioLabel } from "../canvas/format_model.js";
import { requestedPair } from "../canvas/resolution_math.js";

export function numericField(rm, key) {
    const p = rm.node.properties;
    switch (key) {
        case "widthValueArea":
        case "heightValueArea": {
            const width = key === "widthValueArea";
            const nominal = requestedPair(rm.getResolutionIntent(), rm.currentResolution());
            return {name: width ? "width" : "height", label: width ? "Width (px)" : "Height (px)",
                original: nominal[width ? 0 : 1], integer: true, get min() { return rm.getResolutionGrid(); }, max: 32768};
        }
        case "baseMPValueArea":
            return {name: "baseMP", label: "Base MP target", original: rm.getFormatState().targetMP,
                min: MP_MIN, max: MP_MAX, hint: "Enter 0.1–30 MP. The slider uses 0.1 MP steps."};
        case "ratio":
            return {name: "ratio", label: "Aspect ratio", original: rm.getFormatState().ratio,
                hint: "Enter width:height or a decimal, from 1:32 to 32:1."};
        case "batchSizeValueArea":
            return {name: "batch_size", label: "Batch", original: rm.batchSizeWidget?.value ?? p.batch_size ?? 1,
                integer: true, min: 1, max: 4096};
        case "scaleValueArea":
            return {name: "upscaleValue", label: "Scale factor (×)", original: p.upscaleValue,
                min: 0, max: SCALING_LIMITS.upscaleValue, factor: true, hint: "Enter a factor or /2 for half size."};
        case "megapixelsValueArea":
            return {name: "targetMegapixels", label: "Scale to MP", original: p.targetMegapixels,
                min: 0, max: SCALING_LIMITS.targetMegapixels};
        case "resolutionValueArea":
            return {name: "targetResolution", label: "Calculate from factor (×)", original: rm.getScaleFactor("resolution"),
                factor: true, hint: "Enter a factor or /2 to calculate a 16:9 equivalent."};
    }
}

// Compare with the exact request before checking edit limits. A loaded or
// calculated value outside the manual range must still round-trip untouched.
export function inspectEdit(rm, field, raw) {
    const {name, original, integer, min, max, factor} = field;
    const text = raw.trim();
    if (text === String(original)) return {unchanged: true};
    let value;
    if (name === "ratio") {
        value = parseRatio(text);
        if (value === null) return {error: "Use a ratio from 1:32 to 32:1, such as 3:2."};
    } else if (factor && text.startsWith("/")) {
        const divisor = parseDecimal(text.slice(1));
        if (!(divisor > 0) || !Number.isFinite(1 / divisor)) return {error: "Enter a positive divisor after /."};
        value = 1 / divisor;
    } else {
        value = parseDecimal(text);
        if (integer && !/^\d+$/.test(text)) return {error: "Enter a whole number using digits only."};
        if (value === null) return {error: "Use a decimal point or comma. Omit units and grouping."};
    }
    if (value === original) return {unchanged: true};
    if (name === "targetResolution") {
        const [width, height] = rm.currentResolution();
        const target = Math.sqrt(width * height * value * value / (16 / 9));
        if (target < .5 || target > SCALING_LIMITS.targetResolution + .5)
            return {error: "Choose a factor that gives a 16:9 equivalent from 1p to 32768p."};
    } else if (name !== "ratio" && (value < min || value > max)) {
        return {error: `Enter a value from ${min} to ${max}.`};
    }
    let action;
    if (name === "width" || name === "height") action = {kind: name, value};
    if (name === "ratio") action = {kind: "ratio", value};
    if (name === "baseMP") action = {kind: "area", value: value * 1e6, ratio: rm.getFormatState().ratio};
    if (!action) return {value};
    const {pair, error} = rm.resolveRequest(action);
    if (!pair) return {error};
    const grid = rm.getResolutionGrid();
    const current = rm.currentResolution();
    const same = pair.every((n, i) => n === current[i]);
    return {value, action, preview: `Preview ${pair.join(" × ")} · ${grid} px grid` +
        (same ? ". New request may change size on another grid." : "")};
}

export class CustomValueDialogManager {
    constructor(rm) {
        this.rm = rm;
    }

    showCustomValueDialog(key) {
        if (this.closeWrapper) return;
        const field = numericField(this.rm, key);
        if (!field) return;
        const dialog = document.createElement("dialog");
        dialog.className = "litegraph-custom-input-dialog resolution-master-numeric";
        dialog.setAttribute("aria-labelledby", "numericLabel");
        dialog.innerHTML = `
            <form>
                <label id="numericLabel" for="customValueInput"></label>
                <input id="customValueInput" type="text" autocomplete="off" spellcheck="false"
                    aria-describedby="validationMessage infoMessage" autofocus>
                <div aria-live="polite">
                    <div id="validationMessage"></div>
                    <div id="infoMessage"></div>
                </div>
                <div><button id="cancelBtn" type="button">Cancel</button><button id="applyBtn" type="submit">Apply</button></div>
            </form>`;
        const input = dialog.querySelector("#customValueInput");
        const apply = dialog.querySelector("#applyBtn");
        const error = dialog.querySelector("#validationMessage");
        const info = dialog.querySelector("#infoMessage");
        dialog.querySelector("label").textContent = field.label;
        input.inputMode = field.integer ? "numeric" : field.factor || field.name === "ratio" ? "text" : "decimal";
        const ratio = field.name === "ratio" && ratioLabel(field.original);
        input.value = ratio && parseRatio(ratio) === field.original ? ratio : String(field.original);

        let preview;
        const validate = () => {
            const edit = inspectEdit(this.rm, field, input.value);
            preview = edit.preview;
            input.setAttribute("aria-invalid", String(Boolean(edit.error)));
            error.textContent = edit.error ?? "";
            info.textContent = edit.error ? "" : edit.preview ?? field.hint ?? `Range ${field.min}–${field.max}`;
            apply.disabled = Boolean(edit.error);
            return edit;
        };
        input.addEventListener("input", validate);
        dialog.addEventListener("submit", async event => {
            event.preventDefault();
            if (!dialog.open || this.pendingResolution) return;
            const previous = preview;
            const edit = validate();
            if (edit.error || (edit.preview && edit.preview !== previous)) return;
            if (edit.unchanged) return this.closeCustomInputDialog();
            input.readOnly = apply.disabled = true;
            const ok = await this.applyCustomValue(field.name, edit.value, edit.action);
            if (dialog.open && !ok) {
                info.textContent = "";
                error.textContent = "Could not apply. Check the current size and try again.";
                input.readOnly = apply.disabled = false;
                input.focus();
            }
        });
        for (const type of ["keydown", "keyup"]) dialog.addEventListener(type, event => event.stopPropagation());
        dialog.addEventListener("cancel", event => {
            event.preventDefault();
            this.closeCustomInputDialog();
        });
        dialog.addEventListener("pointerdown", event => {
            if (event.target === dialog) this.closeCustomInputDialog();
        });
        dialog.querySelector("#cancelBtn").addEventListener("click", () => this.closeCustomInputDialog());
        this.closeWrapper = () => {
            dialog.close();
            dialog.remove();
            this.closeWrapper = null;
        };
        validate();
        document.body.append(dialog);
        dialog.showModal();
        input.select();
    }

    closeCustomInputDialog() {
        this.pendingResolution?.abort();
        this.pendingResolution = null;
        this.closeWrapper?.();
    }

    async applyCustomValue(name, value, action) {
        const rm = this.rm;
        if (rm._disposed || rm.hasLinkedParameter?.()) return false;
        if (name === "targetResolution") {
            if (!rm.validateWidgets()) return false;
            const operation = this.pendingResolution = new AbortController();
            const result = await rm.requestBackendCalculation("target_resolution_from_scale", {scale_value: value},
                {request: operation, silent: true});
            if (this.pendingResolution !== operation) return false;
            this.pendingResolution = null;
            // An image can commit between transport settlement and this continuation.
            if (result === STALE_CALCULATION || !result?.target_resolution ||
                result.width !== rm.widthWidget?.value || result.height !== rm.heightWidget?.value) return false;
            value = result.target_resolution;
        }
        if (name === "batch_size") {
            rm.withWorkspaceChange(() => {
                rm.node.properties.batch_size = value;
                if (rm.batchSizeWidget) rm.batchSizeWidget.value = value;
            });
            rm.requestCanvasUpdate(true);
        } else if (Object.hasOwn(SCALING_LIMITS, name)) {
            if (rm.commitScalingSetting(name, value) === false) return false;
        } else if (!rm.commitResolution(action)) return false;
        this.closeCustomInputDialog();
        return true;
    }
}
