// Owner-approved reference, 2026-12-04. See docs/design-reference.md.
// Layout is expressed in a 600-unit design space; input hit areas use real graph coordinates.
export const REFERENCE_WIDTH = 600;
export const REFERENCE_MIN_WIDTH = 560;
export const REFERENCE_HEIGHT = 794;
export const COMPACT_HEIGHT = 472;
export const METRIC_ROWS = Object.freeze(["width","height","ratio","size","rescale_factor","batch_size","latent"]);
export const OUTPUT_ROWS = Object.freeze(["width","height","rescale_factor","batch_size","latent"]);
export const REFERENCE_FONT = '"Arial", "Helvetica Neue", sans-serif';
export const PALETTE = Object.freeze({
    background: "#22252f", backgroundBottom: "#1a1c26", rim: "#8587ef",
    panel: "#262a35", panelBottom: "#1d1f26", inset: "#111319",
    border: "#464d60", divider: "#3d4353", field: "#30333d", fieldBottom: "#2c2f38",
    text: "#edf0f9", muted: "#c5cee0", quiet: "#a9b4c9",
    lavender: "#a299ff", width: "#8299fb", height: "#f18bb9", green: "#99efb8",
    blue: "#76a6fa", active: "#3d527b", disabled: "#747c8e",
});
export function referenceLayout(width, startY = 0, extraHeight = 0, compact = false) {
    const scale = width / REFERENCE_WIDTH;
    const rect = (x,y,w,h) => ({x:x*scale,y:startY+y*scale,w:w*scale,h:h*scale});
    const extra = compact ? 0 : Math.max(0, extraHeight) / scale;
    const metricRows=METRIC_ROWS.filter(key=>!compact||key!=="latent").map((key,i)=>({key,y:startY+(94+i*(compact?28:30))*scale}));
    const inputs=[{key:"input_image",y:startY+119*scale},{key:"model",y:startY+176*scale}];
    const outputs=OUTPUT_ROWS.map(key=>metricRows.find(row=>row.key===key)).filter(Boolean);
    if(compact)return {
        metricRows,inputs,outputs,scale,rect,height:COMPACT_HEIGHT*scale,
        shell:rect(1,1,598,470),header:rect(21,16,558,47),
        plot:rect(21,76,347,184),metrics:rect(382,76,197,184),
        formats:rect(13,268,574,92),mp:rect(13,366,574,64),
        feedback:rect(13,434,574,0),footer:rect(13,434,574,30)
    };
    return {
        metricRows,inputs,outputs,scale, rect, height: REFERENCE_HEIGHT*scale + Math.max(0, extraHeight),
        shell: rect(1,1,598,792+extra),
        header: rect(21,16,558,47),
        plot: rect(21,76,347,226+extra),
        metrics: rect(382,76,197,226+extra),
        formats: rect(13,310+extra,574,110),
        feedback: rect(13,425+extra,574,28),
        tabs: rect(13,457+extra,574,34),
        panel: rect(13,497+extra,574,235),
        footer: rect(13,741+extra,574,42),
    };
}
export function referenceMinimumHeight(width, startY = 0, compact = false) {
    return startY + referenceLayout(width,0,0,compact).height;
}
export function latentLabel(value) {
    return value === "latent_128x16" ? "LAT 128×16" : "LAT 4×8";
}
