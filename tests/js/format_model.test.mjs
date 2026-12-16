import assert from "node:assert/strict";
import {test} from "node:test";
import {formatEditorMethods} from "../../js/interaction/format_editor_methods.js";
import {numericField,inspectEdit,CustomValueDialogManager} from "../../js/dialogs/custom_value_dialog_manager.js";
import {formatMP,FORMAT_GROUPS,FORMAT_PRESETS,parseRatio,ratioLabel,formatState,normalizeTargetMP,formatFrame,ratioFromGesture,formatErrors,mpPosition,mpFromPosition} from "../../js/canvas/format_model.js";
import {canvasMethods} from "../../js/canvas/resolution_master_canvas_methods.js";
import {resolveSize} from "../../js/canvas/resolution_math.js";
import {presetCategories} from "../../js/presets/preset_categories.js";
import {workspaceLayout} from "../../js/drawing/reference_layout.js";
test("complete aspect catalogue and common nominal preset catalogue are independent",()=>{
    assert.ok(FORMAT_GROUPS[0].ratios.every(s=>parseRatio(s)>1));
    assert.ok(FORMAT_GROUPS[1].ratios.every(s=>parseRatio(s)<1));
    for(const text of FORMAT_PRESETS){
        const ratio=parseRatio(text);
        assert.ok(FORMAT_PRESETS.some(s=>Math.abs(parseRatio(s)-1/ratio)<1e-9));
    }
    const sizes=Object.values(presetCategories).flatMap(Object.values);
    assert.equal(sizes.length,54);
    assert.ok(sizes.every(({width,height})=>Number.isSafeInteger(width)&&width>0&&Number.isSafeInteger(height)&&height>0));
    assert.deepEqual(presetCategories["Display & Video"]["8K UHD"],{width:7680,height:4320});
    assert.deepEqual(presetCategories["Social Media"]["Instagram Portrait"],{width:1080,height:1350});
});
test("display derives actual geometry and stable lock targets from one intent",()=>{
    const s=formatState({lock:"ratio",target:125/126,action:{kind:"width",value:1100}},1096,1104);
    assert.equal(s.ratio,125/126);assert.equal(s.actualRatio,1096/1104);
    assert.equal(s.ratioLocked,true);assert.equal(s.widthLocked,false);
    assert.equal(ratioLabel(4/3),"4:3");
    assert.equal(parseRatio("0:0"),null);assert.equal(parseRatio("1e8"),null);
    const all=formatState({lock:"all",target:[1024,768]},1024,768);
    assert.ok(all.locked&&all.ratioLocked&&all.widthLocked&&all.heightLocked);
    assert.equal(all.targetMP,.786432);
});
test("pixel budget and shape are bounded on effective native grids",()=>{
    for(const text of FORMAT_PRESETS)for(const divisor of [4,8,16])for(const target of [.1,.2,.5,1,2,4,8,20,30]){
        const ratio=parseRatio(text),pair=resolveSize({current:[512,512],divisor,action:{kind:"area_ratio",ratio,area:target*1e6}});
        if(!pair)continue; // Genuine infeasibility is covered by the shared negative vectors.
        const [w,h]=pair,err=formatErrors(w,h,ratio,target);
        assert.ok(w%divisor===0&&h%divisor===0);
        assert.ok(err.shape<=Math.log(1.05)+1e-9&&err.area<=Math.log(1.10)+1e-9);
        assert.ok(Math.abs(h-w/ratio)<=divisor/2+1e-8||Math.abs(w-h*ratio)<=divisor/2+1e-8);
        assert.ok(w<=32768&&h<=32768);
    }
    assert.equal(resolveSize({current:[512,512],divisor:16,action:{kind:"area_ratio",ratio:32,area:100000}}),null);
    assert.equal(normalizeTargetMP(60),30);assert.equal(normalizeTargetMP(0),.1);assert.equal(normalizeTargetMP(NaN),null);
    const f=formatFrame({x:0,y:0,w:240,h:240},4/3,10);
    assert.ok(f.w<220&&f.h<220&&Math.abs(f.w/f.h-4/3)<1e-10);
    assert.equal(ratioFromGesture(4/3,"x",0,240,true),4/3);
});
test("nonlinear slider roundtrips and allocates half its track to 0.1–4 MP",()=>{
    assert.equal(mpPosition(4),.5);assert.equal(mpFromPosition(0),.1);assert.equal(mpFromPosition(1),30);
    for(let i=1;i<=300;i++)assert.ok(Math.abs(mpFromPosition(mpPosition(i/10))-i/10)<1e-10);
});
test("toggle transitions preserve preview and free-axis raw intent",()=>{
    const c=Object.assign({},canvasMethods,formatEditorMethods,{node:{properties:{valueX:1024,valueY:768}},
        widthWidget:{value:1024},heightWidget:{value:768},latentTypeWidget:{value:"latent_auto"},resolutionIntentWidget:{value:""},requestCanvasUpdate(){}});
    c.commitResolution({kind:"width",value:1003});
    assert.deepEqual(c.currentResolution(),[1000,768]);
    c.toggleResolutionLock("height");
    assert.equal(c.getResolutionIntent().target,768);
    assert.equal(c.getResolutionIntent().action.value,1003);
    c.toggleResolutionLock("width");
    assert.equal(c.getResolutionIntent().lock,"width");
    c.toggleResolutionLock("all");
    assert.deepEqual(c.getResolutionIntent().target,[1000,768]);
    c.toggleResolutionLock("width");
    assert.equal(c.getResolutionIntent().lock,"width");
    c.toggleResolutionLock("width");
    assert.equal(c.getResolutionIntent().lock,"none");
    assert.deepEqual(c.currentResolution(),[1000,768]);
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
        const c=Object.assign({},canvasMethods,formatEditorMethods,{
            node:{properties:{valueX:1024,valueY:768}},formatGeometry:{plot:{x:0,y:0,w:240,h:240}},
            commitResolution(){commits++;return true;},requestCanvasUpdate(){}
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
        const c=Object.assign({},canvasMethods,formatEditorMethods,{
            node:{properties:{valueX:1024,valueY:768}},
            resolutionIntentWidget:{value:JSON.stringify({v:1,lock:"none",target:null,action:{kind:"ratio",value:ratio}})},
            formatGeometry:{plot:{x:0,y:0,w:240,h:240}},
            commitResolution(action){proposed=action.value;return true;}
        });
        assert.equal(c.beginFormatDrag(axis,x,y,side),true);
        assert.equal(c.formatDrag.side,side);
        c.moveFormatDrag(x+dx,y+dy);
        assert.equal(proposed,ratioFromGesture(ratio,axis,20,240));
        c.finishFormatDrag();
    }
});

test("WYSIWYG geometry reserves editable labels without distorting any supported ratio",()=>{
    const measure={center:{w:145,h:70},width:{w:66,h:47},height:{w:47,h:66},scale:{w:95,h:47},batch:{w:66,h:47}};
    const overlap=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
    const placements=new Set();
    for(const w of [542,582,702,1000])for(let i=0;i<=200;i++){
        const ratio=2**(-5+10*i/200),plot={x:0,y:0,w,h:Math.min(378,Math.max(298,w*11/20))};
        const layout=workspaceLayout(plot,ratio,measure),f=layout.frame,c=layout.center;
        assert.ok(Math.abs(f.w/f.h/ratio-1)<1e-10);
        assert.equal(layout.width.x,f.x+f.w/2);assert.equal(layout.height.y,f.y+f.h/2);
        assert.ok(layout.width.y>=f.y+f.h+16&&layout.height.x-measure.height.w/2>=f.x+f.w+16-1e-8);
        const boxes=[
            {x:c.x-measure.center.w/2,y:c.y-measure.center.h/2,...measure.center},
            {x:layout.width.x-measure.width.w/2,y:layout.width.y,...measure.width},
            {x:layout.height.x-measure.height.w/2,y:layout.height.y-measure.height.h/2,...measure.height},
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

test("numeric requests distinguish unchanged display, nominal size and the next grid projection",async()=>{
    let writes=0;
    const c={...canvasMethods,...formatEditorMethods,node:{properties:{}},widthWidget:{},heightWidget:{},
        resolutionIntentWidget:{},requestCanvasUpdate(){},withWorkspaceChange(fn){writes++;return fn();}};
    const check=(key,value)=>inspectEdit(c,numericField(c,key),value);
    const dialog=new CustomValueDialogManager(c);
    for(const [w,h] of [[512,512],[1024,768],[1280,720],[1920,1080],[384,384],[1080,1350],[7680,4320],[1024,1024]]){
        c.widthWidget.value=w;c.heightWidget.value=h===1350?1352:h;
        c.resolutionIntentWidget.value=JSON.stringify({v:1,lock:"none",target:null,action:{kind:"preset",width:w,height:h}});
        for(const [key,value] of [["baseMPValueArea",w*c.heightWidget.value/1e6],["widthValueArea",w],["heightValueArea",h]]){
            assert.equal(numericField(c,key).original,value);
            assert.deepEqual(check(key,String(value).replace(".",",")),{unchanged:true});
        }
    }
    assert.equal(writes,0);
    assert.equal(formatMP(c.getFormatState().targetMP),"≈1.05 MP");
    for(const [text,mp] of [["1",1],["1,25",1.25],["1.250001",1.250001]]){
        const {action,value,preview}=check("baseMPValueArea",text);
        if(mp===1.250001)assert.match(preview,/another grid/);
        assert.equal(await dialog.applyCustomValue("baseMP",value,action),true);
        assert.equal(c.getFormatState().targetMP,mp);
        assert.match(preview,new RegExp(c.currentResolution().join(" × ")));
    }
    assert.equal(writes,3);
    c.toggleResolutionLock("width");
    const {action,preview}=check("baseMPValueArea","2");
    assert.match(preview,new RegExp("Preview "+c.widthWidget.value+" × "));
    c.commitResolution(action);
    assert.equal(c.getFormatState().ratio,c.widthWidget.value/c.heightWidget.value);
    assert.match(check("widthValueArea","2000").error,/Unlock width/);
    assert.match(check("heightValueArea","1003").preview,/× 1000 · 8 px grid/);
});

test("typed and pasted edits share strict locale, syntax, unit and range checks",()=>{
    const c={node:{properties:{upscaleValue:1,targetMegapixels:2}},getResolutionGrid:()=>16,
        getFormatState:()=>({targetMP:2}),getResolutionIntent:()=>null,currentResolution:()=>[1024,1024]};
    const check=(key,text)=>inspectEdit(c,numericField(c,key),text);
    assert.equal(check("scaleValueArea","1,5").value,1.5);
    assert.equal(check("scaleValueArea","/2").value,.5);
    assert.equal(check("scaleValueArea","/2,5").value,.4);
    assert.equal(check("scaleValueArea","0").value,0);
    assert.equal(check("megapixelsValueArea","0,014").value,.014);
    assert.equal(check("batchSizeValueArea","4096").value,4096);
    assert.equal(parseRatio("1,5 : 1"),1.5);
    assert.equal(parseRatio("3/2"),1.5);
    for(const text of ["1,2:1.3","1/0","1:2:3","1:2x","33"])assert.equal(parseRatio(text),null);
    for(const [key,inputs] of [
        ["batchSizeValueArea",["0","5000","1.5","2,5","1e2"]],
        ["widthValueArea",["15","32769","22px"]],
        ["baseMPValueArea",["0","30.1","/2"]],
        ["scaleValueArea",["101","/0","/-2","0,1.0","1,000,000","1 000","1e9999","Infinity","4×","/",""]]
    ])for(const text of inputs)assert.ok(check(key,text).error,[key,text].join(" "));
});

test("lock-only changes preserve exact area intent and its native 16 px projection",()=>{
    const c={...canvasMethods,...formatEditorMethods,node:{properties:{}},widthWidget:{value:1024},
        heightWidget:{value:1024},resolutionIntentWidget:{value:""},requestCanvasUpdate(){}};
    const area={kind:"area",value:1040000,ratio:1};
    assert.ok(c.commitResolution(area));
    for(const mode of ["ratio","width","height","mp","all"]){
        c.toggleResolutionLock(mode);
        assert.deepEqual(c.currentResolution(),[1016,1016]);
        c.toggleResolutionLock("none");
        assert.deepEqual(c.getResolutionIntent().action,area);
        assert.deepEqual(c.resolveRequest(area,{divisor:16}).pair,[1024,1024]);
    }
    c.toggleResolutionLock("mp");
    c.selectFormatRatio(1.5);
    c.toggleResolutionLock("none");
    assert.notDeepEqual(c.getResolutionIntent().action,area);
});
