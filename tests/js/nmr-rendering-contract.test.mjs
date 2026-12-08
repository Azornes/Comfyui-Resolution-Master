import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { GLYPH_ROLES, SVG_GLYPH_ROLES, glyphMarkup } from "../../js/utils/semantic_glyphs.js";

const root=fileURLToPath(new URL("../../",import.meta.url));
const registry="js/utils/semantic_glyphs.js";
const colorProbe="js/drawing/canvas_theme.js";
const vendor=new Set(["js/lib/jsoneditor.min.js","js/lib/jsoneditor.min.css","js/lib/img/jsoneditor-icons.svg"]);
const paths=execFileSync("git",["ls-files","-z"],{cwd:root,encoding:"utf8"}).split("\0").filter(Boolean);
const owned=paths.filter(path=>path.startsWith("js/")&&!vendor.has(path)&&/\.(js|css|html)$/.test(path))
    .map(path=>[path,readFileSync(join(root,path),"utf8")]);

// Target known rendering sinks and import/resource patterns, rather than
// scanning arbitrary user labels or treating every SVG-related word as markup.
// This is a deliberately small source guard, not a JavaScript parser.
function violations(path,source){
    const result=[];
    let code=source.replace(/^\s*\/\/[^\n]*$/gm,"").replace(/\/\*[\s\S]*?\*\//g,"");
    // Auto-Detect owns one detached native image for geometry, not rendering.
    // Exempt only that allocation; every other image constructor remains banned.
    if(path==="js/auto_detect/auto_detect_methods.js"){
        code=code.replace(/^    beginOriginalImage\(next\) \{[\s\S]*?^    \},$/m,
            method=>method.replace(/^        const image=new Image\(\);$/m,""));
        if(/\b(?:appendChild|append|prepend|insertBefore|replaceChild|replaceChildren|insertAdjacentElement|drawImage)\s*\(/.test(code))
            result.push("image rendering");
    }
    const check=(regex,message)=>{if(regex.test(code))result.push(message);};
    check(/(?:\bnew\s+Image\s*\(|\bcreateElement\s*\(\s*["']img["']|(?:innerHTML|outerHTML)\s*=\s*["'\x60]\s*<img\b)/i,"image rendering");
    check(/data:image\/svg|(?:\bmask(?:-image)?|\bmaskImage)\s*[:=]\s*["'\x60]?\s*(?:url|image-set)\s*\(/i,"image mask/data SVG");
    if(path!==registry)check(/<svg[\s>]|createElement(?:NS)?\s*\([^;\n]*["']svg["']/i,"parallel SVG");
    if(path!==colorProbe)check(/<canvas[\s>]|createElement\s*\(\s*["']canvas["']/i,"owned canvas");
    check(/(?:from\s*|import\s*\(\s*)["'][^"']*(?:icon_utils\.js|lucide|fontawesome|heroicons|iconify)[^"']*["']/i,"external/deleted icon dependency");
    check(/(?:background(?:-image)?|backgroundImage|content)\s*[:=]\s*["'\x60]?\s*url\s*\(/i,"image resource");
    return result;
}
test("owned rendering sources cannot reintroduce deleted image paths",()=>{
    assert.equal(existsSync(join(root,"js/utils/icon_utils.js")),false);
    assert.ok(owned.some(([path])=>path==="js/lib/jsoneditor.theme_native.css"));
    for(const [path,source] of owned)assert.deepEqual(violations(path,source),[],path);
    const probe=owned.find(([path])=>path===colorProbe)[1];
    assert.equal([...probe.matchAll(/\bcreateElement\s*\(\s*["']canvas["']/g)].length,1);
    assert.match(probe,/\.width\s*=\s*\w+\.height\s*=\s*1\b/);
    assert.doesNotMatch(probe,/\b(?:appendChild|append|prepend|insertBefore)\s*\(/);
});
test("source guard distinguishes native geometry, labels and forbidden sinks",()=>{
    assert.deepEqual(violations("js/example.js",'// new Image()\nlabel.textContent="SVGA 🔒";'),[]);
    const reader="js/auto_detect/auto_detect_methods.js";
    const detached="    beginOriginalImage(next) {\n        const image=new Image();\n    },";
    assert.deepEqual(violations(reader,detached),[]);
    assert.ok(violations("js/example.js",detached).includes("image rendering"));
    assert.ok(violations(reader,detached+"\nconst icon=new Image();").includes("image rendering"));
    assert.ok(violations(reader,detached.replace("    },","        parent.appendChild(image);\n    },")).includes("image rendering"));
    assert.ok(violations(reader,detached.replace("    },","        ctx.drawImage(image,0,0);\n    },")).includes("image rendering"));
    for(const [source,expected] of [
        ['const icon = new Image()',"image rendering"],
        ['document.createElementNS("http://www.w3.org/2000/svg","svg")',"parallel SVG"],
        ['el.style.maskImage="url(icon.svg)"',"image mask/data SVG"],
        ['import {Icon} from "lucide"',"external/deleted icon dependency"],
        ['document.createElement("canvas")',"owned canvas"]
    ])assert.ok(violations("js/example.js",source).includes(expected),source);
});
test("SVG roles are explicitly limited and monochrome",()=>{
    const allowedRoles=["width","height","ratio","size","output","batch","lock","unlock","bolt","custom","delete","edit","settings","duplicate","tip","github"];
    assert.deepEqual([...allowedRoles].sort(),[...SVG_GLYPH_ROLES].sort());
    assert.equal(new Set(allowedRoles).size,allowedRoles.length);
    for(const role of GLYPH_ROLES){
        const html=glyphMarkup(role);
        if(SVG_GLYPH_ROLES.includes(role)){
            assert.match(html,/^<svg\b/);
            const paints=[...html.matchAll(/\b(?:fill|stroke)="([^"]+)"/g)].map(m=>m[1]);
            assert.ok(paints.includes("currentColor"),role);
            assert.ok(paints.every(p=>p==="none"||p==="currentColor"),role);
            assert.doesNotMatch(html,/<(?:image|use|foreignObject|text|filter)\b|\bhref=/i,role);
        }else assert.match(html,/^<span\b/);
    }
});
