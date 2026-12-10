#!/usr/bin/env bash
# Focused local-image proof on a hosted Docker runner, not an Actions job container.
set -euo pipefail
image="${1:?candidate image reference required}"
root=$(git rev-parse --show-toplevel)
df -h "$root"
docker image inspect --format 'image={{.Id}} os={{.Os}} architecture={{.Architecture}} bytes={{.Size}} user={{.Config.User}}' "$image"
time docker run --rm --init --pull never --shm-size=1g -i \
  --mount "type=bind,src=$root,dst=/workspace" --workdir /workspace \
  "$image" bash -euo pipefail -s <<'SMOKE'
source /opt/ci/sources.env
test "$(id -u)" = 1001
test -w /workspace && test -w /opt/ComfyUI/custom_nodes && test -w "$HOME"
test ! -w /opt/ci-js/node_modules
test "$(uname -m)" = x86_64
test "$(node --version)" = "v$NODE_VERSION"
python --version
node --version
fc-match sans-serif
/opt/ci-browsers/ffmpeg-1011/ffmpeg-linux -version
/opt/ci-browsers/ffmpeg-1011/ffmpeg-linux -L
test -s /opt/ci/licenses/chromium/LICENSE
test -s /opt/ci/licenses/chromium/LICENSE.headless_shell
test -s /opt/ci-browsers/ffmpeg-1011/COPYING.LGPLv2.1
find /opt/ci-browsers /opt/ci/licenses -iname "*license*" -o -iname "*copying*" -o -iname "*notice*"
df -h /workspace /dev/shm
test "$(git -C /opt/ComfyUI rev-parse HEAD)" = "$COMFYUI_COMMIT"
test "$(git -C /opt/ComfyUI/custom_nodes/SourceFirstLayerForge rev-parse HEAD)" = "$LAYERFORGE_COMMIT"
printf '%s  /opt/ci/frontend.zip\n' "$FRONTEND_SHA256" | sha256sum --check --strict
python - <<'PY'
import sys
import ctypes
from pathlib import Path
import av
import torch
import torchvision
import pytest
import pytest_asyncio
from PIL import Image
assert sys.version_info[:2] == (3, 12)
assert av.__version__ == "19.0.2"
assert av.ffmpeg_version_info.startswith("9.0.2"), av.ffmpeg_version_info
codec = ctypes.CDLL(str(next((Path(av.__file__).parent.parent / "av.libs").glob("libavcodec*.so*"))))
for name in ("avcodec_configuration", "avcodec_license"):
    function = getattr(codec, name)
    function.restype = ctypes.c_char_p
    value = function().decode()
    print(name, value)
    assert "--enable-nonfree" not in value and "nonfree" not in value.lower(), value
assert torch.version.cuda is None and torch.version.hip is None
boxes = torch.tensor([[0., 0., 1., 1.], [0., 0., 1., 1.]])
assert torchvision.ops.nms(boxes, torch.tensor([.9, .8]), .5).tolist() == [0]
print("CPU torch", torch.__version__, "torchvision", torchvision.__version__)
PY
python -m pytest -q -p no:cacheprovider tests/test_logger_config.py
node --experimental-default-type=module --experimental-test-module-mocks --test tests/js/workspace_widget.test.mjs

server=
linked=false
cleanup() {
  local result=$?
  trap - EXIT
  if [[ -n "$server" ]]; then
    if kill -0 "$server" 2>/dev/null; then
      kill "$server" 2>/dev/null || result=1
      local deadline=$((SECONDS+10))
      while kill -0 "$server" 2>/dev/null && (( SECONDS < deadline )); do sleep .2; done
      if kill -0 "$server" 2>/dev/null; then
        echo "ComfyUI did not stop after SIGTERM" >&2
        kill -KILL "$server" 2>/dev/null || true
        result=1
      fi
    else
      echo "ComfyUI exited before cleanup" >&2
      result=1
    fi
    wait "$server" || true
  fi
  if [[ "$linked" == true ]]; then rm node_modules || result=1; fi
  if (( result != 0 )); then
    tail -100 /tmp/cci-comfy.log 2>/dev/null || true
  else
    echo CCI_IMAGE_SMOKE_PASSED
  fi
  exit "$result"
}
trap cleanup EXIT
test ! -e node_modules && test ! -L node_modules
ln -s /opt/ci-js/node_modules node_modules
linked=true
gallery=/opt/ComfyUI/custom_nodes/SourceFirstGallery
git init -q "$gallery"
git -C "$gallery" remote add origin https://github.com/BigStationW/ComfyUi-ImageGalleryLoader.git
git -C "$gallery" fetch --depth 1 origin "$GALLERY_COMMIT"
git -C "$gallery" checkout --detach FETCH_HEAD
test "$(git -C "$gallery" rev-parse HEAD)" = "$GALLERY_COMMIT"
ln -s /workspace /opt/ComfyUI/custom_nodes/ResolutionMaster
mkdir /opt/ComfyUI/custom_nodes/MLIContractFixture
cp tests/browser/native-latent.py /opt/ComfyUI/custom_nodes/MLIContractFixture/__init__.py
(cd /opt/ComfyUI && exec python main.py --cpu --front-end-root /opt/ci/frontend --listen 127.0.0.1 --port 8188) >/tmp/cci-comfy.log 2>&1 &
server=$!
ready=false
deadline=$((SECONDS+120))
while (( SECONDS < deadline )); do
  kill -0 "$server" || { echo "ComfyUI exited before readiness" >&2; exit 1; }
  if curl -fsS --max-time 2 http://127.0.0.1:8188/object_info/ResolutionMaster >/dev/null 2>&1; then ready=true; break; fi
  sleep 1
