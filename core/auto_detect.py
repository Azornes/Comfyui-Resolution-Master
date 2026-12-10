import json
import math
import re

from .log_system import create_module_logger


log = create_module_logger(__name__)


ASPECT_RATIO_TOLERANCE = 0.01
def safe_int(value, default=0):
    if isinstance(value, bool):
        return default
    try:
        return int(value)
    except (TypeError, ValueError, OverflowError):
        return default


def safe_float(value, default=0.0):
    if isinstance(value, bool) or (isinstance(value, str) and not re.fullmatch(r'[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:e[+-]?[0-9]+)?', value.strip(), re.IGNORECASE)):
        return default
    try:
        number = float(value)
        return number if math.isfinite(number) else default
    except (TypeError, ValueError, OverflowError):
        return default


# JSON numbers must be losslessly representable by the frontend. This is
# independent of the smaller native latent bounds applied at commit time.
MAX_SAFE_DIMENSION = 2**53 - 1
SCALING_LIMITS = {"upscale_value": (1.0, 100, False),
                  "target_resolution": (1080, 32768, True), "target_megapixels": (2.0, 1000, False)}


def round_half_up(value):
    lower = math.floor(value)
    return lower + (value - lower >= 0.5)


def normalize_calculation_dimension(value, default=1):
    # Reject exact Python integers before conversion can lose their magnitude.
    if isinstance(value, int) and not isinstance(value, bool) and abs(value) > MAX_SAFE_DIMENSION:
        raise ValueError("Calculation dimensions exceed the supported integer range")
    dimension = round_half_up(safe_float(value, default))
    if abs(dimension) > MAX_SAFE_DIMENSION:
        raise ValueError("Calculation dimensions exceed the supported integer range")
    return max(1, dimension)


def normalize_scaling_setting(key, value):
    default, maximum, integer = SCALING_LIMITS[key]
    number = min(maximum, safe_float(value, default))
    if integer:
        return round_half_up(max(1, number or default))
    return max(0.0, number)


def positive_dimensions(width, height):
    if any(isinstance(value, bool) or not isinstance(value, int) or abs(value) > MAX_SAFE_DIMENSION for value in (width, height)):
        raise ValueError("Calculation dimensions exceed the supported integer range")
    return max(1, width), max(1, height)


def calculate_rescale_factor(width, height, rescale_mode, upscale_value, target_resolution, target_megapixels):
    width, height = positive_dimensions(width, height)
    current_pixels = width * height
    if rescale_mode == "manual":
        return normalize_scaling_setting("upscale_value", upscale_value)
    if rescale_mode == "megapixels":
        target_pixels = normalize_scaling_setting("target_megapixels", target_megapixels) * 1000000
    else:
        target_resolution = normalize_scaling_setting("target_resolution", target_resolution)
        target_pixels = (target_resolution * (16 / 9)) * target_resolution
    return math.sqrt(target_pixels / current_pixels)


def calculate_target_resolution_from_scale(width, height, scale_value):
    width, height = positive_dimensions(width, height)
    if isinstance(scale_value, int) and not isinstance(scale_value, bool) and scale_value > MAX_SAFE_DIMENSION:
        raise ValueError("Target resolution exceeds 32768")
    scale = max(0.0, safe_float(scale_value, 1.0))
    # Reject an unrepresentable target before squaring a potentially huge scale.
    if scale > 32768.5 / math.sqrt(width * height / (16 / 9)):
        raise ValueError("Target resolution exceeds 32768")
    target_pixels = width * height * scale * scale
    target = max(1, round(math.sqrt(target_pixels / (16 / 9))))
    if target > 32768:
        raise ValueError("Target resolution exceeds 32768")
    return target


