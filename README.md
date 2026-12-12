# Resolution Master for ComfyUI

**Choose the shape. Set the size. Connect your workflow.**

Resolution Master is a custom node that lets you control image dimensions visually, without calculating pixel sizes by hand. Use it to generate images from an empty latent, match a reference image, or calculate the dimensions and scale factor for an upscale.

<p align="center">
  <img src="docs/images/workspace.png" width="330" alt="Resolution Master compact workspace in dark mode, with an interactive 4:3 frame, width, height, megapixels, batch and aspect ratio controls">
  <img src="docs/images/workspace-light.png" width="330" alt="The same Resolution Master workspace in ComfyUI's light theme">
</p>

<p align="center"><em>The compact workspace in dark and light mode. Expand it whenever you need scaling or image automation.</em></p>

[Install](#installation) · [First image](#your-first-image) · [Resolution controls](#choose-your-resolution) · [Scaling](#scale-an-image-or-latent-size) · [Image automation](#follow-a-reference-image) · [Help](#troubleshooting)

## What can I do with it?

- **Set the right size visually.** Drag the preview frame, choose an aspect ratio or enter exact width and height.
- **Work with megapixels.** Choose the amount of detail you want while keeping the image shape.
- **Start from a preset.** Choose from 54 built-in sizes for AI images, social media, displays, photography, print and cinema, or save your own.
- **Generate with the right latent format.** Connect your model and select Auto to resolve its native latent geometry when the workflow runs.
- **Scale and automate.** Calculate an upscale factor or automatically adjust the base resolution when an input image changes.

The node uses ComfyUI's native theme and supports both Classic and Vue Nodes on the tested host.

## Installation

This repository is a substantially redesigned fork of [Azornes' original Resolution Master](https://github.com/Azornes/Comfyui-Resolution-Master).

### Option 1 — Install with Git

1. Open a terminal in your ComfyUI installation folder (the folder containing `custom_nodes`).
2. Run:

```bash
cd custom_nodes
git clone https://github.com/Justify87/Comfyui-Resolution-Master.git
```

3. Restart ComfyUI and refresh your browser.
4. Double-click an empty area of the workflow canvas, search for **Resolution Master** and add the node.

### Option 2 — Install without Git

[Download the current version as a ZIP](https://github.com/Justify87/Comfyui-Resolution-Master/archive/refs/heads/main.zip), extract the contained project folder into ComfyUI's `custom_nodes` directory, then restart ComfyUI and refresh your browser. Make sure the extracted folder directly contains `__init__.py`.

> **Already using the original node?** Remove or disable the original copy before installing this fork. Both use the same node identity. The original ComfyUI Registry / Manager listing belongs to the upstream project, not this fork.

To update a Git installation, open the installed node's folder, run `git pull`, then restart ComfyUI and refresh the browser. For a ZIP installation, replace the extracted project files with the new version. Back up your custom presets first.

## Your first image

Already have a basic text-to-image workflow? Resolution Master can replace its empty latent node.

1. Add **Resolution Master** and choose **Square** from **Choose Size Preset** (1024 × 1024).
2. Connect your model loader's `MODEL` output to both Resolution Master's `model` input and your sampler.
3. Click the latent selector in the top-right area of the node and choose **Auto**.
4. Connect Resolution Master's `latent` output to your sampler's latent input (for example, `latent_image` on KSampler).
5. Keep the existing prompt, sampler, VAE Decode and Save Image connections. Queue the workflow.

That's it. Change the ratio or pixel budget in Resolution Master and queue again to generate a different format.

## Choose your resolution

The preview frame represents the image's shape, not the image itself. The numbers around it show the base resolution and the middle shows its aspect ratio and megapixels.

| I want to… | What to do |
| --- | --- |
| Make a portrait or landscape | Pick an aspect ratio below the frame, such as 9:16 or 16:9. Use **More** for additional ratios. |
| Change the shape freely | Drag a frame handle, or click the ratio to enter your own. Hold Shift while dragging to snap to a preset. |
| Switch orientation | Click the swap icon beside the ratio. |
| Enter a particular size | Click **Width** or **Height** and type the pixel value. |
| Use a familiar format | Open **Choose Size Preset** and search by name, category or dimensions. |
| Control total pixel count | Move the base MP slider (0.1–30 MP), or click the MP number to enter a target. |
| Generate multiple samples | Click **Batch** and enter the number of images. |

**What is a megapixel?** One MP is one million pixels. A 1024 × 1024 image contains about 1.05 MP. A 2 MP portrait and a 2 MP landscape have roughly the same pixel count, but different shapes. Larger sizes and batches require more memory.

### Keep a value fixed

Click the lock beside Width, Height, the ratio or MP to preserve that property while changing others. Only one of these locks is active at a time; click it again to release it. To hold both dimensions, use **Freeze size** in the three-dot menu.

For example, lock the ratio before changing width to maintain the image's proportions, or lock MP before trying different portrait and landscape shapes.

## Scale an image or latent size

<img src="docs/images/scaling.png" width="340" align="right" alt="Expanded Scale tab showing Factor mode, a current-to-scaled size comparison, and the Resize base action">

Click **Scale** on the workspace or use the expand button in the upper-left corner and open the **Scale** tab.

Choose one method:

- **Factor:** enter a multiplier, such as `2` to double or `/2` to halve the dimensions.
- **Scale to MP:** choose a target pixel count and let the node calculate the multiplier.

The table compares the current base with the estimated scaled result. You can use that result in two different ways:

**Example: upscale a 1024 × 1024 image to 2048 × 2048.**

Set Factor to 2. Connect your image to a separate scale-by-factor node and Resolution Master's `rescale_factor` to that node's multiplier input. The original base stays at 1024 × 1024.

**Or generate at the larger base size instead.** With no lock active, click **Resize base** once. The base becomes 2048 × 2048. The multiplier remains 2, so a downstream scaler using it would upscale again. To resize an image to the new base directly, use the `width` and `height` outputs with a resize-by-dimensions node.

Resolution Master calculates sizes and creates empty latents; it does not resample the pixels of an existing image itself. The actual scaling node does that.

<br clear="all">

## Follow a reference image

<img src="docs/images/image-automation.png" width="340" align="right" alt="Image Automation tab showing an incoming image, Fit to preset category selector, Apply scale and the resulting base size">

Want your workflow to adapt automatically to different input images?

1. Connect the `IMAGE` output of **Load Image** to Resolution Master's `input_image`.
2. Turn on **Follow Input Image** at the top of the node.
3. Expand the workspace and open **Image Automation**.

By default, you can simply adopt the incoming image's dimensions, subject to latent alignment and active locks. For more control, enable either or both optional steps:

- **Fit to preset** — find the closest compatible visible size preset. Choose a category to restrict the search (for example, Social Media or AI · SDXL), or leave **All presets** selected.
- **Apply scale** — adjust the base using the Factor or Scale to MP setting from the Scale tab.

The steps run in that order. The panel shows the incoming size, the selected preset and the resulting base size.

For example, to aim for 1 MP with each incoming image, clear any active lock, choose **Scale to MP** and enter 1, then enable **Apply scale** without **Fit to preset**.

Use **Run now** to repeat the configured steps from the current input, or **Use image size** to adopt its dimensions without the optional steps. Turn off Follow Input Image to pause following without losing the configured rules.

For an actual image resize, also connect the source image to a separate resize node and supply Resolution Master's width and height outputs.

<br clear="all">

## Model-aware latent sizes

<img src="docs/images/model-auto.png" width="300" align="right" alt="Compact workspace with Auto latent format, detected 128-channel format and a base versus run-size status">

Different image models require different latent shapes and pixel alignment. Resolution Master handles supported formats without a separate alignment setting.

| Latent selector | When to use it |
| --- | --- |
| Auto | Recommended when a supported MODEL is connected. The format is resolved when the workflow runs. |
| 4×8 | Manual 4-channel, 8-pixel grid, for compatible models such as SDXL. |
| 128×16 | Manual 128-channel, 16-pixel grid, for compatible Flux.2-style models. |

The editor shows a preview. The actual execution can adjust dimensions to the effective model grid; the `width`, `height` and `latent` outputs then agree. Auto reports matching run-size feedback and model status in the workspace. Without a model, Auto falls back to 4×8 and cannot confirm model compatibility.

For example, a Full HD target may be represented as 1920 × 1072 on a 16-pixel grid rather than exactly 1920 × 1080. The requested preset is retained.

<br clear="all">

## Inputs and outputs

You can use the node just for numbers, as an empty latent generator, or as the sizing controller for a larger workflow.

| Connection | What it does |
| --- | --- |
| `model` (input, optional) | Resolves the model's latent format in Auto; checks compatibility in manual modes. |
| `input_image` (input, optional) | Supplies the source dimensions when Follow Input Image is active. |
| `width` / `height` | Send the resolved base dimensions to any compatible node accepting integers. |
| `latent` | Empty latent for a compatible sampler. |
| `rescale_factor` | Multiplier for a downstream scaling node. |
| `batch_size` | Number of samples in the batch. |

## Make it yours

The **⋮** menu and the size selector provide access to **Manage presets**. Create your own sizes and categories, rename or reorder them, and hide built-in presets you never use. Hidden presets are excluded from Fit to preset and can be restored.

Use **Export** to back up your custom presets and hidden built-ins, and **Import** to merge a saved JSON file. Advanced users can edit the full configuration with **Edit JSON**.

The compact/expanded preference is saved with the workflow. The menu also provides **Manual Sliders** for a simpler width-and-height view.

<details>
<summary>Keyboard controls and advanced behavior</summary>

- Use Tab to move focus and the arrow keys to adjust focused sliders and handles. Numeric entry accepts a decimal point or comma. Enter/Apply confirms, Escape cancels. ComfyUI undo reverses committed edits.
- The MP slider spans 0.1–30 MP; larger exact size presets such as 8K are still retained. Batch supports 1–4096, subject to available memory.
- A linked sizing parameter is controlled by its upstream node; the workspace switches to native widgets. An incompatible lock or preset preserves the previous valid size.
- Supported still-image sources can provide dimensions before execution, including Load Image, LoadImageOutput, LocalImageGallery, EmptyImage and LayerForge where their geometry is available. Other sources resolve from the actual image tensor during execution. Execution does not overwrite the editor.
- If a file is replaced under the same name, toggle image following off and on to refresh supported metadata. Unchanged dimensions preserve manual edits.
- Auto supports recognized image-model contracts including SD1.x/SD2.x, SDXL, SD3, Flux, Flux.2, HiDream, Lumina2/Z-Image and QwenImage21. Native QwenImage/Krea 2 single-frame latents use a five-dimensional tensor and require compatible consumers. Video, audio, 3D and unrecognized model roles or formats are not supported. Allocation checks resource limits but cannot guarantee enough VRAM for inference.
- Existing workflows retain supported serialized sizing intent and presets. Legacy model profiles, independent base alignment, Smart Fit and scaling priorities no longer govern sizing; the effective latent grid is the alignment authority.

</details>

## Troubleshooting

| Problem | Try this |
| --- | --- |
| The node is missing | Check the installation folder, restart ComfyUI, refresh the browser and search for Resolution Master. Disable duplicate installations. |
| My dimensions changed slightly | Check the latent selector and run-size status. Some models require multiples of 8 or 16 pixels. |
| The size won't change | Release the active lock or disconnect an upstream parameter that controls the value. |
| The image did not resize | Connect it to a separate resize node and supply the dimensions or factor from Resolution Master. |
| I ran out of memory | Reduce base MP, batch size or the downstream upscale target. |
| The interface is blank | Refresh the browser, update the node, and test with conflicting UI extensions (including mixlab) disabled. |

Compatibility is verified against the [pinned ComfyUI test host](ci/image/README.md), including Classic and Vue Nodes. For a reproducible problem, please [open an issue](https://github.com/Justify87/Comfyui-Resolution-Master/issues/new/choose) with your ComfyUI version, browser, workflow and error message.

---

## Credits and license

Based on [Azornes' Resolution Master](https://github.com/Azornes/Comfyui-Resolution-Master). This fork has its own redesigned workspace, sizing and automation behavior. If you want to support the original author, visit [GitHub Sponsors](https://github.com/sponsors/Azornes) or [Ko-fi](https://ko-fi.com/azornes).

The first-party project is licensed under the [MIT License](LICENSE). Bundled [JSONEditor 10.4.2](https://github.com/josdejong/jsoneditor) is distributed under Apache-2.0; see its [license](js/lib/JSONEditor-LICENSE.txt), [notice](js/lib/JSONEditor-NOTICE.txt) and [third-party notices](js/lib/JSONEditor-THIRD-PARTY-NOTICES.txt).

Screenshots are real captures from [the accepted visual revision](https://github.com/Justify87/Comfyui-Resolution-Master/pull/51), [CI run 49010822111](https://github.com/Justify87/Comfyui-Resolution-Master/actions/runs/49010822111), stored directly in this repository. Developer guidance: [AGENTS.md](AGENTS.md).
