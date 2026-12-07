# ComfyUI - azToolkit - Azornes 2025

import torch
import comfy.model_management
from comfy_api.latest import io

try:
    from .core.auto_detect import (
        apply_backend_auto_detect_fallback,
        calculate_rescale_factor,
        safe_int,
    )
    from .core.calculation_api import register_calculation_routes
    from .core.log_system import create_module_logger
except ImportError:
    from core.auto_detect import (
        apply_backend_auto_detect_fallback,
        calculate_rescale_factor,
        safe_int,
    )
    from core.calculation_api import register_calculation_routes
    from core.log_system import create_module_logger


log = create_module_logger(__name__)

# Match ComfyUI's native empty-latent nodes, without changing the integer
# width/height output contract of existing ResolutionMaster workflows.
LATENT_FORMATS = {
    "latent_4x8": (4, 8),
    "latent_128x16": (128, 16),
}
MAX_DIMENSION = 32768
MAX_BATCH_SIZE = 4096


def latent_spec(latent_type):
    try:
        return LATENT_FORMATS[latent_type]
    except KeyError:
        raise ValueError(f"Resolution Master: unknown latent format {latent_type!r}.") from None


def allocate_empty_latent(width, height, batch_size, latent_type, device):
    channels, downscale = latent_spec(latent_type)
    for name, value, minimum, maximum in (
        ("width", width, downscale, MAX_DIMENSION),
        ("height", height, downscale, MAX_DIMENSION),
        ("batch size", batch_size, 1, MAX_BATCH_SIZE),
    ):
        if isinstance(value, bool) or not isinstance(value, int) or not minimum <= value <= maximum:
            raise ValueError(f"Resolution Master: {name} must be an integer from {minimum} to {maximum}; got {value!r}.")

    shape = [batch_size, channels, height // downscale, width // downscale]
    # The standard native node honors ComfyUI's intermediate dtype; native
    # Flux 2 uses the default torch dtype.
    dtype = (
        comfy.model_management.intermediate_dtype()
        if latent_type == "latent_4x8" and hasattr(comfy.model_management, "intermediate_dtype")
        else torch.get_default_dtype()
    )
    required = shape[0] * shape[1] * shape[2] * shape[3] * (torch.finfo(dtype).bits // 8)
    available = None
    get_free_memory = getattr(comfy.model_management, "get_free_memory", None)
    if callable(get_free_memory):
        try:
            available = get_free_memory(device)
        except Exception as error:
            log.debug("Could not estimate free intermediate-device memory", str(error))
    if isinstance(available, (int, float)) and available > 0 and required > available:
        raise ValueError(
            f"Resolution Master: empty latent requires {required / 2**20:.1f} MiB but "
            f"only {available / 2**20:.1f} MiB is currently available on {device}. "
            "Reduce resolution or batch size."
        )

    if width % downscale or height % downscale:
        log.warning("Latent dimensions are rounded down by the selected format",
                    width, height, downscale)
    return {
        "samples": torch.zeros(shape, device=device, dtype=dtype),
        "downscale_ratio_spacial": downscale,
    }


class ResolutionMaster(io.ComfyNode):
    @classmethod
    def define_schema(cls) -> io.Schema:
        return io.Schema(
            node_id="ResolutionMaster",
            display_name="Resolution Master",
            category="utils/azToolkit",
            description="Interactive resolution, scaling, preset, and latent-size helper with optional input-image auto-detection.",
            inputs=[
                io.Combo.Input(
                    "mode",
                    options=["Manual", "Manual Sliders", "Common Resolutions", "Aspect Ratios"],
                    tooltip="Choose how to control the output size. Manual mode uses the Resolution Master canvas.",
                ),
                io.Combo.Input(
                    "latent_type",
                    options=["latent_4x8", "latent_128x16"],
                    default="latent_4x8",
                    tooltip="Choose the latent type. Use 4x8 for most models, or 128x16 for Flux.2.",
                ),
                io.Int.Input("width", default=512, min=0, max=32768, step=64, tooltip="Final output width in pixels."),
                io.Int.Input("height", default=512, min=0, max=32768, step=64, tooltip="Final output height in pixels."),
                io.Boolean.Input("auto_detect", default=False, label_on="Auto-detect from input", label_off="Manual", tooltip="Detect the size from the connected input image."),
                io.String.Input("auto_detect_source", default="backend", tooltip="Technical setting used by the Resolution Master interface."),
                io.Int.Input("auto_detect_width", default=0, min=0, max=32768, tooltip="Detected input width used by auto-detect."),
                io.Int.Input("auto_detect_height", default=0, min=0, max=32768, tooltip="Detected input height used by auto-detect."),
                io.Boolean.Input("auto_fit_on_change", default=False, tooltip="When a new image is detected, fit it to the closest preset automatically."),
                io.Boolean.Input("auto_resize_on_change", default=False, tooltip="When a new image is detected, resize it automatically using the selected scaling mode."),
                io.Boolean.Input("auto_snap_on_change", default=False, tooltip="When a new image is detected, round its size to the selected snap step."),
                io.Boolean.Input("smart_fit", default=False, tooltip="Fit to the closest preset aspect ratio while keeping the size close to the current resolution."),
                io.Boolean.Input("use_custom_calc", default=False, tooltip="When a new image is detected, apply the selected model or category size rules automatically."),
                io.Boolean.Input("preserve_scaling_ratio", default=False, tooltip="Keep the image proportions while scaling."),
                io.String.Input("selected_category", default="", tooltip="Selected preset category."),
                io.Int.Input("snap_value", default=64, min=1, max=32768, tooltip="Snap step used when rounding width and height."),
                io.Float.Input("upscale_value", default=1.0, min=0.0, max=100.0, tooltip="Manual scale multiplier."),
                io.Int.Input("target_resolution", default=1080, min=1, max=32768, tooltip="Target p-resolution used for scaling."),
                io.Float.Input("target_megapixels", default=2.0, min=0.0, max=1000.0, tooltip="Target megapixels used for scaling."),
                io.String.Input("auto_detect_presets_json", default="{}", tooltip="Technical preset data used by auto-detect."),
                io.String.Input("rescale_mode", default="resolution", tooltip="Scaling mode used for the Rescale Factor output."),
                io.Float.Input("rescale_value", default=1.0, step=0.001, min=0.0, max=100.0, tooltip="Current Rescale Factor value shown by the interface."),
                io.Int.Input("batch_size", default=1, min=1, max=4096, tooltip="How many latent images to create in one batch."),
                io.Image.Input("input_image", optional=True, tooltip="Optional image used for auto-detecting width and height."),
                io.Boolean.Input("preserve_scaling_snap", default=False, optional=True, tooltip="Keep scaled dimensions divisible by the selected snap step. With Prioritize ratio, preserve exact proportions too."),
                io.Model.Input("model", optional=True, tooltip="Optional model for checking that the selected latent format matches its declared channels and spatial downscale ratio."),
            ],
            outputs=[
                io.Int.Output("width", tooltip="Final output width in pixels."),
                io.Int.Output("height", tooltip="Final output height in pixels."),
                io.Float.Output("rescale_factor", tooltip="Scale factor calculated from the selected scaling mode."),
                io.Int.Output("batch_size", tooltip="Number of latent images created in one batch."),
                io.Latent.Output("latent", tooltip="Empty latent created with the selected size, batch size, and latent type."),
            ],
            hidden=[io.Hidden.unique_id, io.Hidden.prompt],
        )

    @staticmethod
    def detect_image_dimensions(input_image):
        if input_image.dim() == 4:  # [batch, height, width, channels]
            return int(input_image.shape[2]), int(input_image.shape[1])
        if input_image.dim() == 3:  # [height, width, channels]
            return int(input_image.shape[1]), int(input_image.shape[0])
        log.warning("Unsupported input image tensor dimensions", input_image.dim())
        return None

    @staticmethod
    def _is_empty_local_image_gallery_selection(value):
        return str(value or "").strip().lower() in ("", "none", "null", "undefined")

    @staticmethod
    def image_prompt_source(prompt, unique_id):
        if not isinstance(prompt, dict) or unique_id is None:
            return None
        current_node = prompt.get(str(unique_id)) or prompt.get(unique_id)
        input_link = current_node.get("inputs", {}).get("input_image") if isinstance(current_node, dict) else None
        if not isinstance(input_link, (list, tuple)) or not input_link:
            return None
        source = prompt.get(str(input_link[0])) or prompt.get(input_link[0])
        return source if isinstance(source, dict) else None

    @classmethod
    def is_empty_local_image_gallery_input(cls, prompt, unique_id):
        source = cls.image_prompt_source(prompt, unique_id)
        return bool(source and source.get("class_type") == "LocalImageGallery" and
                    cls._is_empty_local_image_gallery_selection(source.get("inputs", {}).get("selected_image", "")))

    @staticmethod
    def validate_connected_model(model, latent_type):
        if model is None:
            return
        getter = getattr(model, "get_model_object", None)
        fmt = getter("latent_format") if callable(getter) else getattr(getattr(model, "model", model), "latent_format", None)
        if fmt is None:
            return
        channels = getattr(fmt, "latent_channels", None)
        downscale = getattr(fmt, "spacial_downscale_ratio", getattr(fmt, "spatial_downscale_ratio", None))
        selected = latent_spec(latent_type)
        if isinstance(channels, int) and channels != selected[0]:
            raise ValueError(f"Resolution Master: connected model declares {channels} latent channels; selected format has {selected[0]}. Select a compatible latent format or disconnect model.")
        if isinstance(downscale, int) and downscale != selected[1]:
            raise ValueError(f"Resolution Master: connected model declares spatial downscale {downscale}; selected format uses {selected[1]}. Select a compatible latent format or disconnect model.")

    @classmethod
    def execute(
        cls,
        mode,
        latent_type,
        width,
        height,
        auto_detect,
        auto_detect_source,
        auto_detect_width,
        auto_detect_height,
        auto_fit_on_change,
        auto_resize_on_change,
        auto_snap_on_change,
        smart_fit,
        use_custom_calc,
        preserve_scaling_ratio,
        selected_category,
        snap_value,
        upscale_value,
        target_resolution,
        target_megapixels,
        auto_detect_presets_json,
        rescale_mode,
        rescale_value,
        batch_size=1,
        input_image=None,
        preserve_scaling_snap=False,
        model=None,
    ) -> io.NodeOutput:
        unique_id = cls.hidden.unique_id
        prompt = cls.hidden.prompt
        cls.validate_connected_model(model, latent_type)
        device = comfy.model_management.intermediate_device()

        log.debug(
            "Executing",
            "device=",
            device,
            "mode=",
            mode,
            "latent_type=",
            latent_type,
            "width=",
            width,
            "height=",
            height,
            "auto_detect=",
            auto_detect,
        )

        detected_dimensions = None
        # A queued prompt describes the execution, not the editor's last sample.
        # Keep the legacy empty marker only when the prompt source is unresolved.
        frontend_source_empty = (auto_detect_source == "frontend-empty"
                                 and cls.image_prompt_source(prompt, unique_id) is None)
        local_image_gallery_empty = cls.is_empty_local_image_gallery_input(prompt, unique_id)

        if auto_detect and (frontend_source_empty or local_image_gallery_empty):
            log.debug(
                "Skipping backend auto-detect fallback because frontend source has no active selection",
                "frontend_source_empty=",
                frontend_source_empty,
                "local_image_gallery_empty=",
                local_image_gallery_empty,
            )
        elif auto_detect and input_image is not None:
            detected_dimensions = cls.detect_image_dimensions(input_image)
            if detected_dimensions is not None:
                detected_width, detected_height = detected_dimensions
                log.debug(
                    "Detected input dimensions",
                    detected_width,
                    "x",
                    detected_height,
                    "unique_id=",
                    unique_id,
                )

                frontend_matches_tensor = (
                    auto_detect_source == "frontend"
                    and safe_int(auto_detect_width) == detected_width
                    and safe_int(auto_detect_height) == detected_height
                )

                if not frontend_matches_tensor:
                    previous_width, previous_height = width, height
                    width, height = apply_backend_auto_detect_fallback(
                        detected_width,
                        detected_height,
                        auto_fit_on_change,
                        auto_resize_on_change,
                        auto_snap_on_change,
                        smart_fit,
                        use_custom_calc,
                        preserve_scaling_ratio,
                        selected_category,
                        snap_value,
                        upscale_value,
                        target_resolution,
                        target_megapixels,
                        rescale_mode,
                        auto_detect_presets_json,
                        preserve_scaling_snap=preserve_scaling_snap,
                    )
                    # Match the frontend dimension commit; direct native/linked
                    # dimensions still use the allocator's explicit validation.
                    _, downscale = latent_spec(latent_type)
                    width = max(downscale, min(MAX_DIMENSION, width))
                    height = max(downscale, min(MAX_DIMENSION, height))
                    log.info(
                        "Applied backend auto-detect fallback",
                        f"{previous_width}x{previous_height}",
                        "->",
                        f"{width}x{height}",
                    )

        # Native/linked invalid dimensions retain the allocator's explicit error.
        latent = allocate_empty_latent(width, height, batch_size, latent_type, device)
        rescale_factor = calculate_rescale_factor(
            width,
            height,
            rescale_mode,
            upscale_value,
            target_resolution,
            target_megapixels,
        )

        log.debug(
            "Returning result",
            "width=",
            width,
            "height=",
            height,
            "rescale_factor=",
            rescale_factor,
            "batch_size=",
            batch_size,
        )
        ui = None
        if detected_dimensions is not None:
            ui = {"resolution_master_dimensions": [{
                "input_width": detected_dimensions[0], "input_height": detected_dimensions[1],
                "output_width": width, "output_height": height,
            }]}
        return io.NodeOutput(width, height, rescale_factor, batch_size, latent, ui=ui)


register_calculation_routes()