done
test "$ready" = true
curl -fsS --max-time 15 http://127.0.0.1:8188/ -o /tmp/cci-served.html
cmp /tmp/cci-served.html /opt/ci/frontend/index.html
python - <<'PY'
import json
import time
from urllib.request import Request, urlopen

def request(path, payload=None):
    data = None if payload is None else json.dumps(payload).encode()
    with urlopen(Request("http://127.0.0.1:8188" + path, data=data,
                        headers={"Content-Type": "application/json"}), timeout=15) as response:
        return json.load(response)

nodes = request("/object_info")
assert {"ResolutionMaster", "LocalImageGallery", "LayerForgeNode", "MLIContractModel",
        "MLIContractSink", "EmptyImage", "KSampler"} <= nodes.keys()
assert request("/system_stats")["system"]["comfyui_version"] == "0.47.0"
inputs = dict(mode="Manual", latent_type="latent_auto", width=64, height=48,
    auto_detect=False, auto_detect_source="backend", auto_detect_width=0, auto_detect_height=0,
    auto_fit_on_change=False, auto_resize_on_change=False, upscale_value=1.0,
    target_resolution=1080, target_megapixels=2.0, auto_detect_presets_json="[]",
    rescale_mode="megapixels", rescale_value=1.0, batch_size=2, model=["1", 0])
prompt = {"1": {"class_type": "MLIContractModel", "inputs": {"family": "sd15"}},
          "2": {"class_type": "ResolutionMaster", "inputs": inputs},
          "3": {"class_type": "MLIContractSink", "inputs": {
              key: ["2", i] for i, key in enumerate(("width", "height", "factor", "batch", "latent"))}}}
pid = request("/prompt", {"prompt": prompt})["prompt_id"]
deadline = time.monotonic() + 60
while time.monotonic() < deadline:
    history = request("/history/" + pid)
    if pid in history:
        break
    time.sleep(.25)
else:
    raise AssertionError("Native CPU prompt did not finish")
entry = history[pid]
assert entry["status"]["status_str"] == "success", entry["status"]
result = json.loads(entry["outputs"]["3"]["mli"][0])
assert result["shape"] == [2, 4, 6, 8] and result["device"] == "cpu" and result["empty"], result
print("CCI_NATIVE_SMOKE", json.dumps(result))
PY
node --input-type=module <<'JS'
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { chromium } from "playwright";
const require = createRequire(import.meta.url);
assert.equal(require("playwright/package.json").version, "1.51.1");
const browser = await chromium.launch({headless:true});
try {
    const page = await browser.newPage({deviceScaleFactor:1,locale:"en-US"});
    const errors = [];
    page.on("pageerror", e => {
        if (/\/extensions\/ResolutionMaster\//.test(e.stack ?? "")) errors.push(e.message);
    });
    const response = await page.goto("http://127.0.0.1:8188/", {waitUntil:"domcontentloaded"});
    assert.ok(response.ok());
    await page.waitForFunction(() => window.app?.graph && window.LiteGraph?.registered_node_types?.ResolutionMaster,
        {}, {timeout:60000});
    const result = await page.evaluate(() => {
        const node = window.LiteGraph.createNode("ResolutionMaster");
        window.app.graph.add(node);
        return {workspace:Boolean(node.resolutionMaster?.workspaceSurface),dpr:devicePixelRatio};
    });
    assert.deepEqual(result, {workspace:true,dpr:1});
    assert.deepEqual(errors, []);
    console.log("CCI_BROWSER_SMOKE", browser.version(), result);
} finally {
    await browser.close();
}
JS
SMOKE
