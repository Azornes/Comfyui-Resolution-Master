<h1 align="center">ResolutionMaster – Precise resolution and aspect ratio control for ComfyUI</h1>


<p align="center"><i>ResolutionMaster is a powerful ComfyUI custom node for precise resolution and aspect ratio control in AI image generation workflows. It provides an intuitive interface with advanced scaling options, preset management, latent output, and model-specific optimizations.</i></p>

<p align="center">

  <a href="https://registry.comfy.org/publishers/azornes/nodes/Comfyui-Resolution-Master"><img alt="ComfyUI" src="https://img.shields.io/badge/ComfyUI-1a1a1a?style=for-the-badge&logo=data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABwAAAAcCAMAAABF0y+mAAAASFBMVEVHcEwYLtsYLtkXLtkXLdkYLtkWLdcFIdoAD95uerfI1XLR3mq3xIP8/yj0/zvw/0FSYMP5/zKMmKQtPNOuuozj8FOhrZW7x4FMWFFbAAAABnRSTlMAUrPX87KxijklAAAA00lEQVR4AX3SBw6DMAxA0UzbrIzO+9+02GkEpoWP9hPZZs06Hw75aI3k4W/+wkQtnGZNhF1I34BzalQcxkmasY0b9raklNcvLYU1GNiiOeVWauOa/XS526gRyzpV/7HeUOG9Jp6vcsvUrCPeKg/3KBKBQhoTD1dQggPWzPVfFOIgo85/kR4y6oB/8SlIEh7wvmTuKd3wgLVW1sTfRBoR7oWVqy/U2NcrWDYMINE7NUuJuoV+2fhaWmnbjzcOWnRv7XbiLh/Y9dNUqk2y0QcNwTu7wgf+/BhsPUhf4QAAAABJRU5ErkJggg=="><img alt="Downloads" src="https://img.shields.io/badge/dynamic/json?color=%230D2A4A&label=&query=downloads&url=https://gist.githubusercontent.com/Azornes/685c440e952c0eadfefc2ca10fc347dd/raw/top_resolutionmaster.json&style=for-the-badge"></a>
  <a href='https://github.com/Azornes/Comfyui-Resolution-Master' style="display:inline-flex; align-items:center; gap:6px;">
  <img alt='GitHub Clones' src='https://img.shields.io/badge/dynamic/json?color=2F80ED&label=Clone&query=count&url=https://gist.githubusercontent.com/Azornes/dc1baa944bb2145d066bdf4e3f490cfc/raw/clone.json&logo=github&style=for-the-badge&labelColor=1a1a1a'></a>
  <a href="https://visitorbadge.io/status?path=https%3A%2F%2Fgithub.com%2FAzornes%2FComfyui-Resolution-Master">
    <img src="https://api.visitorbadge.io/api/combined?path=https%3A%2F%2Fgithub.com%2FAzornes%2FComfyui-Resolution-Master&countColor=%03ae5f&style=for-the-badge&labelStyle=none&labelColor=1a1a1a" /></a>
  <img alt="Python 3.10+" src="https://img.shields.io/badge/Python-3.10+-2564ae?labelColor=1a1a1a&logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMTAiIGhlaWdodD0iMTEwIiB2aWV3Qm94PSIwLjIxIC0wLjA3NyAxMTAgMTEwIj48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImEiIGdyYWRpZW50VW5pdHM9InVzZXJTcGFjZU9uVXNlIiB4MT0iNjMuODE1OSIgeTE9IjU2LjY4MjkiIHgyPSIxMTguNDkzNCIgeTI9IjEuODIyNSIgZ3JhZGllbnRUcmFuc2Zvcm09Im1hdHJpeCgxIDAgMCAtMSAtNTMuMjk3NCA2Ni40MzIxKSI%2BPHN0b3Agb2Zmc2V0PSIwIiBzdG9wLWNvbG9yPSIjMzg3RUI4Ii8%2BPHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjMzY2OTk0Ii8%2BPC9saW5lYXJHcmFkaWVudD48bGluZWFyR3JhZGllbnQgaWQ9ImIiIGdyYWRpZW50VW5pdHM9InVzZXJTcGFjZU9uVXNlIiB4MT0iOTcuMDQ0NCIgeTE9IjIxLjYzMjEiIHgyPSIxNTUuNjY2NSIgeTI9Ii0zNC41MzA4IiBncmFkaWVudFRyYW5zZm9ybT0ibWF0cml4KDEgMCAwIC0xIC01My4yOTc0IDY2LjQzMjEpIj48c3RvcCBvZmZzZXQ9IjAiIHN0b3AtY29sb3I9IiNGRkUwNTIiLz48c3RvcCBvZmZzZXQ9IjEiIHN0b3AtY29sb3I9IiNGRkMzMzEiLz48L2xpbmVhckdyYWRpZW50PjwvZGVmcz48cGF0aCBmaWxsPSJ1cmwoI2EpIiBkPSJNNTUuMDIzLTAuMDc3Yy0yNS45NzEsMC0yNi4yNSwxMC4wODEtMjYuMjUsMTIuMTU2djEyLjU5NGgyNi43NXYzLjc4MUgxOC4xNDhjLTcuOTQ5LDAtMTcuOTM4LDQuODMzLTE3LjkzOCwyNi4yNSwwLDE5LjY3Myw3Ljc5MiwyNy4yODEsMTUuNjU2LDI3LjI4MWg5LjM0NFY2OC44NmMwLTUuNDkxLDIuNzIxLTE1LjY1NiwxNS40MDYtMTUuNjU2aDI2LjUzMWMzLjkwMiwwLDE0LjkwNi0xLjY5NiwxNC45MDYtMTQuNDA2VjE0LjU3OWMuMDAxLTMuMTUzLS41MzgtMTQuNjU2LTI3LjAzLTE0LjY1NnpNNDAuMjczLDguMzkyYzIuNjYyLDAsNC44MTMsMi4xNSw0LjgxMyw0LjgxMywwLDIuNjYxLTIuMTUxLDQuODEzLTQuODEzLDQuODEzcy00LjgxMy0yLjE1MS00LjgxMy00LjgxM2MwLTIuNjYzLDIuMTUxLTQuODEzLDQuODEzLTQuODEzeiIvPjxwYXRoIGZpbGw9InVybCgjYikiIGQ9Ik01NS4zOTcsMTA5LjkyM2MyNS45NTksMCwyNi4yODItMTAuMjcxLDI2LjI4Mi0xMi4xNTZWODUuMTczSDU0Ljg5N3YtMy43ODFoMzcuMzc1YzguMDA5LDAsMTcuOTM4LTQuOTU0LDE3LjkzOC0yNi4yNSwwLTIzLjMyMi0xMC41MzgtMjcuMjgxLTE1LjY1Ni0yNy4yODFIODUuMjF2MTMuMTI1YzAsNS40OTEtMi42MzEsMTUuNjU2LTE1LjQwNiwxNS42NTZINDMuMjcyYy0zLjg5MiwwLTE0LjkwNiwxLjg5Ni0xNC45MDYsMTQuNDA2djI0LjIxOWMwLDUuMjMsMy4xOTYsMTQuNjU2LDI3LjAzMSwxNC42NTZ6TTcwLjE0OCwxMDEuNDU0Yy0yLjY2MiwwLTQuODEzLTIuMTUxLTQuODEzLTQuODEzczIuMTUtNC44MTMsNC44MTMtNC44MTNjMi42NjEsMCw0LjgxMywyLjE1MSw0LjgxMyw0LjgxM3MtMi4xNTIsNC44MTMtNC44MTMsNC44MTN6Ii8%2BPC9zdmc%2B&style=for-the-badge">
  <img alt="JavaScript" src="https://img.shields.io/badge/JavaScript-1a1a1a?style=for-the-badge&logo=javascript&logoColor=F7DF1E&labelColor=1a1a1a">
  <a href="https://github.com/sponsors/Azornes" style="display: inline-flex; align-items: center; white-space: nowrap;">
    <img src="https://img.shields.io/badge/Sponsor-EA4AAA?style=for-the-badge&logo=githubsponsors&logoColor=magenta&labelColor=1a1a1a" alt="Sponsor"><img src="https://img.shields.io/badge/--1a1a1a?style=for-the-badge&logo=github&logoColor=white" alt="GitHub"></a>
