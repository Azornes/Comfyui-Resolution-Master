#!/usr/bin/env bash
# One fresh job container, one checkout and one ComfyUI server.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
mkdir -p regression-artifacts/{logs,host}
log_dir="$PWD/regression-artifacts/logs"
server=
linked=false

stop_server() {
  [[ -n "$server" ]] || return 0
  local pid="$server"
  server=
  if ! kill -0 "$pid" 2>/dev/null; then
    wait "$pid" || true
    echo "Service exited before cleanup: $pid" >&2
    return 1
  fi
  kill "$pid" 2>/dev/null || return 1
  local deadline=$((SECONDS+10))
  while kill -0 "$pid" 2>/dev/null && (( SECONDS < deadline )); do sleep .2; done
  if kill -0 "$pid" 2>/dev/null; then
    echo "Service did not stop after SIGTERM: $pid" >&2
    kill -KILL "$pid" 2>/dev/null || true
    wait "$pid" || true
    return 1
  fi
  wait "$pid" || true
}

cleanup() {
  local result=$?
  trap - EXIT
  stop_server || { if (( result == 0 )); then result=1; fi; }
  if [[ "$linked" == true ]]; then
    rm node_modules || { if (( result == 0 )); then result=1; fi; }
  fi
  if (( result != 0 )); then
    for log in "$log_dir"/*.log; do
      if [[ -f "$log" ]]; then echo "=== $log ==="; tail -100 "$log"; fi
    done
  fi
  exit "$result"
}
trap cleanup EXIT

wait_ready() {
  local url="$1" deadline=$((SECONDS+$2))
  while (( SECONDS < deadline )); do
    kill -0 "$server" || { echo "Service exited before readiness: $url" >&2; return 1; }
    if curl -fsS --max-time 2 "$url" >/dev/null 2>&1; then return 0; fi
    sleep 1
  done
  echo "Service readiness expired: $url" >&2
  return 1
}

run_phase() {
  local name="$1"
  shift
  echo "=== CCI phase: $name ==="
  time "$@"
}

test "$(git rev-parse HEAD)" = "$GITHUB_SHA"
case "$EVENT" in
  pull_request)
    test "$(git rev-parse HEAD^1)" = "$BASE_SHA"
    test "$(git rev-parse HEAD^2)" = "$PR_HEAD_SHA" ;;
  workflow_dispatch) ;;
  *) exit 1 ;;
esac
test "$(uname -m)" = x86_64
test "$(id -u)" = 1001
test -w "$PWD" && test -w "$HOME" && test -w /opt/ComfyUI/custom_nodes
test ! -w /var/run/docker.sock
test ! -w /opt/ci-js/node_modules
test "$(command -v python)" = /opt/venv/bin/python
set -a
source /opt/ci/sources.env
set +a
test "$(node --version)" = "v$NODE_VERSION"
python --version
node --version
df -h "$PWD" /dev/shm
test "$(git -C /opt/ComfyUI rev-parse HEAD)" = "$COMFYUI_COMMIT"
test "$(git -C /opt/ComfyUI/custom_nodes/SourceFirstLayerForge rev-parse HEAD)" = "$LAYERFORGE_COMMIT"
printf '%s  /opt/ci/frontend.zip\n' "$FRONTEND_SHA256" | sha256sum --check --strict
test ! -e node_modules && test ! -L node_modules
ln -s /opt/ci-js/node_modules node_modules
linked=true

for file in tests/browser/*.mjs; do node --check "$file"; done
run_phase javascript node --experimental-default-type=module --experimental-test-module-mocks --test tests/js/*.test.mjs
run_phase python python -m pytest -p no:cacheprovider
python -m http.server 8765 --bind 127.0.0.1 >"$log_dir/workspace.log" 2>&1 &
server=$!
wait_ready http://127.0.0.1:8765/tests/browser/workspace.html 20
run_phase workspace node tests/browser/workspace.mjs
stop_server

# GalleryLoader has no verified redistribution grant. Obtain only its pinned
# source directly from upstream; every dependency is already in the image.
gallery=/opt/ComfyUI/custom_nodes/SourceFirstGallery
git init -q "$gallery"
git -C "$gallery" remote add origin https://github.com/BigStationW/ComfyUi-ImageGalleryLoader.git
run_phase gallery-source timeout 90s git -C "$gallery" fetch --depth 1 origin "$GALLERY_COMMIT"
git -C "$gallery" checkout --detach FETCH_HEAD
test "$(git -C "$gallery" rev-parse HEAD)" = "$GALLERY_COMMIT"
python - <<'PY'
import json
from pathlib import Path
from PIL import Image

root = Path("/opt/ComfyUI")
folders = []
for name, size in (("A", (176, 96)), ("B", (96, 176))):
    folder = root / "rcr-source-fixtures" / name
    folder.mkdir(parents=True, exist_ok=True)
    exif = Image.Exif()
    exif[274] = 6
    with Image.new("RGB", size) as im:
        im.save(folder / "same.jpg", exif=exif)
    folders.append({"path": str(folder), "name": f"RCR source {name}"})
config = root / "custom_nodes/SourceFirstGallery/custom_source_folders.json"
config.write_text(json.dumps({"folders": folders}), encoding="utf-8")
PY
ln -s "$PWD" /opt/ComfyUI/custom_nodes/ResolutionMaster
mkdir /opt/ComfyUI/custom_nodes/MLIContractFixture
cp tests/browser/native-latent.py /opt/ComfyUI/custom_nodes/MLIContractFixture/__init__.py
echo "=== CCI phase: native host startup ==="
(cd /opt/ComfyUI && exec python main.py --cpu --front-end-root /opt/ci/frontend --listen 127.0.0.1 --port 8188) >"$log_dir/comfy.log" 2>&1 &
server=$!
time wait_ready http://127.0.0.1:8188/object_info/ResolutionMaster 120
run_phase native-api python tests/browser/native-latent.py
grep -m1 -F 'requested 1048x792, resolved 1040x784, divisor 16' "$log_dir/comfy.log"
run_phase native-browser node tests/browser/comfy-host.mjs
grep -m1 -F 'requested 1000x664, resolved 1008x672, divisor 16' "$log_dir/comfy.log"
stop_server
echo CCI_REGRESSION_PASSED
