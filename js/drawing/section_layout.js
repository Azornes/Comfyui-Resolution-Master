import { formatScaleFactor } from "../scaling/scaling_math.js";

export function workspaceStatus(props) {
    const mode = ({manual: "Factor", resolution: "Preset", megapixels: "Megapixels"})[props.rescaleMode] || "Preset";
    const factor = Number(props.rescaleValue);
    const rules = [
        props.autoFitOnChange && "Fit",
        props.autoResizeOnChange && "Resize"
    ].filter(Boolean);
    return {
        scale: `Output: ${mode} · ${formatScaleFactor(factor,props.rescaleMode==="manual")}`,
        auto: `Auto ${props.autoDetect ? "on" : "off"} · ${rules.length ? rules.join(" → ") : "No actions"}`,
        autoEnabled: Boolean(props.autoDetect)
    };
}