def calculate_automation(action, current, divisor, lock="none", target=None, linked=None,
                         detected=None, fit=False, resize=False, presets=(),
                         rescale_mode="resolution", upscale_value=1.0,
                         target_resolution=1080, target_megapixels=2.0):
    """Choose feasible operations once; replay nominal intent on the effective grid.

    The existing calculation endpoint and native tensor fallback share this
    function. Fit searches visible entries across all groups, without policy.
    """
    from .resolution_math import resolve_size, valid_dimension

    if action not in ("auto_detect", "auto_fit", "auto_resize"):
        raise ValueError(f"Unsupported automation action: {action}")
    automatic = action == "auto_detect"
    if not isinstance(current, (list, tuple)) or len(current) != 2 or not all(map(valid_dimension, current)):
        raise ValueError("Invalid automation base dimensions")
    linked = linked or {}
    replay = {"kind": "automation", "base": list(current), "automatic": automatic, "steps": []}
    skipped = []
    selected = None

    def project(steps):
        return resolve_size(current, divisor, {**replay, "steps": steps}, lock, target, linked)

    pair = project([])
    nominal = current
    if lock == "all":
        if pair is None:
            raise ValueError("Locked dimensions conflict with the effective latent grid")
    else:
        if automatic and detected is not None:
            step = {"kind": "detect", "width": detected[0], "height": detected[1]}
            candidate = resolve_size(pair or current, divisor, step, lock, target, linked)
            if candidate is None:
                skipped.append("Detect")
            else:
                replay["steps"].append(step)
                pair = candidate
                nominal = detected
        if pair is None:
            raise ValueError("Current dimensions conflict with resolution lock or effective latent grid")
        if action == "auto_fit" or automatic and fit:
            candidates = []
            for index, preset in enumerate(presets):
                if not isinstance(preset, dict) or preset.get("isHidden"):
                    continue
                w, h = preset.get("width"), preset.get("height")
                if not valid_dimension(w) or not valid_dimension(h):
                    continue
                for flip, (pw, ph) in enumerate(((w, h), (h, w))):
                    step = {"kind": "preset", "width": pw, "height": ph}
                    result = resolve_size(pair, divisor, step, lock, target, linked)
                    if result is None:
                        continue
                    rw, rh = result
                    diff = abs(pair[0] / pair[1] - rw / rh)
                    area_diff = abs(math.log((rw * rh) / (pair[0] * pair[1])))
                    candidates.append((diff, area_diff, flip, index, step, result, preset))
            if candidates:
                minimum = min(c[0] for c in candidates)
                _, _, flip, _, step, pair, preset = min(
                    (c for c in candidates if c[0] <= minimum + ASPECT_RATIO_TOLERANCE),
                    key=lambda c: (c[1], c[0], c[2], c[3]),
                )
                replay["steps"].append(step)
                nominal = (step["width"], step["height"])
                if not flip:
                    selected = [preset.get("group"), preset.get("name")]
            elif automatic:
                skipped.append("Fit")
            else:
                raise ValueError("No visible preset satisfies the resolution lock and native grid")
        if action == "auto_resize" or automatic and resize:
            if rescale_mode == "manual":
                step = {"kind": "resize", "factor": normalize_scaling_setting("upscale_value", upscale_value)}
            elif rescale_mode == "megapixels":
                step = {"kind": "resize", "area": normalize_scaling_setting("target_megapixels", target_megapixels) * 1_000_000}
            else:
                p = normalize_scaling_setting("target_resolution", target_resolution)
                step = {"kind": "resize", "area": p * p * (16 / 9)}
            # Scale the nominal request of the last feasible operation, not
            # its rounded grid realization. Exact external/locked axes retain
            # their actual authority. Freeze this request for native replay.
            origin = (pair[0] if lock == "width" or "width" in linked else nominal[0],
                      pair[1] if lock == "height" or "height" in linked else nominal[1])
            scale = step.get("factor")
            if "area" in step:
                scale = math.sqrt(step["area"] / (origin[0] * origin[1]))
            step.update(width=origin[0] * scale, height=origin[1] * scale)
            candidate = resolve_size(pair, divisor, step, lock, target, linked)
            if candidate is None:
                if not automatic:
                    raise ValueError("Resize conflicts with the resolution lock or native grid")
                skipped.append("Resize")
            else:
                replay["steps"].append(step)
                if candidate != pair:
                    selected = None
                pair = candidate
    # Guard the transport contract itself before publishing any result.
    if project(replay["steps"]) != pair:
        raise ValueError("Automation replay does not reproduce its committed geometry")
    return {"width": pair[0], "height": pair[1], "resolution_action": replay,
            "selected_preset_identity": selected, "skipped": skipped,
            "rescale_factor": calculate_rescale_factor(*pair, rescale_mode, upscale_value,
                                                       target_resolution, target_megapixels)}


def visible_presets(presets_json):
    try:
        value = json.loads(presets_json or "[]")
    except (TypeError, ValueError):
        return []
    if isinstance(value, list):
        return value
    if isinstance(value, dict):
        # Old native literal prompts may carry a flat catalogue or versioned
        # envelope. Retired model policy is deliberately never read.
        entries = value.get("__resolutionMasterPresets", value)
        if isinstance(entries, dict):
            return [{**preset, "name": name, "group": ""} for name, preset in entries.items()
                    if isinstance(preset, dict)]
    return []


def resolve_detected_automation(width, height, divisor, intent_json, linked, detected,
                                fit, resize, presets_json, rescale_mode, upscale_value,
                                target_resolution, target_megapixels):
    from .resolution_math import resolve_native_size
    # Actual tensor dimensions supersede a stale source acknowledgment;
    # if detection cannot satisfy a lock, resolve the previously valid intent.
    base = resolve_native_size(width, height, divisor, intent_json, linked, detected)
    intent = json.loads(intent_json) if intent_json else {}
    result = calculate_automation("auto_detect", base, divisor,
                                  intent.get("lock", "none"), intent.get("target"), linked,
                                  detected=detected, fit=fit, resize=resize, presets=visible_presets(presets_json),
                                  rescale_mode=rescale_mode, upscale_value=upscale_value,
                                  target_resolution=target_resolution, target_megapixels=target_megapixels)
    if result["skipped"]:
        log.info("Skipped incompatible automatic operations", result["skipped"])
    return result["width"], result["height"]
