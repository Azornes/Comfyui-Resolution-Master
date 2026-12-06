// Synchronous, closed semantic glyph registry. No host dependency or image pipeline.
// Decorative glyphs inherit currentColor; their controls own the accessible names.
// Vector exceptions retain optical/semantic detail where text candidates fall short.
const TEXT = Object.freeze({
    "swap": "⇄",
    "add": "+",
    "import": "↓",
    "export": "↑",
    "star": "★",
    "warning": "⚠︎",
    "success": "✓",
    "error": "✕",
    "summary": "≡",
    "empty": "□"
});
const VECTOR = Object.freeze({
    "width": "<svg viewBox=\"0 0 24 24\"><path fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" d=\"M4 5H20V19H4Z M1 12H23 M1 12L4 9 M1 12L4 15 M23 12L20 9 M23 12L20 15\"/></svg>",
    "height": "<svg viewBox=\"0 0 24 24\"><path fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" d=\"M12 2V22 M12 2L8 6 M12 2L16 6 M12 22L8 18 M12 22L16 18\"/></svg>",
    "ratio": "<svg viewBox=\"0 0 24 24\"><path fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" d=\"M3 9V4H9 M15 4H21V9 M21 15V20H15 M9 20H3V15\"/></svg>",
    "size": "<svg viewBox=\"0 0 24 24\"><path fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" d=\"M3 4H21V20H3Z M3 16L9 10L14 15L17 12L21 16\"/></svg>",
    "output": "<svg viewBox=\"0 0 24 24\"><path fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" d=\"M14 3H21V10 M21 3L13 11 M10 21H3V14 M3 21L11 13\"/></svg>",
    "batch": "<svg viewBox=\"0 0 24 24\"><path fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" d=\"M12 3L22 8L12 13L2 8Z M2 12L12 17L22 12 M2 16L12 21L22 16\"/></svg>",
    "lock": "<svg viewBox=\"0 0 24 24\"><path fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" d=\"M7 10V7A5 5 0 0 1 17 7V10 M5 10H19V22H5Z M12 14V18\"/></svg>",
    "unlock": "<svg viewBox=\"0 0 24 24\"><path fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" d=\"M7 10V7A5 5 0 0 1 17 7 M5 10H19V22H5Z M12 14V18\"/></svg>",
    "bolt": "<svg viewBox=\"0 0 24 24\"><path fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" d=\"M14 2L4 14H11L10 22L20 10H13Z\"/></svg>",
    "custom": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M10.638 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v3.417\"/><path d=\"M14.62 18.8A2.25 2.25 0 1 1 18 15.836a2.25 2.25 0 1 1 3.38 2.966l-2.626 2.856a.998.998 0 0 1-1.507 0z\"/></svg>",
    "delete": "<svg viewBox=\"0 0 24 24\" fill=\"currentColor\"><path d=\"M9,3V4H4V6H5V19A2,2 0 0,0 7,21H17A2,2 0 0,0 19,19V6H20V4H15V3H9M7,6H17V19H7V6M9,8V17H11V8H9M13,8V17H15V8H13Z\"/></svg>",
    "edit": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M13 21h8\"/><path d=\"m15 5 4 4\"/><path d=\"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z\"/></svg>",
    "settings": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M10.3 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.98a2 2 0 0 1 1.69.9l.66 1.2A2 2 0 0 0 12 6h8a2 2 0 0 1 2 2v3.3\"/><path d=\"m14.305 19.53.923-.382\"/><path d=\"m15.228 16.852-.923-.383\"/><path d=\"m16.852 15.228-.383-.923\"/><path d=\"m16.852 20.772-.383.924\"/><path d=\"m19.148 15.228.383-.923\"/><path d=\"m19.53 21.696-.382-.924\"/><path d=\"m20.772 16.852.924-.383\"/><path d=\"m20.772 19.148.924.383\"/><circle cx=\"18\" cy=\"18\" r=\"3\"/></svg>",
    "duplicate": "<svg viewBox=\"0 0 24 24\" fill=\"currentColor\"><path d=\"M18 3H4a1 1 0 0 0-1 1v14a1 1 0 1 1-2 0V4a3 3 0 0 1 3-3h14a1 1 0 1 1 0 2Z\"/><path d=\"M13 11a1 1 0 0 1 2 0v2h2a1 1 0 1 1 0 2h-2v2a1 1 0 1 1-2 0v-2h-2a1 1 0 1 1 0-2h2v-2Z\"/><path fill-rule=\"evenodd\" clip-rule=\"evenodd\" d=\"M20 5a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3h12Zm1 3a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8Z\"/></svg>",
    "tip": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M9 18h6\"></path><path d=\"M10 22h4\"></path><path d=\"M12 2a7 7 0 0 0-4 12.74V16h8v-1.26A7 7 0 0 0 12 2Z\"></path></svg>",
    "github": "<svg viewBox=\"0 0 16 16\" fill=\"currentColor\"><path d=\"M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82A7.57 7.57 0 0 1 8 3.86c.68 0 1.36.09 2 .27 1.53-1.03 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.28.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.45.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z\"></path></svg>"
});
export const GLYPH_ROLES=Object.freeze([...Object.keys(TEXT),...Object.keys(VECTOR)]);
export const SVG_GLYPH_ROLES=Object.freeze(Object.keys(VECTOR));
const SIZES=new Set([12,14,15,16,18,20,24,48]);
const GAPS=new Set([0,3,4,6]);

/** Closed static markup: no user text or arbitrary HTML is interpolated. */
export function glyphMarkup(role,{size=14,before=0,after=0,workspace=false}={}){
    if(!GLYPH_ROLES.includes(role))throw new RangeError("Unknown glyph role: "+role);
    if(!SIZES.has(size)||!GAPS.has(before)||!GAPS.has(after))throw new RangeError("Unsupported glyph dimensions");
    const attrs=' data-rm-glyph="'+role+'" aria-hidden="true"'+(workspace?' class="rm-icon"':'');
    const slot='width:'+size+'px;height:'+size+'px;flex:none;vertical-align:middle;margin-left:'+before+'px;margin-right:'+after+'px;';
    if(Object.hasOwn(TEXT,role)){
        return '<span'+attrs+' style="display:inline-flex;align-items:center;justify-content:center;line-height:1;font-size:'+size+'px;font-variant-emoji:text;'+slot+'">'+TEXT[role]+'</span>';
    }
    // The host may reset SVG to display:block (e.g. Tailwind preflight).
    // An icon is an inline optical slot even within a prose label.
    return VECTOR[role].replace("<svg","<svg"+attrs+' focusable="false" style="display:inline-block;'+slot+'"');
}

/** Only replace changed decorative glyphs; retain the owning control. */
export function setGlyph(element,role,options){
    if(element.firstElementChild?.getAttribute("data-rm-glyph")===role)return;
    element.innerHTML=glyphMarkup(role,options);
}

/** Labels are text, never trusted markup. */
export function setGlyphLabel(element,role,label,options){
    element.innerHTML=glyphMarkup(role,options);
    element.appendChild(document.createTextNode(label));
}
