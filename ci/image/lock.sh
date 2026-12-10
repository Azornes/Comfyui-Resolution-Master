#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
source sources.env
inputs=$(mktemp)
trap 'rm -f "$inputs"' EXIT
for source in "Comfy-Org/ComfyUI/$COMFYUI_COMMIT" \
    "BigStationW/ComfyUi-ImageGalleryLoader/$GALLERY_COMMIT" \
    "Azornes/Comfyui-LayerForge/$LAYERFORGE_COMMIT"; do
  curl -fsSL --max-time 60 "https://raw.githubusercontent.com/$source/requirements.txt" >> "$inputs"
  printf '\n' >> "$inputs"
done
printf 'pytest==9.2.0\npytest-asyncio==1.5.0\n' >> "$inputs"
uv pip compile "$inputs" --python-version 3.12.16 --python-platform x86_64-unknown-linux-gnu \
  --torch-backend cpu --only-binary :all: --generate-hashes --no-annotate --no-header \
  --output-file requirements.lock "$@"
npm install --package-lock-only --ignore-scripts --no-audit --no-fund
