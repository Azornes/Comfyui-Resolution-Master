# ComfyUI - azToolkit - Azornes 2025

import logging
from math import prod
from typing import NamedTuple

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


class LatentSpec(NamedTuple):
    channels: int
    downscale: int
    rank: int
    temporal: int
    default_dtype: bool
    model_family: str | None = None
    format_family: str | None = None


def resolve_auto_latent(model):
    if model is None:
        return LatentSpec(*latent_spec("latent_4x8"), 2, 1, False)

    # Role comes from the underlying native model, not its patchable format.
    from comfy import latent_formats as lf, model_base as mb, supported_models as sm

    native = getattr(model, "model", None)
    if type(native) in (mb.QwenImage, mb.Krea2):
        rank = 3
    elif (type(native) in (mb.SDXL, mb.SDXLRefiner, mb.SD3, mb.Flux, mb.Flux2,
                           mb.HiDream, mb.Lumina2, mb.QwenImage21)
          or (type(native) is mb.BaseModel
              and type(getattr(native, "model_config", None)) in (sm.SD15, sm.SD20))):
        rank = 2
    else:
        raise ValueError("Resolution Master: Auto latent does not support this native model role. "
                         "Select a compatible manual format or disconnect model.")

    try:
        fmt = model.get_model_object("latent_format")
        channels, downscale, dimensions, temporal = (
            getattr(fmt, key) for key in ("latent_channels", "spacial_downscale_ratio",
                                          "latent_dimensions", "temporal_downscale_ratio")
        )
    except Exception as error:
        raise ValueError("Resolution Master: Auto latent could not read the connected model's native latent format.") from error
    if any(type(value) is not int or value <= 0
           for value in (channels, downscale, dimensions, temporal)):
        raise ValueError("Resolution Master: Auto latent requires positive integer native format attributes.")
    image_formats = (lf.SD15, lf.SDXL, lf.SDXL_Playground_2_5, lf.SD3, lf.Flux, lf.Flux2, lf.QwenImage21)
    if not ((rank == dimensions == 2 and temporal == 1 and type(fmt) in image_formats)
            or (rank == dimensions == 3 and type(fmt) is lf.Wan21)):
        raise ValueError("Resolution Master: Auto latent received an unsupported native format or model role/rank combination.")
    # Report the native model configuration and the effective, patch-aware
    # format already accepted by this resolver. Do not resolve the model twice.
    config = getattr(native, "model_config", None)
    family = type(config).__name__ if config is not None else type(native).__name__
    return LatentSpec(channels, downscale, rank, temporal,
                      type(fmt) in (lf.Flux2, lf.QwenImage21), family, type(fmt).__name__)


