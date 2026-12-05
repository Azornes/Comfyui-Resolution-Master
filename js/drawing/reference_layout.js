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
    background: "#22252f",
    panel: "#262a35", inset: "#111319",
    border: "#464d60", divider: "#3d4353", field: "#30333d", fieldBottom: "#2c2f38",
    text: "#edf0f9", muted: "#c5cee0", quiet: "#a9b4c9",
    lavender: "#a299ff", width: "#8299fb", height: "#f18bb9", green: "#99efb8",
    blue: "#76a6fa", active: "#3d527b", disabled: "#747c8e",
});
// Each control uses a rectangle relative to its containing region, in
// design units. Renderers never repeat a region's absolute origin.
export function referenceLayout(width,startY=0,extraHeight=0,compact=false){
    const scale=width/REFERENCE_WIDTH;
    const rect=(x,y,w,h)=>({x:x*scale,y:startY+y*scale,w:w*scale,h:h*scale});
    const within=(region,x,y,w,h)=>({x:region.x+x*scale,y:region.y+y*scale,w:w*scale,h:h*scale});
    const extra=compact?0:Math.max(0,extraHeight)/scale;
    // The host supplies the node title. Only the functional controls occupy
    // a small strip in the left column; the recovered space enlarges the editor.
    const upperBottom=76+(compact?184:226)+extra;
    const toolbar=rect(21,10,347,28);
    const plot=rect(21,44,347,upperBottom-44);
    const metrics=rect(382,10,197,upperBottom-10);
    const formats=rect(13,upperBottom+8,574,compact?92:110);
    const below=(region,gap,h)=>({x:region.x,y:region.y+region.h+gap*scale,w:region.w,h:h*scale});
    const metricKeys=METRIC_ROWS.filter(key=>!compact||key!=="latent");
    const metricStep=metrics.h/metricKeys.length;
    const metricRows=metricKeys.map((key,i)=>({key,y:metrics.y+(i+.5)*metricStep}));
    // Kept as descriptive anchors for compatibility with geometry tests, not sockets.
    const inputs=[{key:"input_image",y:startY+119*scale},{key:"model",y:startY+176*scale}];
    const outputs=OUTPUT_ROWS.map(key=>metricRows.find(row=>row.key===key)).filter(Boolean);
    const common={metricRows,metricStep,inputs,outputs,scale,rect,within,toolbar,plot,metrics,formats};
    if(compact){
        const mp=below(formats,6,64),footer=below(mp,4,30);
        return {...common,mp,footer,height:COMPACT_HEIGHT*scale,shell:rect(1,1,598,COMPACT_HEIGHT-2)};
    }
    const feedback=below(formats,5,28),tabs=below(feedback,4,34),panel=below(tabs,6,235),footer=below(panel,9,42);
    return {...common,feedback,tabs,panel,footer,height:REFERENCE_HEIGHT*scale+Math.max(0,extraHeight),shell:rect(1,1,598,REFERENCE_HEIGHT-2+extra)};
}
export function referenceMinimumHeight(width, startY = 0, compact = false) {
    return startY + referenceLayout(width,0,0,compact).height;
}
export function latentLabel(value) {
    return value === "latent_128x16" ? "LAT 128×16" : "LAT 4×8";
}
