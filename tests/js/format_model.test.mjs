import assert from "node:assert/strict";
import {test} from "node:test";
import {formatEditorMethods} from "../../js/interaction/format_editor_methods.js";
import {FORMAT_GROUPS,FORMAT_PRESETS,parseRatio,ratioLabel,formatState,alignmentFor,solveFormat,targetForRatio,normalizeTargetMP,formatFrame,ratioFromGesture,formatErrors,mpPosition,mpFromPosition,dimensionIntent} from "../../js/canvas/format_model.js";
import {presetCategories} from "../../js/presets/preset_categories.js";
import {workspaceLayout} from "../../js/drawing/reference_layout.js";
test("format catalogue covers all Standard named ratios and their inverse",()=>{
    for(const name of Object.keys(presetCategories.Standard)){
        const ratio=parseRatio(name.split(" ")[0]);
        assert.ok(FORMAT_PRESETS.some(s=>Math.abs(parseRatio(s)-ratio)<1e-9),name);
        assert.ok(FORMAT_PRESETS.some(s=>Math.abs(parseRatio(s)-1/ratio)<1e-9),name);
    }
    assert.ok(FORMAT_GROUPS[0].ratios.every(s=>parseRatio(s)>1));
    assert.ok(FORMAT_GROUPS[1].ratios.every(s=>parseRatio(s)<1));
});
test("migration derives intent from dimensions without changing them",()=>{
    assert.deepEqual(formatState({},1024,768),{ratio:4/3,targetMP:.786432,actualMP:.786432,locked:false,width:1024,height:768});
    assert.equal(ratioLabel(4/3),"4:3");
    assert.equal(parseRatio("0:0"),null);assert.equal(parseRatio("1e8"),null);
});
test("pixel budget and shape are independent, including 30 MP and latent alignment",()=>{
    for(const ratio of [1,4/3,9/16,1/3,3])for(const mp of [.1,1,2,20,30]){
        const d=solveFormat(ratio,mp,8);
        assert.equal(d.width%8,0);assert.equal(d.height%8,0);
        assert.ok(Math.abs(d.width/d.height/ratio-1)<.05);
        assert.ok(Math.abs(d.width*d.height/1e6/mp-1)<.05);
    }
    assert.equal(alignmentFor({baseAlignment:24},"latent_128x16"),48);
    const f=formatFrame({x:0,y:0,w:240,h:240},4/3,10);
    assert.ok(f.w<220&&f.h<220&&Math.abs(f.w/f.h-4/3)<1e-10);
    assert.equal(ratioFromGesture(4/3,"x",0,240,true),4/3);
});
test("Auto uses provisional requested-pixel alignment, never an assumed Flux.2 divisor",()=>{
    assert.equal(alignmentFor({},"latent_auto"),8);
    assert.equal(alignmentFor({baseAlignment:24},"latent_auto"),24);
    for(const ratio of [32,1/32]){
        const dims=solveFormat(ratio,.1,alignmentFor({},"latent_auto"));
        assert.ok(dims);
        assert.equal(Math.min(dims.width,dims.height),56);
        assert.equal(Math.max(dims.width,dims.height),1792);
        assert.equal(solveFormat(ratio,.1,16),null);
    }
});
test("MP lock retains requested area; unlocked keeps long edge; manual limits apply",()=>{
    const s=formatState({formatRatio:4/3,baseTargetMegapixels:2,megapixelLock:true},1632,1224);
    assert.equal(targetForRatio(s,9/16),2);
    assert.equal(targetForRatio({...s,locked:false},1),1632**2/1e6);
    assert.equal(normalizeTargetMP(60),30);assert.equal(normalizeTargetMP(0),.1);assert.equal(normalizeTargetMP(NaN),null);
    const d=solveFormat(32,30,64);assert.ok(d.width<=32768&&d.height>0);
});

test("format solver covers every preset, both latent types, and extreme alignments",()=>{
    for(const text of FORMAT_PRESETS)for(const step of [8,16,32,64,128,256,1024,32768])for(const target of [.1,.2,.5,1,2,4,8,20,30]){
        const ratio=parseRatio(text),d=solveFormat(ratio,target,step);
        if(step<=16)assert.ok(d,`expected feasible: ${text} ${target} ${step}`);
        if(!d)continue;
        assert.equal(d.width%step,0);assert.equal(d.height%step,0);
        const err=formatErrors(d.width,d.height,ratio,target);
        assert.ok(err.shape<=Math.log(1.05)+1e-9&&err.area<=Math.log(1.10)+1e-9);
        assert.ok(d.width<=32768&&d.height<=32768);
    }
    assert.equal(solveFormat(4/3,.1,64),null);
    assert.equal(solveFormat(1,.1,32768),null);
    assert.equal(solveFormat(1,31,8),null);
    assert.equal(alignmentFor({baseAlignment:32767},"latent_128x16"),null);
    assert.equal(alignmentFor({snapValue:1024},"latent_4x8"),8);
});
test("nonlinear slider roundtrips and allocates half its track to 0.1–4 MP",()=>{
    assert.equal(mpPosition(4),.5);assert.equal(mpFromPosition(0),.1);assert.equal(mpFromPosition(1),30);
    for(let i=1;i<=300;i++)assert.ok(Math.abs(mpFromPosition(mpPosition(i/10))-i/10)<1e-10);
});
test("dimension intent keeps requested shape and stable edge, invalidates stale preset",()=>{
    const p={valueX:1024,valueY:768,selectedPreset:"old",megapixelLock:true};
    dimensionIntent(p,1000,752,{ratio:4/3,targetMP:.75,longEdge:1000});
    assert.equal(p.selectedPreset,null);assert.equal(p.formatRatio,4/3);assert.equal(p.baseTargetMegapixels,.75);assert.equal(p.formatLongEdge,1000);
    p.valueX=1000;p.valueY=752;
    dimensionIntent(p,1000,752);assert.equal(p.baseTargetMegapixels,.75);
    dimensionIntent(p,512,512);assert.equal(p.formatSizing,"exact");assert.equal(p.baseTargetMegapixels,.262144);assert.equal(p.megapixelLock,true);
});
test("relative drag is directional, bounded and snaps only when requested",()=>{
    assert.ok(ratioFromGesture(4/3,"x",20,300)>4/3);
    assert.ok(ratioFromGesture(4/3,"y",20,300)<4/3);
    assert.equal(ratioFromGesture(4/3,"x",10000,300),32);
    assert.ok(FORMAT_PRESETS.some(s=>parseRatio(s)===ratioFromGesture(1,"x",15,300,true)));
});