def allocate_empty_latent(width, height, batch_size, spec, device):
    channels, downscale, rank, temporal, default_dtype = (
        spec.channels, spec.downscale, spec.rank, spec.temporal, spec.default_dtype
    )
    for name, value, minimum, maximum in (
        ("width", width, downscale, MAX_DIMENSION),
        ("height", height, downscale, MAX_DIMENSION),
        ("batch size", batch_size, 1, MAX_BATCH_SIZE),
    ):
        if isinstance(value, bool) or not isinstance(value, int) or not minimum <= value <= maximum:
            raise ValueError(f"Resolution Master: {name} must be an integer from {minimum} to {maximum}; got {value!r}.")

    shape = [batch_size, channels] + ([1] if rank == 3 else []) + [height // downscale, width // downscale]
    # The standard native node honors ComfyUI's intermediate dtype; native
    # Flux 2 uses the default torch dtype.
    dtype = (
        comfy.model_management.intermediate_dtype()
        if not default_dtype and hasattr(comfy.model_management, "intermediate_dtype")
        else torch.get_default_dtype()
    )
    required = prod(shape) * (torch.finfo(dtype).bits // 8)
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
        # This is a user-facing execution warning, not optional development logging.
        logging.getLogger(__name__).warning(
            "Resolution Master: latent dimensions are rounded down: requested %sx%s, represented %sx%s, divisor %s",
            width, height, width // downscale * downscale, height // downscale * downscale, downscale,
        )
    latent = {
        "samples": torch.zeros(shape, device=device, dtype=dtype),
        "downscale_ratio_spacial": downscale,
    }
    if rank == 3:
        latent["downscale_ratio_temporal"] = temporal
    return latent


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
                    options=["latent_4x8", "latent_128x16", "latent_auto"],
                    default="latent_4x8",
                    tooltip="Auto resolves the actual connected MODEL at execution (4x8 without MODEL). Manual formats retain their fixed geometry.",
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
                # The derived factor can exceed the editable manual multiplier limit.
                # ceil(32768 * 4/3) bounds the largest p-target at a 1px² base.
                io.Float.Input("rescale_value", default=1.0, step=0.001, min=0.0, max=43691.0, tooltip="Current Rescale Factor value shown by the interface."),
                io.Int.Input("batch_size", default=1, min=1, max=4096, tooltip="How many latent images to create in one batch."),
                io.Image.Input("input_image", optional=True, tooltip="Optional image used for auto-detecting width and height."),
                io.Boolean.Input("preserve_scaling_snap", default=False, optional=True, tooltip="Keep scaled dimensions divisible by the selected snap step. With Prioritize ratio, preserve exact proportions too."),
                io.Model.Input("model", optional=True, tooltip="Optional model: Auto resolves the effective native latent format at execution; manual modes check compatibility."),
            ],
            outputs=[
                io.Int.Output("width", tooltip="Final output width in pixels."),
                io.Int.Output("height", tooltip="Final output height in pixels."),
                io.Float.Output("rescale_factor", tooltip="Scale factor calculated from the selected scaling mode."),
                io.Int.Output("batch_size", tooltip="Number of latent images created in one batch."),
                io.Latent.Output("latent", tooltip="Empty latent created with the selected size, batch size, and latent type."),
            ],
            hidden=[io.Hidden.unique_id, io.Hidden.prompt],
            has_intermediate_output=True,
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
        if latent_type == "latent_auto":
            spec = resolve_auto_latent(model)
        else:
            channels, downscale = latent_spec(latent_type)
            cls.validate_connected_model(model, latent_type)
            spec = LatentSpec(channels, downscale, 2, 1, latent_type == "latent_128x16")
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

                # The new marker is an acknowledgment of a committed automatic
                # candidate, not an instruction to rerun the calculation.
                automated = (
                    auto_detect_source == "frontend-automated"
                    and all(type(value) is int and 0 < value <= MAX_DIMENSION
                            for value in (auto_detect_width, auto_detect_height))
                    and all(axis > 0 for axis in input_image.shape)
                )
                frontend_matches_tensor = (
                    (auto_detect_source == "frontend" or automated)
                    and safe_int(auto_detect_width) == detected_width
                    and safe_int(auto_detect_height) == detected_height
                )
                bound_automation = False
                if frontend_matches_tensor and automated and latent_type == "latent_auto":
                    # The execution values alone cannot distinguish a native
                    # dimension link from a literal committed candidate.
                    current = (prompt.get(str(unique_id)) or prompt.get(unique_id)) if isinstance(prompt, dict) else None
                    inputs = current.get("inputs", {}) if isinstance(current, dict) else {}
                    bound_automation = all(
                        type(inputs.get(name)) is int and inputs[name] == value
                        and type(value) is int and value > 0
                        for name, value in (("width", width), ("height", height))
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
                    # Preserve the legacy commit bounds and the existing clamp
                    # for actual automation changes. Unchanged Auto detection is
                    # an exact request: an incompatible model must reject it.
                    bound_automation = latent_type != "latent_auto" or (width, height) != detected_dimensions

                if bound_automation:
                    width = max(spec.downscale, min(MAX_DIMENSION, width))
                    height = max(spec.downscale, min(MAX_DIMENSION, height))
                if not frontend_matches_tensor:
                    log.info(
                        "Applied backend auto-detect fallback",
                        f"{previous_width}x{previous_height}",
                        "->",
                        f"{width}x{height}",
                    )

        # Native/linked invalid dimensions retain the allocator's explicit error.
        latent = allocate_empty_latent(width, height, batch_size, spec, device)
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
        # The native UI output is published only after the actual allocation
        # and calculation succeed. It changes neither the five result ports
        # nor the requested-pixel contract.
        ui = None
        if latent_type == "latent_auto":
            ui = {"resolution_master_latent": [{
                "connected": model is not None,
                "model_family": spec.model_family,
                "format_family": spec.format_family,
                "channels": spec.channels,
                "spatial": spec.downscale,
                "dimensions": spec.rank,
                "temporal": spec.temporal,
                "requested": [width, height],
                "represented": [
                    width // spec.downscale * spec.downscale,
                    height // spec.downscale * spec.downscale,
                ],
                "batch": batch_size,
            }]}
        return io.NodeOutput(width, height, rescale_factor, batch_size, latent, ui=ui)


register_calculation_routes()