<a href="https://ko-fi.com/azornes" style="display: inline-flex; align-items: center; white-space: nowrap;">
  <img src="https://img.shields.io/badge/Ko--fi-F16061?style=for-the-badge&logo=ko-fi&logoColor=white" alt="Ko-Fi"></a>
</p>

[Quick Start](#installation) · [Known Issues / Compatibility](#known-issues--compatibility)

---

## Detailed Features

### 🎯 Core Functionality
- **Format Editor**: Normalized aspect ratio independent of the pixel count. Drag handles or use rounded presets; Shift + Drag snaps to a standard ratio.
- **Base pixel budget**: 0.1–30 MP with a fine-grained lower slider range and an independent megapixel lock.
- **Smart Rescaling**: Automatic calculation of rescale factors for upscaling workflows
- **Apply snap now**: Round current dimensions to the scaling/automation snap value (independent of base alignment)
- **Real-time Info Display**: Shows width, height, target ratio, actual megapixels, output multiplier and batch size
- **Visual Output Values**: Native WYSIWYG viewport with editable width, height and batch size

### 📐 Advanced Scaling Options
- **Manual Scale**: Direct multiplier control (ex. 2.0x)
- **Resolution Targeting**: Scale to standard resolutions (ex. 480p, 720p, 1080p, 2160p)
- **Megapixel Targeting**: Scale to specific megapixel counts (ex. 5 MP)
- **Live Output Preview**: Estimate downstream dimensions without changing the base size

### 🎨 Preset Categories
Extensive preset library organized by use case:

- **Standard**: Common aspect ratios (1:1, 4:3, 16:9, 21:9, etc.)
- **SDXL**: Optimized resolutions for Stable Diffusion XL
- **Flux**: Flux model optimized presets with smart constraints
- **Flux.2**: Flux.2 optimized presets with 128-channel latent support
- **Krea 2 Turbo / RAW**: Model-specific presets
- **WAN**: Video model presets with resolution recommendations
- **HiDream Dev**: HiDream model optimized presets
- **Qwen-Image**: Qwen-Image model optimized presets
- **ZImageTurbo**: Official discrete Z-Image-Turbo resolutions
- **Social Media**: Instagram, Twitter, Facebook, YouTube optimized sizes
- **Print**: Standard print formats (A4, Letter, photo sizes)
- **Cinema**: Professional film aspect ratios (2.39:1, 1.85:1, etc.)
- **Display Resolutions**: Standard screen/video resolutions (720p, 1080p, 4K, 8K, etc.)

### 🤖 Model-Specific Optimizations

| Mode | Best For | Optimization Rules |
|------|----------|--------------------|
| **SDXL** | Stable Diffusion XL generation | Selects the closest active SDXL preset size |
| **Flux** | Flux image workflows | Project calculation policy: 32px increments, 320–2560px edges and a 4.0 MP cap |
| **Flux.2** | Flux.2 workflows | Local project calculation policy: 16px increments, 320–3840px edges and a 6 MP cap; sizes above the vendor's 4 MP recommendation are exploratory, not guaranteed |
| **Krea 2** | Krea 2 Turbo/RAW workflows | Finds the closest active preset; built-ins use a 16px grid and nominal 1K (RAW), 1K–2K (Turbo) pixel budgets. Some wide/tall project presets exceed recommended per-side ranges |
| **WAN** | Video workflow resolution suggestions | Targets ~0.18–1.20 MP before 16px grid rounding; suggests 480p or 720p. This is not a native video MODEL Auto support claim |
| **HiDream Dev** | HiDream preset matching | Finds the closest HiDream Dev preset by dimensions and aspect ratio, including flipped orientations |
| **Qwen-Image** | Qwen-Image workflows | Project target area ~0.6–4.2 MP; leaves in-range requested sizes unchanged, scaling other inputs toward the range |
| **ZImageTurbo** | Z-Image-Turbo workflows | Selects the closest active category resolution by aspect ratio and pixel count while preserving orientation; the built-in list uses official resolutions |

### Adding a Model Profile

Model-specific behavior is declared in `js/calculations/model_profiles.js`. To add
a model that uses an existing calculation strategy:

1. Add its resolutions to `js/presets/preset_categories.js`.
2. Add one profile containing its strategy, options, and information message.
3. Add focused tests for the model's expected resolutions.

Model calculation profiles are opt-in project sizing policies, not model capability validation. Exact requested dimensions and user presets remain available; the native latent format determines represented geometry independently. Built-in recommendations are not inference guarantees. The frontend includes the profile in the existing preset JSON sent to Python, so
no backend category branch or workflow schema change is required. If a model
needs a genuinely new algorithm, register one reusable strategy in
`core/auto_detect.py` and add its name to the frontend strategy contract. The
contract tests ensure every built-in category has a supported profile and an
information message. The backend legacy profile map exists only to keep older
saved workflows working.

---

## Installation

### Install via ComfyUI-Manager
1. Search `Comfyui-Resolution-Master` in ComfyUI-Manager to install the published upstream node. To test this fork, use the manual installation below.
2. Restart ComfyUI.

### Manual Install
1. Install [ComfyUi](https://github.com/comfyanonymous/ComfyUI). I use [portable](https://docs.comfy.org/installation/comfyui_portable_windows) version.
2. Clone this fork into `custom_nodes` (the original published node remains available from [Azornes](https://github.com/Azornes/Comfyui-Resolution-Master)):
    ```bash
    cd ComfyUI/custom_nodes/
    git clone https://github.com/Justify87/Comfyui-Resolution-Master.git
    ```
3. Start up ComfyUI.

---

## Usage

### Basic Operation

1. Add the "Resolution Master" node to your workflow
2. Connect the outputs to your image generation nodes:
   - `width`: Current width value (click the Width metric to edit)
   - `height`: Current height value (click the Height metric to edit)
   - `rescale_factor`: Calculated scale factor for upscaling

### Workflow Examples

#### Example 1: Image Resizing Workflow
If you want to resize an input image using Resolution Master:

1. **Load Image**: Add a "Load Image" node and connect your image.
2. **Connect to Resolution Master**: Link the image output to the input of Resolution Master.
3. **Configure Resolution Master**:
   - Enable **Detect connected image** toggle to read input image dimensions.
   - Select a preset or set target resolution/aspect ratio.
   - Enable the desired automatic actions in Automation (see [Automation](#automation--detection-and-model-rules)).
4. **Resize Image**: Connect Resolution Master's `width` and `height` outputs to a "Resize Image" node's width/height inputs.
5. **Connect Image**: Link the original image from "Load Image" to the "Resize Image" node's image input.
6. **Output**: The resized image will match your target specifications.

**Note**: Resolution Master doesn't process images directly—it calculates dimensions. Always connect it to a resizing node (like "Resize Image") for actual image transformation.

#### Example 2: Generation Workflow
For new image generation:
1. Connect a native `MODEL` output to Resolution Master's optional `model` input and select **Auto** in the latent selector. Connect Resolution Master's `latent` output to a compatible sampler's latent input; connect the same model to the sampler. For fixed legacy geometry, keep a manual latent type instead.
2. Set the requested resolution. Use the `width`/`height` outputs for other sizing nodes and `rescale_factor` for downstream upscaling if needed.
3. Optionally enable Auto-Detect to size the editor from a directly connected, supported source before execution. LoadImage and LoadImageOutput use their native file selection; LocalImageGallery uses its serialized selection and configured source folder. The server reads supported still-image geometry with Pillow, including EXIF orientation, without downloading the image solely for sizing. EmptyImage uses literal unlinked dimensions and LayerForge uses its actual output bounds. Unknown, linked/dynamic, ambiguous, unsupported or inaccessible sources wait for the real tensor at execution. A local 250 ms source comparison makes no HTTP requests for unchanged selections. Toggle detection off/on to retry or refresh a file replaced under the same name; silent replacements have no guaranteed live notification. Runtime tensor geometry remains authoritative, and execution never asynchronously overwrites the editor.

---

## 🎮 Understanding the Controls

The format-first workspace separates the requested aspect ratio, base pixel budget and downstream scaling factor. The workspace follows the native ComfyUI theme and retains the native ports. The three tabs share one stable content area; the aspect editor and footer are always visible.

### Compact workspace

New nodes open in **Compact** mode by default. Use **Compact** above the aspect editor to keep the shared visual workspace, all 25 aspect ratios, numeric MP target, nonlinear MP slider, lock and automation status/toggle. Both views use the same viewport and format catalogue. Width and height sit immediately outside the exact-aspect frame; scale and batch sit at the lower corners. The ratio and Swap are grouped above actual megapixels and the MP lock. When an extreme format cannot contain these controls, they move together outside its frame without distorting it. The only latent selector is above the viewport. **Expand** at the same position restores the previous tab and advanced controls. The view preference is saved with the workflow; changing it does not change calculation settings or native connections. Older Canvas Only workflows open in Compact mode. The status details button shows the full warning and automation status. Model info opens the expanded view when necessary.

### Format editor
- Drag the handles to change **only the requested aspect ratio**; hold Shift to snap to a standard ratio. The centered frame is normalized and does not grow with megapixels.
- Select the rounded Landscape/Portrait pills (all Standard ratios and their reciprocals), Square, or Custom.
- Swap rotates the aspect and exchanges actual width/height exactly.
- MP lock holds the requested budget across aspect changes; unlocked preserves the long edge where possible. Explicit dimension edits, exact presets and automation establish a new budget.

### Resolution
- Base target: 0.1–30 MP, slider, numeric field and common quick values. Half the slider is reserved for 0.1–4 MP. The solver allows at most a 1.05× ratio and 1.10× pixel-count deviation in either multiplicative direction; incompatible requests leave the previous dimensions unchanged.
- Choose model profile, exact-size preset and base alignment (Auto base alignment uses the manual latent divisor or provisional 8px in Auto latent mode). Scaling/automation snap remains independent. Exact sizes retain the native dimension contract and report any alignment mismatch. Width, height and batch remain editable in the viewport; latent type remains editable above it.
- Ratio lock for numeric width/height edits is separate from MP lock; the menu retains snap, preset manager and help.

### Scaling and output factor

The **Output Scaling** tab configures the downstream `rescale_factor` independently of the current base dimensions. Select one of the three **Scaling method** radio options. Only the active mode's controls are shown; switching modes retains the other settings. The factor expresses scaling intent, not the ratio between the connected image and the current base size.

- **Factor**: direct multiplier (default slider range 0.1–4.0); enter a custom numeric value by clicking the value.
- **Megapixels**: factor from the requested pixel count (default slider range 0.1–30 MP); click the value to enter a custom target.
- **Preset**: factor from the area of a 16:9 image of the selected height, not a short-edge target. A square image targeting 1080p equivalent therefore estimates 1440×1440. The selector supports custom p-values; **Set via factor** converts a multiplier into an equivalent p-value.

**Output resolution** estimates the rounded dimensions from the current base size and calculated **Output factor**, without applying Automation's ratio, snap or model constraints. A zero factor has no positive theoretical resolution. Both estimates use the editor's current base size. Native execution can resolve different dimensions (for example during Auto latent automation or backend detection) and recalculates the factor from that final base size. Downstream nodes may also round or constrain dimensions differently. The displayed derived factor is rounded; hover it for the full editor value. Custom Factor and Megapixels values retain their entered precision. The viewport's Scale metric always shows the active mode (Factor, MP or Preset) alongside the factor, in Compact and Expanded. Expanding or collapsing does not change the active mode or its saved settings.

For example, with automatic resizing and other automatic rules disabled, detecting a 512×512 image with Preset set to 1080p equivalent gives a factor of about 2.81×. A 1024×1024 image gives about 1.41×. The preset target stays unchanged; the factor is recalculated from the new base size. Factor mode retains its selected multiplier when the base changes.

To change the base dimensions using any selected mode, use **Resize the current size using the selected scaling mode now.** in Automation.

### Automation – Detection and model rules

Enable **Detect connected image** to observe the connected source while the workspace is active. The detected-size control applies available raw dimensions directly. The status shows source availability and dimensions when known.

Use the **Run now** buttons for the current dimensions. The adjacent **Automatic** checkboxes configure which actions run for newly detected dimensions, in this order:

1. **Fit the current size to the closest preset now.** — find the closest active preset for the selected category using ratio and pixel count, including flipped orientations. **Smart fit** in the menu instead targets the closest preset aspect ratio while keeping the size near the current resolution, subject to the selected rules.
2. **Resize the current size using the selected scaling mode now.** — apply the selected scaling mode and its priority settings.
3. **Round the current size to the selected snap step now.** — use the configured Snap step.
4. **Apply the selected model or category size rules now.** — apply the selected model/category constraints.

**Prioritize ratio** preserves the exact integer aspect ratio when resizing and also affects Smart Fit; **Prioritize alignment** requires both scaled dimensions to be divisible by the selected Snap step. Both are off by default. Alignment only can change the aspect ratio (1000×600 at 0.5× with 64px snap becomes 512×320). Exact ratio can differ substantially from the target (1001×1000 at 0.1× with exact ratio alone remains 1001×1000). The output factor is independent of these preferences.

The **Snap** dropdown (also available from the workspace menu) offers 1, 8, 16, 32, 64, 128, 256, 512 and 1024 px, the current step, and **Custom…**. **Apply snap now** rounds the base dimensions to the selected step, with a minimum of one step per axis. This step is independent of base alignment. After a successful current Resize result, the output factor is recalculated for the new base size, not reset or treated as the applied resize ratio.

Fit and model-rule controls require a selected category, not an already detected image; automatic detection can be configured before it is enabled. Automation replaces the base dimensions and establishes a new MP budget. **Model info** in the menu shows the selected profile information without toggling automatic calculation.

---

## 🔧 Node Properties Configuration

You can customize various parameters by accessing the node's Properties panel in ComfyUI. The following properties control the main workspace and scaling options:

### Format properties
- `formatRatio`, `baseTargetMegapixels`, `formatLongEdge`, `formatSizing`, `baseAlignment` and `megapixelLock`: persisted requested intent, independent of rounded width/height.
- `canvas_dots`: show or hide normalized editor dots.
- Older canvas pixel coordinate range, step and snap properties are retained for workflow compatibility; the format editor ignores them.

### Legacy snap properties
- `action_slider_snap_min`, `action_slider_snap_max`, `action_slider_snap_step` are retained legacy properties (defaults 16, 256, 16). They do not define the current Snap dropdown; see [Scaling and output factor](#scaling-and-output-factor).

### Scaling Sliders Range
- **`scaling_slider_min`**: Minimum manual scale factor (default: 0.1)
- **`scaling_slider_max`**: Maximum manual scale factor (default: 4.0)
- **`scaling_slider_step`**: Step increment for scale slider (default: 0.1)
- **`megapixels_slider_min`**: Minimum scaling megapixels target (default: 0.1)
- **`megapixels_slider_max`**: Maximum scaling megapixels target (default: 30)
- **`megapixels_slider_step`**: Step increment for megapixels slider (default: 0.1)

### Focus mode and legacy workflow properties
- **`section_extraControls_collapsed`**: Compact workspace state. When enabled, essential format and MP controls remain, advanced tabs are hidden (default: true for new nodes)
  - Toggle it with the Compact/Expand button above the aspect editor.
- The legacy `section_actions_collapsed`, `section_scaling_collapsed`, `section_autoDetect_collapsed` and `section_presets_collapsed` properties remain readable for old workflows, but no longer control the interface. These flags are no longer created for new nodes; old workflows retain their serialized values. The Compact view uses a content-fit height. Expanding restores the previously requested expanded node height (at least the content minimum); native ComfyUI owns rendered bounds.

### Working with Presets

In the Resolution tab, select the model profile/category. If model-specific rules should apply on preset selection, enable the automatic **Apply the selected model or category size rules now.** checkbox in Automation before choosing the exact-size preset. Otherwise choose the preset directly; hidden presets are excluded.

The base MP target is limited to 30 MP. Larger exact sizes can be entered through width/height or exact-size presets, up to 32768 pixels per axis. This does not guarantee model support or sufficient VRAM.

---

## 🎯 Advanced Preset Management

ResolutionMaster includes a powerful **Preset Manager** system for creating, organizing, and managing custom presets. Open **Manage presets** from the workspace menu (⋮).

### Preset Manager Features

#### 📋 List View
The main view shows all your custom presets organized by category:

- **Statistics Header**: Displays total categories and preset count
- **Category Sections**: Each category shows its presets with dimensions
- **Bulk Operations**: Select multiple presets for batch deletion (Shift+Click for range selection)
- **Empty State**: Helpful message when no custom presets exist

#### ➕ Add/Edit Preset View
Create or modify presets with an intuitive interface:

- **Category Selection**: Choose target category from dropdown
- **Rename Category**: Click the ✏️ button next to category name to rename
- **Quick Add Form**: 
  - Name field with real-time validation
  - Width and Height inputs (minimum 64px)
  - Live preview showing aspect ratio and shape visualization
  - Theme-based visual feedback distinguishes edit mode from add mode
- **Preset Preview**: Grid view of all presets in selected category
  - Click any preset to load its values into the form for editing
  - Delete custom presets or hide/unhide built-in presets
  - Visual indicators for custom (⚙️ icon) and hidden presets

#### 🔄 Drag & Drop Operations

The Preset Manager supports advanced drag & drop with visual feedback:

##### Preset Reordering & Moving
- **Drag a preset row** to reorder within its category or move between categories
- **Visual Indicators**:
  - **Foreground indicator**: Reordering within same category
  - **Warning indicator**: Moving to different category
  - **Error indicator**: Invalid drop (name conflict)
  - **Success indicator**: Duplicate/clone operation
- **Drag actions**:
  - **Normal Drag**: Move preset to new position
  - **Drag by the clone handle**: Duplicate preset to new location

##### Category Reordering
- **Drag Category Headers**: Reorder entire categories by dragging their headers
- **Drop Zones**: 
  - Above any category header
  - Below last category (in category section body)
  - At top (drop on statistics header)

#### 🔄 Clone/Duplicate Presets
- **Clone handle**: Drag this handle to duplicate a preset
- **Auto-naming**: Automatically generates unique names (e.g., "Preset (1)", "Preset (2)")
- **Cross-category Cloning**: Duplicate presets between different categories
- **Smart Positioning**: Dropped preset appears at the exact position where you drop it

#### ✏️ Rename Functionality

##### Inline Renaming
- **Double-click** on any preset or category name to rename in-place
- **Enter**: Save changes
- **Escape**: Cancel editing
- **Auto-validation**: Prevents duplicate names, empty names
- **Auto-unique naming** (categories): Adds suffix "(1)", "(2)" if name exists

##### Rename Dialog (Categories)
- Click ✏️ button next to category name in Add view
- Real-time validation with error messages
- Shows current name for reference
- Enter to apply, Escape to cancel

#### 📝 JSON Editor

Advanced users can directly edit the preset configuration as JSON:

- **Multiple Editor Modes**: Code, Tree, Form, Text, View, Preview
- **Editor appearance**: Follows the native ComfyUI theme
- **Real-time Validation**: Instant feedback on JSON syntax errors
- **Drag & Drop**: Drop .json files directly into the editor to load them
- **Full Editing**: Add, remove, or modify categories and presets
- **Apply Changes** replaces the preset configuration; use **Cancel** to discard edits. Export and file import are available in the Preset Manager (see [Import/Export Presets](#importexport-presets)).
- **All Features Available**: Sort, transform, search, and more

**Access**: Click **"{ } Edit JSON"** button in Preset Manager footer

**Use Cases**:
- Bulk editing multiple presets
- Importing preset collections from files
- Creating complex preset structures
- Backup and restore configurations
- Sharing preset collections with others

#### 🗑️ Deletion Options

- **Individual Delete**: Click 🗑️ button on any custom preset
- **Hide Built-in Presets**: Click 🗑️ on built-in presets to hide them; they remain available in Preset Manager and exports, but are excluded from selectors, Auto-Fit, and Auto-Calc
- **Unhide**: Click 🗑️ again on hidden presets to restore visibility
- **Bulk Delete**: 
  - Select multiple presets using checkboxes
  - Click **"Delete Selected"** button
  - Shift+Click for range selection

#### 🎨 Visual Feedback & Tooltips

- **Color-coded Indicators**: Different colors for different drag operations
- **Interactive Tooltips**: Hover over buttons for helpful descriptions
- **Mode Indicators**: Visual distinction between add and edit modes
- **Real-time Validation**: Instant feedback on errors and conflicts
- **Shape Preview**: Visual representation of aspect ratio in add/edit form

#### ⌨️ Keyboard Shortcuts & Interactions

- **Double-click**: Rename preset or category name
- **Enter**: Apply rename or save changes
- **Escape**: Cancel current operation or close dialog
- **Shift+Click**: Select range of presets (bulk operations)

### Import/Export Presets

#### Export
1. Open Preset Manager
2. Click **Export**
3. JSON file downloads with current preset configuration
4. Share or backup your custom presets

#### Import
1. Open Preset Manager
2. Click **Import** and select a JSON file. A valid document is merged with the existing configuration.
3. For an explicit replacement, open **Edit JSON**, load or edit the document, then use **Apply Changes**.
4. If the stored document is damaged, normal mutations and merge are blocked. Export preserves its original bytes; repair it in Edit JSON or confirm replacement with a valid import file.

**Alternative**: Use the JSON Editor's drag & drop feature to load preset files directly

### Preset Manager Tips

1. **Organize by Category**: Keep related presets together for easier management
2. **Use Descriptive Names**: Clear names make presets easier to find and use
3. **Clone for Variations**: Duplicate similar presets and adjust slightly
4. **Regular Backups**: Export your presets periodically
5. **Hide Unused Built-ins**: Declutter your preset list by hiding unused built-in presets
6. **Keyboard Navigation**: Use double-click rename for quick adjustments
7. **Visual Validation**: Watch the preview shape when creating presets to verify aspect ratio
8. **Drag to Organize**: Quickly reorder presets and categories with drag & drop

---

## Output Values

- **width** (INT): Selected width in pixels
- **height** (INT): Selected height in pixels
- **rescale_factor** (FLOAT): Calculated scaling factor for external upscaling nodes
  - This value is used when you want to upscale/downscale your image using external nodes
  - Changes based on selected Output Scaling mode (Factor, Preset or Megapixels)
  - Connect this output to upscaling nodes in your workflow for resolution-independent scaling
- **batch_size** (INT): Number of latent images in the batch
  - Configurable via the batch_size input parameter (default: 1, range: 1-4096)
  - Use this when you need to generate multiple images with the same resolution settings
  - Connect to nodes that support batch processing
- **latent** (LATENT): Generated empty latent tensor ready for sampling
  - Automatically created based on width, height, batch_size, and latent_type
  - `latent_4x8`: `[batch_size, 4, floor(height/8), floor(width/8)]` for SD/SDXL-style latents
  - `latent_128x16`: `[batch_size, 128, floor(height/16), floor(width/16)]` for Flux.2-style latents
  - Connect to a compatible KSampler or other rank-aware sampling nodes
  - `latent_auto`: resolves the connected native MODEL's effective latent format at execution, including active format patches. Without MODEL it produces standard 4x8 (downstream compatibility is unverified). Unknown or unsupported connected model roles/formats are rejected; the historical manual default is unchanged. The workspace latent selector distinguishes configuration, pending evaluation, missing MODEL, failed/stale runs and a successfully evaluated format. Its tooltip reports the actual native model and effective format, spatial/temporal properties and requested/represented dimensions. Success is based on actual post-allocation metadata from the matching native job, never a loader name or editor preset. The receipt is evaluated after native job completion; a later downstream failure does not undo a successfully emitted latent result. A changed native ResolutionMaster prompt or upstream dependency, replaced workflow or disconnected execution stream invalidates the receipt; equivalent presentation-only edits and unrelated downstream changes retain it after native prompt comparison. Feedback is transient and is not saved into workflows. Native API execution outputs remain unchanged.
  - A successful changed image automation retains its requested candidate until execution, where the effective latent divisor bounds it if the acknowledged source still matches. Explicit workspace dimension commits, changed native dimensions and dimension links restore exact-size behavior. The native fallback's unchanged numeric confirmation without a notification is a no-op; use the workspace or a dimension link for exact-size intent.
  - Auto supports native SD1.x/SD2.x, SDXL (including Refiner and Playground), SD3, Flux, Flux.2, HiDream, Lumina2/Z-Image and QwenImage21 image contracts, and native QwenImage/Krea 2 single-frame latents (`[B,C,1,H//D,W//D]`), subject to the supported effective native format. Rank-aware consumers are required; native LatentComposite is incompatible with nonzero spatial offsets for rank-3 latents. Video/audio/3D and unknown model roles are rejected.
  - Width/height and scale factor remain requested-pixel values; actual latent geometry floors to the effective divisor and warns when different. Exact dimensions below that divisor are rejected. Auto base alignment is provisional until execution. Allocation checks actual tensor shape and estimated bytes against resource limits; free memory is a snapshot, not an inference guarantee. Compatibility with arbitrary model patches, consumers or full inference is not guaranteed.
  - Replaces a separate empty latent node for supported workflows.

Width, height, output multiplier and batch size are shown directly in the visual workspace.

For mode selection, previews, constraints and examples of downstream scaling intent, see [Scaling and output factor](#scaling-and-output-factor).

---

## Examples

### Example 1: Base alignment vs scaling snap

Choose Auto base alignment for the known manual divisor (8 or 16 px), or provisional 8 px requested-pixel alignment in Auto latent mode. Choose a stricter alignment if supported by the target. An incompatible request is rejected. Scaling/automation Snap remains independent; e.g., applying a 64-px snap to 520×380 yields 512×384.

### Example 2: SDXL Portrait Generation
1. Select "SDXL" category
2. Enable automatic **Apply the selected model or category size rules now.** in Automation if desired.
3. Choose "3:4 Portrait (768×1024)" in Resolution.
4. Connect to your SDXL workflow

### Example 3: Social Media Content
1. Select "Social Media" category
2. Choose "Instagram Square (1080×1080)"
3. Use resolution scaling to target 2160p for high quality
4. Apply rescale factor in upscaling node

### Example 4: Flux Model Generation
1. Select "Flux" category
2. Enable the automatic model-rules checkbox in the Automation tab for automatic constraints
3. Choose an active exact-size preset; enabled model rules are requested before dimensions are applied.
4. The enabled Flux calculation policy applies a 32px grid and a 4 MP cap; exact sizes without this policy remain available.

---

## Tips & Best Practices

1. **Start with Presets**: Use category presets as starting points, then fine-tune
2. **Enable the automatic model-rules checkbox** in Automation: use the selected model profile for category-specific dimensions
3. **Use Snap for Clean Values**: Helps avoid odd dimensions that may cause issues
4. **Monitor Info Messages**: Pay attention to mode-specific recommendations
5. **Leverage Rescale Factor**: Connect to upscaling nodes for resolution-independent workflows

---

## Known Issues / Compatibility

#### Conflict with comfyui-mixlab-nodes

Older canvas-based releases had a reported conflict with mixlab's `onDrawForeground` override. The current Resolution Master workspace is a native DOM widget, not the former canvas renderer. The current regression matrix does not include mixlab; do not assume the historical patch is required or sufficient. If the workspace is blank, test with the conflicting extension disabled and report the exact versions and browser errors. See the [original compatibility discussion](https://github.com/Smirnov75/ComfyUI-mxToolkit/issues/28#issuecomment-2603091317) for historical context.

---

#### ○ ‎ Compatibility with Modern Node 2.0 Design (Vue Nodes)
The current native workspace is regression-tested in Classic and Vue Nodes on the pinned ComfyUI host (see Development and CI). Versions prior to 2.0.0 did not support Vue Nodes.  
For older installations with rendering or interaction problems, disable Vue Nodes in ComfyUI settings or update the node.

---

## Development and CI

- **Authority and delegation.** The current owner-approved product goal, these permanent rules and the single active plan govern the work. At entry, reconcile them with current main, open PRs, branch changes and actual evidence. New explicit owner instructions supersede conflicting historical process requirements within their scope. An authorized goal delegates planning, architecture decisions, implementation, plan changes, synchronization, testing, independent reviews, corrections, rechecks and technical Ready preparation. Do not request approval for ordinary steps or repeat authorizations. Ask only for a material product-goal change, relinquishing a relevant preservation contract, or a demonstrated blocker that cannot be resolved within the delegated scope. Main integration always requires explicit owner approval for the specific PR/candidate. No implicit release, publishing or repository administration.
- **Architecture.** Choose the smallest sufficient supported solution for the full goal. Prefer the host's public/native responsibilities over duplicated behavior; one authority per contract, no redundant state, speculative abstraction, polling, private host interception or infrastructure without a demonstrated need. Validate decisive uncertain assumptions against pinned primary sources and the smallest discriminating practical proof before committing to them. Reuse valid evidence within its coverage; distinguish feasibility, implementation and actual product acceptance. Simplification does not waive functionality, compatibility, security, resource limits or data integrity.
- **Work and review.** Work in coherent PRs, draft during development. Keep unrelated work separate; verify the base and expected branch head before writing, preserve others' changes and do not rewrite shared history. Update the active plan as understanding changes within scope, not through separate approval cycles. Test affected behavior and relevant failure paths. Review the complete candidate independently from the implementation rationale, using a separate reviewer/context where available; otherwise disclose a fresh procedural review. A review diagnoses rather than edits its target; correct causal findings afterward and independently recheck affected contracts and regressions without another owner turn. No confirmed material finding may remain at technical acceptance.
- **Technical difficulties.** Reproduce and isolate failures, distinguish an invalid test from a product defect, and revisit the underlying architecture when problems recur or corrective layers accumulate. Stop speculative edits when there is no new discriminating evidence; seek a simpler coherent solution, use supported mechanisms and continue autonomously where feasible. Do not extend timeouts, weaken assertions, change host pins or invent fallbacks to hide failure. A real blocker requires a concrete failed contract, evidence, considered alternatives and the smallest necessary decision or external action. No fixed retry quotas or mandatory per-attempt protocols.
- **CI and integration.** Draft PR regression jobs are skipped and the lightweight merge-gate deliberately fails. Once implementation, appropriate verification and review are complete, mark the PR Ready autonomously to run the formal checks. Ready/reopen/commit checks select suites from the entire merge-candidate diff: known documentation/metadata only uses scope and gate; frontend/browser changes run JavaScript, browser and real-host tests; backend changes run Python and real-host tests; test-only changes run their relevant suites; workflows, packaging and unknown paths run all suites. Mixed changes combine selections. Follow the actual workflow selection. A Ready label is not acceptance: verify the current candidate, required job results, relevant logs and necessary artifacts. Fix failures and renew affected review/evidence within scope. When main advances, synchronize safely and revalidate the changed candidate; retarget in draft. Title/body edits do not trigger CI. Immediately before explicitly authorized merge, verify current base/HEAD, tested merge candidate/tree and successful current merge-gate with required selected jobs successful; never substitute stale, skipped-required, cancelled or pending results. Verify integrated main afterward. Main branch protection should require PR, current branch and GitHub Actions merge-gate with no bypass; enforce these checks even if protection is unavailable. Do not change administration without authorization.
- **Evidence and handoff.** Keep one active plan with goal, necessary architecture decisions, preservation contracts, milestones and acceptance criteria. Record only material decisions, relevant revision/run links, actual coverage, open findings and limits in the PR; Git history and CI artifacts suffice. No parallel plans, permanent progress ledgers, routine phase-by-phase handoffs or fictitious completion. Continue authorized work across ordinary boundaries; present a compact result and only the next necessary owner action at actual technical acceptance or a real blocker. Remove the completed plan and obsolete development artifacts without archiving, while preserving required tests and current product documentation. A final merge remains expressly owner-controlled.
- Ordinary pushes to main do not duplicate regression tests. Run **Resolution Master regression checks** manually when full-suite evidence is needed; its result is named `manual-regression-result` and cannot substitute for the PR gate. Release and registry publishing remain separate. The upstream registry, statistics and sponsorship badges refer to the original Azornes project; this fork does not maintain independent clone/download statistics.
- Keep one authoritative description of each current contract. Remove obsolete code, assets, tests and docs with their exclusive consumers; verify dynamic and serialized consumers before deletion. Comments should explain constraints, units, lifecycle, concurrency, security, and non-obvious host behavior rather than restating the code. Keep attribution and required compatibility paths. For bundled software, check copied and embedded sources as well as package dependencies.
- The first-party interface uses native DOM/CSS and monochrome semantic glyphs, with deliberate vector exceptions in [semantic_glyphs.js](js/utils/semantic_glyphs.js). Preserve host rendering, focus, accessibility, theme and zoom; vendor JSONEditor rendering is a separate boundary. Keep real-host and negative-control assertions intact.

---

## 📜 License

The first-party project is licensed under the [MIT License](LICENSE). The bundled [JSONEditor 10.4.2](https://github.com/josdejong/jsoneditor/tree/c7b52f59e5c1d710e6f36c6af48cfd4ad2e62507) by Jos de Jong is distributed under Apache-2.0; see its [LICENSE](js/lib/JSONEditor-LICENSE.txt) and [NOTICE](js/lib/JSONEditor-NOTICE.txt), together with the [third-party notices](js/lib/JSONEditor-THIRD-PARTY-NOTICES.txt) for its runtime dependencies and incorporated source code.

---

## 💖 Support / Sponsorship
• ⭐ Give a star — it means a lot to me!  
• 🐛 Report a bug or suggest a feature  
• 💖 If you’d like to support my work:  
👉 [GitHub Sponsors](https://github.com/sponsors/Azornes)
