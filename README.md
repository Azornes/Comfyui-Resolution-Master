<h1 align="center">ResolutionMaster – Precise resolution and aspect ratio control for ComfyUI</h1>


<p align="center"><i>ResolutionMaster is a powerful ComfyUI custom node for precise resolution and aspect ratio control in AI image generation workflows. It provides an intuitive interface with advanced scaling options, preset management, native latent output, and unified resolution locks.</i></p>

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
- **Base pixel budget**: 0.1–30 MP with a fine-grained lower slider range and unified locks for width, height, aspect ratio and pixel budget.
- **Smart Rescaling**: Automatic calculation of rescale factors for upscaling workflows
- **Native latent grid**: Every base sizing operation resolves to the selected or effective native latent divisor.
- **Real-time Info Display**: Shows width, height, target ratio, actual megapixels, output multiplier and batch size
- **Visual Output Values**: Native WYSIWYG viewport with editable width, height and batch size

### 📐 Advanced Scaling Options
- **Manual Scale**: Direct multiplier control (ex. 2.0x)
- **Resolution Targeting**: Scale to standard resolutions (ex. 480p, 720p, 1080p, 2160p)
- **Megapixel Targeting**: Scale to specific megapixel counts (ex. 5 MP)
- **Live Output Preview**: Estimate downstream dimensions without changing the base size

### 🎨 Resolution presets

One searchable selector groups 16 common nominal resolutions under General, Display & Video, Social Media, Wallpapers and Photography. Custom groups and presets remain editable in Preset Manager. Groups organize entries; they do not select model policies.

