# syntax=docker/dockerfile:1
FROM ghcr.io/astral-sh/uv:0.12.9@sha256:8b940d3a9d65bed080436972241af2e21c84b5e8c9193f7014ed71479ee795ff AS uv
FROM python:3.12.16-slim-bookworm@sha256:44cf1793efa7c7a476bb0f2cff81443f4a072c90c1cb127e2924933daa3e8c64
ARG TARGETARCH
SHELL ["/bin/bash", "-euo", "pipefail", "-c"]
RUN test "$TARGETARCH" = amd64

ENV PATH="/opt/venv/bin:$PATH" \
    PYTHONDONTWRITEBYTECODE=1 \
    PLAYWRIGHT_BROWSERS_PATH=/opt/ci-browsers
COPY sources.env README.md /opt/ci/
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl git unzip fontconfig fonts-dejavu-core fonts-noto-core \
    && rm -rf /var/lib/apt/lists/* \
    && source /opt/ci/sources.env \
    && curl -fsSL --max-time 120 "https://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-linux-x64.tar.gz" -o /tmp/node.tar.gz \
    && printf '%s  /tmp/node.tar.gz\n' "$NODE_SHA256" | sha256sum --check --strict \
    && tar -xzf /tmp/node.tar.gz -C /usr/local --strip-components=1 --no-same-owner \
    && rm /tmp/node.tar.gz \
    && test "$(node --version)" = "v$NODE_VERSION"

COPY requirements.lock /opt/ci/requirements.lock
RUN --mount=from=uv,source=/uv,target=/usr/local/bin/uv \
    UV_NO_CACHE=1 UV_PYTHON_DOWNLOADS=0 uv venv --python /usr/local/bin/python /opt/venv \
    && UV_NO_CACHE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=0 uv pip sync \
       --python /opt/venv/bin/python --require-hashes --only-binary :all: --torch-backend cpu /opt/ci/requirements.lock \
    && uv pip check --python /opt/venv/bin/python

RUN mkdir -p /opt/ci/licenses/ffmpeg \
    && for license in COPYING.GPLv3 COPYING.LGPLv3 COPYING.GPLv2 COPYING.LGPLv2.1; do \
         curl -fsSL --max-time 60 "https://raw.githubusercontent.com/FFmpeg/FFmpeg/n9.0.2/$license" -o "/opt/ci/licenses/ffmpeg/$license"; \
       done

WORKDIR /opt/ci-js
COPY package.json package-lock.json ./
RUN npm ci --omit=optional --ignore-scripts --no-audit --no-fund \
    && ./node_modules/.bin/playwright install --with-deps --only-shell chromium \
    && npm cache clean --force \
    && rm -rf /var/lib/apt/lists/* \
    && dpkg-query -W -f='${binary:Package}\t${source:Package}\t${source:Version}\n' > /opt/ci/debian-sources.tsv

# The Playwright 1161 archive does not ship a separate Chromium notice.
# Include Chromium's exact-version license and the upstream generated notice
# for the same-version Linux headless-shell target, not a second browser.
RUN mkdir -p /opt/ci/licenses/chromium \
    && curl -fsSL --max-time 60 "https://raw.githubusercontent.com/chromium/chromium/134.0.6998.35/LICENSE" -o /opt/ci/licenses/chromium/LICENSE \
    && curl -fsSL --max-time 180 "https://storage.googleapis.com/chrome-for-testing-public/134.0.6998.35/linux64/chrome-headless-shell-linux64.zip" -o /tmp/chromium-notices.zip \
    && unzip -p /tmp/chromium-notices.zip chrome-headless-shell-linux64/LICENSE.headless_shell > /opt/ci/licenses/chromium/LICENSE.headless_shell \
    && test -s /opt/ci/licenses/chromium/LICENSE.headless_shell \
    && rm /tmp/chromium-notices.zip

# Keep upstream source, revision and license; the gallery has no verified
# redistribution grant and is fetched directly by the runtime instead.
RUN source /opt/ci/sources.env \
    && curl -fsSL --max-time 180 "https://github.com/Comfy-Org/ComfyUI_frontend/releases/download/$FRONTEND_VERSION/dist.zip" -o /opt/ci/frontend.zip \
    && printf '%s  /opt/ci/frontend.zip\n' "$FRONTEND_SHA256" | sha256sum --check --strict \
    && unzip -q /opt/ci/frontend.zip -d /opt/ci/frontend \
    && test -f /opt/ci/frontend/index.html \
    && curl -fsSL --max-time 60 "https://raw.githubusercontent.com/Comfy-Org/ComfyUI_frontend/$FRONTEND_COMMIT/LICENSE" -o /opt/ci/frontend/LICENSE \
    && useradd --uid 1001 --create-home --shell /bin/bash ci \
    && install -d -o ci -g ci /opt/ComfyUI /workspace
USER ci
ENV HOME=/home/ci
RUN source /opt/ci/sources.env \
    && git -C /opt/ComfyUI init -q \
    && git -C /opt/ComfyUI remote add origin https://github.com/Comfy-Org/ComfyUI.git \
    && git -C /opt/ComfyUI fetch --depth 1 origin "$COMFYUI_COMMIT" \
    && git -C /opt/ComfyUI checkout --detach FETCH_HEAD \
    && test "$(git -C /opt/ComfyUI rev-parse HEAD)" = "$COMFYUI_COMMIT" \
    && layer=/opt/ComfyUI/custom_nodes/SourceFirstLayerForge \
    && git init -q "$layer" \
    && git -C "$layer" remote add origin https://github.com/Azornes/Comfyui-LayerForge.git \
    && git -C "$layer" fetch --depth 1 origin "$LAYERFORGE_COMMIT" \
    && git -C "$layer" checkout --detach FETCH_HEAD \
    && test "$(git -C "$layer" rev-parse HEAD)" = "$LAYERFORGE_COMMIT" \
    && test -f /opt/ComfyUI/LICENSE && test -f "$layer/LICENSE"
WORKDIR /workspace