test("format gesture state is single-owner, idempotent and isolated between nodes",()=>{
    function controller(){
        let commits=0;
        const c=Object.assign({},formatEditorMethods,{
            node:{properties:{valueX:1024,valueY:768}},formatGeometry:{plot:{x:0,y:0,w:240,h:240}},
            setDimensions(){commits++;return true;},requestCanvasUpdate(){}
        });
        c.getCommits=()=>commits;
        return c;
    }
    const a=controller(),b=controller();
    assert.equal(a.beginFormatDrag("x",220,120,1),true);
    assert.equal(a.beginFormatDrag("y",120,220,1),false);
    assert.equal(b.beginFormatDrag("y",120,220,1),true);
    a.moveFormatDrag(240,120);
    assert.equal(a.getCommits(),1);
    a.moveFormatDrag(220,120);
    assert.equal(a.getCommits(),2);
    assert.equal(a.finishFormatDrag(),true);
    assert.equal(a.finishFormatDrag(),false);
    a.moveFormatDrag(245,120);
    assert.equal(a.getCommits(),2);
    assert.ok(b.formatDrag);
    b._disposed=true;
    b.moveFormatDrag(120,240);
    assert.equal(b.getCommits(),0);
    b.finishFormatDrag();
    assert.equal(b.beginFormatDrag("x",220,120,1),false);
    b._disposed=false;b.hasLinkedParameter=()=>true;
    assert.equal(b.beginFormatDrag("x",220,120,1),false);
});

test("format drag uses activated handle direction even across the frame centerline",()=>{
    for(const [axis,side,x,y,ratio,dx,dy] of [
        ["x",1,116,120,1/32,20,0],
        ["x",-1,124,120,1/32,-20,0],
        ["y",-1,120,124,32,0,-20],
        ["y",1,120,116,32,0,20]
    ]){
        let proposed;
        const c=Object.assign({},formatEditorMethods,{
            node:{properties:{valueX:1024,valueY:768,formatRatio:ratio,megapixelLock:true}},
            formatGeometry:{plot:{x:0,y:0,w:240,h:240}},
            applyFormat(value){proposed=value;return true;}
        });
        assert.equal(c.beginFormatDrag(axis,x,y,side),true);
        assert.equal(c.formatDrag.side,side);
        c.moveFormatDrag(x+dx,y+dy);
        assert.equal(proposed,ratioFromGesture(ratio,axis,20,240));
        c.finishFormatDrag();
    }
});

test("WYSIWYG geometry reserves editable labels without distorting any supported ratio",()=>{
    const measure={center:{w:145,h:70},width:{w:66,h:47},height:{w:66,h:47},scale:{w:95,h:47},batch:{w:66,h:47}};
    const overlap=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
    const placements=new Set();
    for(const w of [542,582,702,1000])for(let i=0;i<=200;i++){
        const ratio=2**(-5+10*i/200),plot={x:0,y:0,w,h:Math.min(440,Math.max(300,w/1.6))};
        const layout=workspaceLayout(plot,ratio,measure),f=layout.frame,c=layout.center;
        assert.ok(Math.abs(f.w/f.h/ratio-1)<1e-10);
        assert.equal(layout.width.x,f.x+f.w/2);assert.equal(layout.height.y,f.y+f.h/2);
        assert.ok(layout.width.y>=f.y+f.h+16&&layout.height.x>=f.x+f.w+16);
        const boxes=[
            {x:c.x-measure.center.w/2,y:c.y-measure.center.h/2,...measure.center},
            {x:layout.width.x-measure.width.w/2,y:layout.width.y,...measure.width},
            {x:layout.height.x,y:layout.height.y-measure.height.h/2,...measure.height},
            {x:8,y:plot.h-8-measure.scale.h,...measure.scale},
            {x:plot.w-8-measure.batch.w,y:plot.h-8-measure.batch.h,...measure.batch}
        ];
        for(let a=0;a<boxes.length;a++){
            const box=boxes[a];
            assert.ok(box.x>=0&&box.y>=0&&box.x+box.w<=plot.w+1e-8&&box.y+box.h<=plot.h+1e-8,JSON.stringify({ratio,w,box}));
            for(const next of boxes.slice(a+1))assert.ok(!overlap(box,next));
            if(a>0||c.placement!=="inside")assert.ok(!overlap(box,f));
        }
        if(c.placement==="inside")assert.ok(boxes[0].x>=f.x&&boxes[0].y>=f.y&&boxes[0].x+boxes[0].w<=f.x+f.w&&boxes[0].y+boxes[0].h<=f.y+f.h);
        placements.add(c.placement);
    }
    assert.deepEqual([...placements].sort(),["above","inside","left"]);
});