Choose a preset by name, group or dimensions. Each entry displays its nominal size and megapixels. The resulting dimensions are aligned to the native latent grid and respect the current lock. A conflicting preset is rejected rather than silently unlocked. Hidden presets are excluded from selection and automatic Fit.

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
   - Enable the desired automatic actions in Automation (see [Automation](#automation)).
4. **Resize Image**: Connect Resolution Master's `width` and `height` outputs to a "Resize Image" node's width/height inputs.
5. **Connect Image**: Link the original image from "Load Image" to the "Resize Image" node's image input.
6. **Output**: The resized image will match your target specifications.

**Note**: Resolution Master doesn't process images directly—it calculates dimensions. Always connect it to a resizing node (like "Resize Image") for actual image transformation.

#### Example 2: Generation Workflow
For new image generation:
1. Connect a native `MODEL` output to Resolution Master's optional `model` input and select **Auto** in the latent selector. Connect Resolution Master's `latent` output to a compatible sampler's latent input; connect the same model to the sampler. For fixed legacy geometry, keep a manual latent type instead.
2. Set the requested resolution. Use the `width`/`height` outputs for other sizing nodes and `rescale_factor` for downstream upscaling if needed.
3. Optionally enable Auto-Detect to size the editor from a directly connected, supported source before execution. LoadImage and LoadImageOutput use their native file selection; LocalImageGallery uses its serialized selection and configured source folder. The server reads supported still-image geometry with Pillow, including EXIF orientation, without downloading the image solely for sizing. EmptyImage uses literal unlinked dimensions and LayerForge uses its actual output bounds. Unknown, linked/dynamic, ambiguous, unsupported or inaccessible sources wait for the real tensor at execution. Toggle detection off/on to retry or refresh a file replaced under the same name; silent replacements have no guaranteed live notification. Runtime tensor geometry remains authoritative, and execution never asynchronously overwrites the editor.

---

## 🎮 Understanding the Controls

The format-first workspace separates the requested aspect ratio, base pixel budget and downstream scaling factor. The workspace follows the native ComfyUI theme and retains the native ports. The three tabs share one stable content area; the aspect editor and footer are always visible.

### Compact workspace

New nodes open in **Compact** mode by default. Use **Compact** above the aspect editor to keep the shared visual workspace, all 25 aspect ratios, numeric MP target, nonlinear MP slider, four contextual locks and automation status/toggle. Both views use the same viewport and format catalogue. Width and height sit immediately outside the exact-aspect frame; scale and batch sit at the lower corners. The ratio, Swap and ratio lock are grouped above actual megapixels and the MP lock. Width and height have their own associated locks. When an extreme format cannot contain these controls, they move together outside its frame without distorting it. The only latent selector is above the viewport. **Expand** at the same position restores the previous tab and advanced controls. The view preference is saved with the workflow; changing it does not change calculation settings or native connections. Older Canvas Only workflows open in Compact mode. The status details button shows the full warning and automation status.

### Format editor and resolution locks

- Drag the handles or select an aspect ratio; hold Shift to snap to a standard aspect ratio. The frame is normalized and independent of pixel count.
- Swap exchanges width and height if the current lock and native grid allow it.
- Without a lock, an aspect edit preserves the long edge where feasible; an MP edit preserves the aspect. Numeric axis edits retain the other axis.
- Each contextual lock applies to every base sizing operation, including presets and automation.

| Active lock | Effect |
| --- | --- |
| Width | Keep width exact; height may change. |
| Height | Keep height exact; width may change. |
| Ratio | Preserve the requested aspect within the native grid's rounding tolerance. |
| MP | Preserve the requested pixel budget within the rounding tolerance. |
| All | Freeze both dimensions; batch size and downstream scaling remain editable. |

Click a lock to activate it or click it again to unlock. Clicking a second distinct lock freezes all four properties. From All, unlocking width leaves height locked, unlocking height leaves width locked, unlocking ratio leaves MP locked, and unlocking MP leaves ratio locked. Lock toggles themselves never resize the image.

### Resolution

- The base MP slider and numeric target cover 0.1–30 MP; half of the slider covers 0.1–4 MP. A ratio target allows at most 1.05× multiplicative shape deviation and a pixel-budget target at most 1.10× multiplicative area deviation. Incompatible requests retain the previous size.
- Width and height are positive multiples of the selected/effective native latent divisor, 8 or 16 for the manual choices. Nearest-grid rounding prefers the smaller value on a tie. Auto uses the actual native divisor at execution; the editor uses provisional 8 px when its current native execution receipt cannot establish the effective divisor.
- Select a grouped Resolution preset. Larger direct sizes or presets (including 8K) can exceed 30 MP without changing the slider limit. The slider's displayed position is capped, not the actual dimensions.
- The status details distinguish the current preview, target, grid and actual native result when available. No model-specific sizing policy is applied.

### Scaling and output factor

The **Output Scaling** tab configures the downstream `rescale_factor` independently of the current base dimensions. Select one of the three **Scaling method** radio options. Only the active mode's controls are shown; switching modes retains the other settings. The factor expresses scaling intent, not the ratio between the connected image and the current base size.

- **Factor**: direct multiplier (default slider range 0.1–4.0); enter a custom numeric value by clicking the value.
- **Megapixels**: factor from the requested pixel count (default slider range 0.1–30 MP); click the value to enter a custom target.
- **Preset**: factor from the area of a 16:9 image of the selected height, not a short-edge target. A square image targeting 1080p equivalent therefore estimates 1440×1440. The selector supports custom p-values; **Set via factor** converts a multiplier into an equivalent p-value.

**Output resolution** estimates the rounded dimensions from the current base size and calculated **Output factor**, without applying the base-resolution grid or locks to the downstream estimate. A zero factor has no positive theoretical resolution. Both estimates use the editor's current base size. Native execution can resolve different dimensions (for example during Auto latent automation or backend detection) and recalculates the factor from that final base size. Downstream nodes may also round or constrain dimensions differently. The displayed derived factor is rounded; hover it for the full editor value. Custom Factor and Megapixels values retain their entered precision. The viewport's Scale metric always shows the active mode (Factor, MP or Preset) alongside the factor, in Compact and Expanded. Expanding or collapsing does not change the active mode or its saved settings.

For example, with automatic resizing and other automatic rules disabled, detecting a 512×512 image with Preset set to 1080p equivalent gives a factor of about 2.81×. A 1024×1024 image gives about 1.41×. The preset target stays unchanged; the factor is recalculated from the new base size. Factor mode retains its selected multiplier when the base changes.

To change the base dimensions using any selected mode, use **Resize the current size using the selected scaling mode now.** in Automation.

### Automation

Enable **Detect connected image** to observe supported connected sources. The detected-size control applies available source dimensions through the same resolution grid and locks.

The two **Run now** actions start from the current base dimensions. Their **Automatic** checkboxes apply to newly detected sizes in this order:

1. **Fit the current size to the closest preset now.** — search visible presets across all groups, including flipped orientations; consider only feasible candidates.
2. **Resize the current size using the selected scaling mode now.** — apply the active Factor, Megapixels or Preset scaling method through the same sizing rules.

Automatic operations commit one final size. Incompatible optional steps are skipped with a status message; an incompatible manual action is rejected. All-locked valid geometry is a no-op. The output factor is always recalculated from the final size, independently of base locks.

---

## 🔧 Node Properties Configuration

The sizing intent is saved in the native `resolution_intent` input, with width and height retained as native preview values. Use the viewport controls to edit sizes and locks. `canvas_dots` controls the normalized editor dots.

### Migrating old workflows

The old Base Alignment, Model Profiles, model rules, Smart Fit, manual Snap and scaling-priority flags are retired. Only the effective native latent divisor governs the pixel grid. The existing dimensions and custom preset data are retained as intent and data; old model-named custom groups remain ordinary organizational groups. Built-in model-specific presets are replaced by the common catalogue.

An old explicit MP lock becomes the universal MP lock; an old numeric ratio lock becomes the universal ratio lock. If both were enabled, MP takes precedence without freezing the resolution. Automation-only Prioritize Ratio does not create a global lock. A migration notice indicates the changed semantics. Older literal API prompts without sizing intent are accepted through the same native resolution contract; retired policy inputs have no effect.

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

In the Resolution tab, choose a visible preset from the grouped searchable selector. Open Manage presets from the selector or workspace menu. Nominal preset dimensions remain unchanged in storage; adjusted output sizes are indicated separately.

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
- **Hide Built-in Presets**: Click 🗑️ on built-in presets to hide them; they remain available in Preset Manager and exports, but are excluded from selectors and Auto-Fit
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
  - `latent_4x8`: `[batch_size, 4, height/8, width/8]` for SD/SDXL-style latents
  - `latent_128x16`: `[batch_size, 128, height/16, width/16]` for Flux.2-style latents
  - Connect to a compatible KSampler or other rank-aware sampling nodes
  - `latent_auto`: resolves the connected native MODEL's effective latent format at execution, including active format patches. Without MODEL it produces standard 4x8 (downstream compatibility is unverified). Unknown or unsupported connected model roles/formats are rejected; the historical manual default is unchanged. The workspace latent selector distinguishes configuration, pending evaluation, missing MODEL, failed/stale runs and a successfully evaluated format. Its tooltip reports the actual native model and effective format, spatial/temporal properties and requested/represented dimensions. Success is based on actual post-allocation metadata from the matching native job, never a loader name or editor preset. The receipt is evaluated after native job completion; a later downstream failure does not undo a successfully emitted latent result. A changed native ResolutionMaster prompt or upstream dependency, replaced workflow or disconnected execution stream invalidates the receipt; equivalent presentation-only edits and unrelated downstream changes retain it after native prompt comparison. Feedback is transient and is not saved into workflows. Native API execution outputs remain unchanged.
  - An acknowledged source and the latest sizing intent preserve the nominal request through native execution. A changed tensor source uses the actual source geometry and the same automation rules. Explicit edits replace the sizing intent; native links are exact external constraints. An unchanged native numeric confirmation without a supported change notification remains a no-op.
  - Auto supports native SD1.x/SD2.x, SDXL (including Refiner and Playground), SD3, Flux, Flux.2, HiDream, Lumina2/Z-Image and QwenImage21 image contracts, and native QwenImage/Krea 2 single-frame latents (`[B,C,1,H//D,W//D]`), subject to the supported effective native format. Rank-aware consumers are required; native LatentComposite is incompatible with nonzero spatial offsets for rank-3 latents. Video/audio/3D and unknown model roles are rejected.
  - Width and height outputs, latent represented geometry and the derived output factor describe the same resolved base dimensions. The effective native grid resolves the original sizing request (not a re-rounded preview). Incompatible fixed or linked dimensions fail before allocation; the editor does not silently unlock. Allocation checks actual tensor shape and estimated bytes against resource limits; free memory is a snapshot, not an inference guarantee. Compatibility with arbitrary model patches, consumers or full inference is not guaranteed.
  - Replaces a separate empty latent node for supported workflows.

Width, height, output multiplier and batch size are shown directly in the visual workspace.

For mode selection, previews, constraints and examples of downstream scaling intent, see [Scaling and output factor](#scaling-and-output-factor).

---

## Examples

### Example 1: Native grid normalization

Full HD has nominal dimensions 1920×1080. With the 16 px manual latent grid, the resulting size is 1920×1072 (ties lower). The preset still retains its nominal dimensions.

### Example 2: Fixed width

Set width to 1024, lock width, then choose a 3:2 aspect ratio. Height adjusts to a feasible native-grid value while width remains exact. A preset requiring a different width is rejected.

### Example 3: Output scaling

Select 4K UHD or another base preset, configure a downstream scaling factor, then connect `rescale_factor` to an external upscaling node. To change the base dimensions themselves, use Resize in Automation instead.

---

## Known Issues / Compatibility

#### Conflict with comfyui-mixlab-nodes

Older canvas-based releases had a reported conflict with mixlab's `onDrawForeground` override. The current Resolution Master workspace is a native DOM widget, not the former canvas renderer. The current regression suite does not include mixlab; do not assume the historical patch is required or sufficient. If the workspace is blank, test with the conflicting extension disabled and report the exact versions and browser errors. See the [original compatibility discussion](https://github.com/Smirnov75/ComfyUI-mxToolkit/issues/28#issuecomment-2603091317) for historical context.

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
- **CI and integration.** Draft PR regression jobs are skipped and the lightweight merge-gate deliberately fails. Once implementation, appropriate verification and review are complete, mark the PR Ready autonomously to run the formal checks. Ready/reopen/commit checks classify the entire merge-candidate diff: only known non-executable documentation/metadata changes use scope and gate alone. All other changes, including mixed or unknown paths, run the complete single-container Linux regression suite (Python, JavaScript, Chromium DPR1 and real Classic/Vue ComfyUI integration). The image is pinned by digest; see [image lifecycle](ci/image/README.md) for reviewed updates. Follow the actual workflow selection. A Ready label is not acceptance: verify the current candidate, required job results, relevant logs and necessary artifacts. Fix failures and renew affected review/evidence within scope. When main advances, synchronize safely and revalidate the changed candidate; retarget in draft. Title/body edits do not trigger CI. Immediately before explicitly authorized merge, verify current base/HEAD, tested merge candidate/tree and successful current merge-gate with required selected jobs successful; never substitute stale, skipped-required, cancelled or pending results. Verify integrated main afterward. Main branch protection should require PR, current branch and GitHub Actions merge-gate with no bypass; enforce these checks even if protection is unavailable. Do not change administration without authorization.
- **Evidence and handoff.** Keep one active plan with goal, necessary architecture decisions, preservation contracts, milestones and acceptance criteria. Record only material decisions, relevant revision/run links, actual coverage, open findings and limits in the PR; Git history and CI artifacts suffice. No parallel plans, permanent progress ledgers, routine phase-by-phase handoffs or fictitious completion. Continue authorized work across ordinary boundaries; present a compact result and only the next necessary owner action at actual technical acceptance or a real blocker. Remove the completed plan and obsolete development artifacts without archiving, while preserving required tests and current product documentation. A final merge remains expressly owner-controlled.
- Ordinary pushes to main do not duplicate regression tests. Run **Resolution Master regression checks** manually when full-suite evidence is needed; its result is named `manual-regression-result` and cannot substitute for the PR gate. Release and registry publishing remain separate. The upstream registry, statistics and sponsorship badges refer to the original Azornes project; this fork does not maintain independent clone/download statistics.
- Keep one authoritative description of each current contract. Remove obsolete code, assets, tests and docs with their exclusive consumers; verify dynamic and serialized consumers before deletion. Comments should explain constraints, units, lifecycle, concurrency, security, and non-obvious host behavior rather than restating the code. Keep attribution and required compatibility paths. For bundled software, check copied and embedded sources as well as package dependencies.
- The first-party interface uses native DOM/CSS and monochrome semantic glyphs, with deliberate vector exceptions in [semantic_glyphs.js](js/utils/semantic_glyphs.js). Preserve host rendering, focus, accessibility, theme and zoom; vendor JSONEditor rendering is a separate boundary. Test current product outcomes proportionately at the lowest sufficient level, exercising actual host boundaries where necessary.

---

## 📜 License

The first-party project is licensed under the [MIT License](LICENSE). The bundled [JSONEditor 10.4.2](https://github.com/josdejong/jsoneditor/tree/c7b52f59e5c1d710e6f36c6af48cfd4ad2e62507) by Jos de Jong is distributed under Apache-2.0; see its [LICENSE](js/lib/JSONEditor-LICENSE.txt) and [NOTICE](js/lib/JSONEditor-NOTICE.txt), together with the [third-party notices](js/lib/JSONEditor-THIRD-PARTY-NOTICES.txt) for its runtime dependencies and incorporated source code. The bundled JavaScript has a local tree-lifecycle correction; its exact upstream bundle and reproducible transformation are recorded in the [NOTICE](js/lib/JSONEditor-NOTICE.txt).

---

## 💖 Support / Sponsorship
• ⭐ Give a star — it means a lot to me!  
• 🐛 Report a bug or suggest a feature  
• 💖 If you’d like to support my work:  
👉 [GitHub Sponsors](https://github.com/sponsors/Azornes)
