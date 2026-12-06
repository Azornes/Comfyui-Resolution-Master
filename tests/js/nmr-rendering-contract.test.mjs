import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { GLYPH_ROLES, SVG_GLYPH_ROLES, glyphMarkup } from "../../js/utils/semantic_glyphs.js";

const root=fileURLToPath(new URL("../../",import.meta.url));
const registry="js/utils/semantic_glyphs.js";
const colorProbe="js/drawing/canvas_theme.js";
const walk=dir=>readdirSync(dir,{withFileTypes:true}).flatMap(entry=>{
    const path=join(dir,entry.name);
    if(entry.isDirectory())return relative(root,path)==="js/lib"?[]:walk(path);
    return /\.(js|css)$/.test(path)?[path]:[];
});
const owned=walk(join(root,"js")).map(path=>[relative(root,path).replaceAll("\\","/"),readFileSync(path,"utf8")]);

test("owned rendering sources cannot reintroduce image icons or parallel SVG renderers",()=>{
    for(const [path,source] of owned){
        assert.doesNotMatch(source,/\bnew\s+Image\s*\(|data:image\/svg|<img\b|\bcreateElement\s*\(\s*["']img["']/i,path);
        assert.doesNotMatch(source,/(?:\bmask(?:-image)?|\bmaskImage)\s*[:=]\s*["'\x60]?\s*url\s*\(/i,path);
        if(path!==registry){
            assert.doesNotMatch(source,/<svg\b|\bcreateElement(?:NS)?\s*\([^;\n]*["']svg["']/i,path);
        }
        // Detached 1x1 CSS color parsing is not a visual rendering surface.
        if(path!==colorProbe)assert.doesNotMatch(source,/<canvas\b|\bcreateElement\s*\(\s*["']canvas["']/i,path);
        assert.doesNotMatch(source,/[\u{1F300}-\u{1FAFF}]|[\u2600-\u27BF]\uFE0F/u,path);
    }
    const probe=owned.find(([path])=>path===colorProbe)[1];
    assert.equal([...probe.matchAll(/\bcreateElement\s*\(\s*["']canvas["']/g)].length,1);
    assert.match(probe,/\.width\s*=\s*\w+\.height\s*=\s*1\b/);
    assert.doesNotMatch(probe,/\b(?:appendChild|append|prepend|insertBefore)\s*\(/);
});

test("SVG exceptions are explicitly documented, current and monochrome",()=>{
    const plan=readFileSync(join(root,"docs/native-monochrome-rendering.md"),"utf8");
    const section=plan.split("## Approved SVG exception ledger")[1]?.split("\n## ")[0];
    assert.ok(section,"Missing explicit SVG exception ledger");
    const roles=[...section.matchAll(/^\| ([a-z]+) \| .+ \|$/gm)].map(m=>m[1]);
    assert.deepEqual([...roles].sort(),[...SVG_GLYPH_ROLES].sort());
    assert.equal(new Set(roles).size,roles.length);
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
