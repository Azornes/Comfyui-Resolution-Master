# Regression image

This Linux amd64 image provides the Python/CPU-PyTorch, Node, Chromium
headless-shell and pinned ComfyUI environment for Resolution Master CI.
Product/test sources are checked out at runtime, never baked into the image.

Image inputs are this directory and the image lifecycle workflow. Update them
in a reviewed image-input PR, increment VERSION, and update the hashed locks
as needed using Python 3.12, uv 0.12.9 and Node 22:

```bash
bash ci/image/lock.sh
docker build --platform linux/amd64 -t resolution-master-ci:candidate ci/image
bash ci/image/validate.sh resolution-master-ci:candidate
```

The focused validator needs a writable Linux runner checkout owned by UID
1001, Docker and network access to the pinned GalleryLoader source; it
does not install dependencies. The lifecycle workflow validates PR inputs
without publication. Owner-approved main integration requires both this
exact candidate validation and the required regression gate. Reviewed main
inputs publish a versioned GHCR image; a manual main workflow run can recover
publication or verify an existing matching version. Only a verified digest
is adopted by a separately reviewed consumer PR. There is no floating-tag
consumer, runtime-install path, product release, or scheduled image rebuild.

The base/runtime digests and Node archive hash are pinned. APT package versions
and browser asset availability may vary on a rebuild; this is not a claim of
bit-identical image reproduction. The Python lock uses PyPI and the CPU
PyTorch index; the npm lock supplies package integrity. Do not copy upstream
CI-container scripts into this MIT-licensed repository.

## Upstream components and source access

Unmodified ComfyUI and LayerForge source checkouts retain their licenses and
exact Git revisions. The pinned frontend release archive is verified at
build and validation, and its license is retained. Corresponding source
for these exact revisions is available from the upstream repositories
listed in sources.env and the Dockerfile (ComfyUI and frontend GPL-3.0;
LayerForge MIT). The frontend release's source and build instructions:
https://github.com/Comfy-Org/ComfyUI_frontend/tree/c19e238559539c11cf8c643a2bd8cdc403262517

GalleryLoader has no verified redistribution grant at its pinned revision;
fetch it directly from upstream at runtime, never include its source in
image layers. Its dependency is covered by the Python lock.

Base/system-package license notices remain in the image. Debian source
package names and versions are recorded in /opt/ci/debian-sources.tsv;
source access is available through https://snapshot.debian.org/.
Python and npm packages retain distribution metadata and license notices;
the lock records exact versions and hashes. The Node release retains its
license and notices; Chromium headless shell retains its supplied notices.
This document is included in the image at /opt/ci/README.md.

Corresponding-source directions for the bundled binary components:
- Python base: https://github.com/docker-library/python and
  https://www.python.org/downloads/release/python-31216/
  (Debian package sources are indexed by the recorded source package/version).
- Node v22.23.5: https://nodejs.org/dist/v22.23.5/ (source archive and notices).
- Chromium 134.0.6998.35: https://chromium.googlesource.com/chromium/src/+/refs/tags/134.0.6998.35
  and Playwright's pinned source/build material at
  https://github.com/microsoft/playwright/tree/v1.51.1 .
  The exact Chromium source license and the same-version official Linux
  headless-shell target's generated third-party notices are included at
  /opt/ci/licenses/chromium. The notice comes from the official Chrome for
  Testing archive for 134.0.6998.35; the archive itself is discarded and
  the Playwright browser is not replaced.
- Playwright FFmpeg build 1011 (FFmpeg 7.0.1): source at
  https://ffmpeg.org/releases/ffmpeg-7.0.1.tar.xz ; Playwright build source
  at the above version, binary build configuration and license printed by
  the validator. Retain the supplied LGPL notice.
- PyAV 19.0.2: https://github.com/PyAV-Org/PyAV/tree/v19.0.2 ;
  the wheel's FFmpeg 9.0.2 build recipe, patches and exact dependency
  source URLs are at https://github.com/PyAV-Org/pyav-ffmpeg/tree/9.0.2-1
  (scripts/pkg.py and scripts/build-ffmpeg.py). FFmpeg source:
  https://ffmpeg.org/releases/ffmpeg-9.0.2.tar.xz .
  GPL and LGPL texts are retained at /opt/ci/licenses/ffmpeg.
  The upstream build recipe contains a configure patch placing x264 and
  x265 in the version-3 license group; the actual linked FFmpeg reports
  LGPL version 3 or later. These linked libraries retain their own terms,
  including the applicable GPL terms; this does not relicense them.
  The validator reports the actual linked codec configuration/license
  and rejects nonfree builds.

For any later image revision, review the actual redistribution terms,
notices and corresponding-source availability of newly added or changed
components before publication.
