"""Temporary isolated Source-first diagnostic. Real native queue + SaveImage oracle."""
import io
import json
import os
from pathlib import Path
import sys
import time
import urllib.request
import urllib.parse
from PIL import Image, ImageOps

ROOT = Path(".host/ComfyUI").resolve()
ART = Path("host-artifacts")
BASE = "http://127.0.0.1:8189"
GALLERY = ROOT / "custom_nodes/SourceFirstGallery"
FIX = ROOT / "source-first-fixtures"
FORMATS = {"JPEG":"jpg","PNG":"png","WEBP":"webp","TIFF":"tiff","BMP":"bmp","GIF":"gif"}

def fixture(path, size, fmt, orientation=1):
    path.parent.mkdir(parents=True, exist_ok=True)
    im = Image.new("RGB", size, (75, 120, 200))
    exif = Image.Exif()
    exif[274] = orientation
    im.save(path, format=fmt, exif=exif)

def prepare():
    for fmt, ext in FORMATS.items():
        for o in range(1,9):
            fixture(ROOT/"input"/f"sf-{fmt}-{o}.{ext}", (174,92), fmt,o)
    fixture(ROOT/"input/sf-large.png",(2048,1152),"PNG")
    fixture(ROOT/"output/sf-output.png",(144,88),"PNG")
    for folder,size in [("A",(174,92)),("B",(92,174))]:
        fixture(FIX/folder/"same.jpg",size,"JPEG",6)
    fixture(FIX/"A"/"second.png",(320,192),"PNG")
    fixture(FIX/"AB"/"escape.png",(64,96),"PNG")
    (FIX/"A"/"outside-link.png").symlink_to(FIX/"AB"/"escape.png")
    (GALLERY/"custom_source_folders.json").write_text(json.dumps({"folders":[{"path":str(FIX/f),"name":f} for f in ["A","B"]]}))

def request(path, data=None):
    body = None if data is None else json.dumps(data).encode()
    req = urllib.request.Request(BASE+path, data=body,headers={"Content-Type":"application/json"})
    with urllib.request.urlopen(req,timeout=30) as resp:
        return json.load(resp)

def image_result(cls, inputs, repeat=False):
    prompt={"1":{"class_type":cls,"inputs":inputs},"2":{"class_type":"SaveImage","inputs":{"images":["1",0],"filename_prefix":"sf-diagnostic"}}}
    out=[]
    for _ in range(2 if repeat else 1):
        p=request("/prompt",{"prompt":prompt})
        pid=p["prompt_id"]
        deadline=time.monotonic()+60
        while time.monotonic()<deadline:
            history=request("/history/"+pid).get(pid)
            if history:
                if not history.get("status",{}).get("completed") or history["status"]["status_str"]!="success":
                    raise RuntimeError(str(history.get("status")))
                entries=history["outputs"]["2"]["images"]
                dims=[]
                for image in entries:
                    query=urllib.parse.urlencode({k:image[k] for k in ("filename","subfolder","type")})
                    with urllib.request.urlopen(BASE+"/view?"+query,timeout=30) as response:
                        with Image.open(io.BytesIO(response.read())) as im:
                            dims.append(list(im.size))
                out.append({"prompt_id":pid,"size":dims,"status":history["status"],"cached":[m[1].get("nodes") for m in history["status"].get("messages",[]) if m[0]=="execution_cached"]})
                break
            time.sleep(.15)
        else:
            raise TimeoutError(pid)
    return out

def probe_header(path):
    with Image.open(path) as im:
        w,h=im.size
        o=im.getexif().get(274,1)
        return {"raw":[w,h],"orientation":o,"guess":[h,w] if o in (5,6,7,8) else [w,h],"pillow":list(ImageOps.exif_transpose(im).size)}

def safe_gallery(root,name,allowed):
    # Test-only strict resolver; no HTTP route exposed.
    if not name or Path(name).is_absolute() or "\x00" in name:
        return None
    root=Path(root).resolve()
    if root not in allowed:
        return None
    p=(root/name).resolve()
    return p if p.is_relative_to(root) and p.is_file() else None

def run():
    report={"head":os.getenv("NMR_PR_HEAD"),"run":os.getenv("GITHUB_RUN_ID"),"dpr":os.getenv("NMR_DPR"),"system":request("/system_stats"),"results":[]}
    def record(label, work):
        try: row={"case":label,"result":work()}
        except Exception as e: row={"case":label,"error":repr(e)}
        report["results"].append(row)
        print("SOURCE_FIRST",json.dumps(row),flush=True)
        (ART/"source-first-backend.json").write_text(json.dumps(report,indent=2))
    for fmt,ext in FORMATS.items():
        for o in range(1,9):
            name=f"sf-{fmt}-{o}.{ext}"
            def check(name=name):
                h=probe_header(ROOT/"input"/name)
                h["native"]=image_result("LoadImage",{"image":name})
                return h
            record(name,check)
    record("large",lambda: image_result("LoadImage",{"image":"sf-large.png"}))
    record("output",lambda: image_result("LoadImageOutput",{"image":"sf-output.png [output]"}))
    record("empty-fresh-cached",lambda: image_result("EmptyImage",{"width":112,"height":72,"batch_size":1,"color":0},True))
    folders=request("/imagegallery/get_source_folders")["folders"]
    allowed={Path(f["path"]).resolve() for f in folders}
    report["gallery_roots"]=folders
    for folder in ("A","B"):
        def gallery(folder=folder):
            root=FIX/folder
            p=safe_gallery(root,"same.jpg",allowed)
            assert p is not None
            return {"header":probe_header(p),"native":image_result("LocalImageGallery",{"selected_image":"same.jpg","source_folder":str(root)})}
        record("gallery-"+folder,gallery)
    def paths():
        a=FIX/"A"
        cases=[(a,"same.jpg",True),(a,"../AB/escape.png",False),(a,"outside-link.png",False),(a,str(FIX/"AB/escape.png"),False),(FIX/"AB","escape.png",False),(a,"missing.png",False),(a,"",False),(a,"\x00.png",False),(a,".",False)]
        result=[{"root":str(root),"name":name,"expected":expected,"actual":safe_gallery(root,name,allowed) is not None} for root,name,expected in cases]
        assert all(x["expected"]==x["actual"] for x in result)
        return result
    record("gallery-path-controls",paths)
    if any("error" in x for x in report["results"]):
        raise SystemExit(1)

if __name__=="__main__":
    {"prepare":prepare,"run":run}[sys.argv[1]]()
