import json
import math
import re

from .log_system import create_module_logger


log = create_module_logger(__name__)


ASPECT_RATIO_TOLERANCE = 0.01
CALCULATION_CONFIG_VERSION = 1
CALCULATION_CONFIG_VERSION_KEY = "__resolutionMasterConfigVersion"
CALCULATION_PROFILE_KEY = "__resolutionMasterProfile"
CALCULATION_PRESETS_KEY = "__resolutionMasterPresets"


LEGACY_MODEL_PROFILES = {
    "Standard": {"strategy": "closest_aspect"},
    "SDXL": {"strategy": "closest_preset"},
    "Flux": {
        "strategy": "flux_like",
        "options": {
            "max_megapixels": 4.0,
            "max_dimension": 2560,
            "min_dimension": 320,
            "multiple": 32,
        },
    },
    "Flux.2": {
        "strategy": "flux_like",
        "options": {
            "max_megapixels": 6.0,
            "max_dimension": 3840,
            "min_dimension": 320,
            "multiple": 16,
        },
    },
    "WAN": {
        "strategy": "wan_pixel_range",
        "options": {"min_pixels": 182080, "max_pixels": 1195560, "multiple": 16},
    },
    "HiDream Dev": {"strategy": "closest_preset"},
    "Qwen-Image": {
        "strategy": "pixel_range",
        "options": {"min_pixels": 589824, "max_pixels": 4194304},
    },
    "ZImageTurbo": {"strategy": "closest_preset"},
    "Krea 2 Turbo": {"strategy": "closest_preset"},
    "Krea 2 RAW": {"strategy": "closest_preset"},
    "Social Media": {"strategy": "closest_aspect"},
    "Print": {"strategy": "closest_aspect"},
    "Cinema": {"strategy": "closest_aspect"},
    "Display Resolutions": {"strategy": "closest_aspect"},
}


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
SCALING_LIMITS = {"snap_value": (64, 32768, True), "upscale_value": (1.0, 100, False),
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


def load_calculation_config(presets_json):
    try:
        decoded = json.loads(presets_json or "{}")
        if not isinstance(decoded, dict):
            log.warning("Ignoring presets JSON because decoded value is not an object")
            return {}, {}

        version = decoded.get(CALCULATION_CONFIG_VERSION_KEY)
        # A legacy preset may itself have the reserved-looking name. Only a
        # version envelope, not a named width/height preset, owns this key.
        legacy_named_preset = isinstance(version, dict) and {"width", "height"} <= version.keys()
        if CALCULATION_CONFIG_VERSION_KEY in decoded and not legacy_named_preset:
            if isinstance(version, bool) or version != CALCULATION_CONFIG_VERSION:
                log.warning("Unsupported calculation config version", version)
                return {}, {}
            presets = decoded.get(CALCULATION_PRESETS_KEY)
            profile = decoded.get(CALCULATION_PROFILE_KEY)
            if not isinstance(presets, dict):
                log.warning("Ignoring calculation presets because config value is not an object")
                presets = {}
            if not isinstance(profile, dict):
                profile = {}
            return presets, profile

        # None alone grants historical category-based fallback. A versioned
        # absent or malformed profile is an explicit no-profile contract.
        return decoded, None
    except (TypeError, ValueError) as error:
        log.warning("Failed to parse presets JSON", error)
        return {}, {}


def choose_best_scaling_option(current_pixels, option1, option2):
    option1_pixels = option1["width"] * option1["height"]
    option2_pixels = option2["width"] * option2["height"]
    return option1 if abs(option1_pixels - current_pixels) <= abs(option2_pixels - current_pixels) else option2


def scale_to_preset_aspect_ratio(width, height, preset_aspect):
    current_pixels = width * height
    option1 = {"width": width, "height": round(width / preset_aspect)}
    option2 = {"width": round(height * preset_aspect), "height": height}
    return choose_best_scaling_option(current_pixels, option1, option2)


def scale_to_exact_preset_ratio(width, height, preset_width, preset_height):
    divisor = math.gcd(max(1, preset_width), max(1, preset_height))
    ratio_width = preset_width // divisor
    ratio_height = preset_height // divisor
    current_pixels = width * height
    ratio_pixels = ratio_width * ratio_height
    ratio_scale = max(1, round(math.sqrt(current_pixels / ratio_pixels)))
    return {"width": ratio_width * ratio_scale, "height": ratio_height * ratio_scale}


def find_closest_preset(width, height, presets):
    if not presets:
        return None

    input_aspect = width / height
    input_pixels = width * height
    candidates = []

    for preset_name, preset in presets.items():
        if not isinstance(preset, dict) or preset.get("isHidden"):
            continue

        preset_width = safe_int(preset.get("width"))
        preset_height = safe_int(preset.get("height"))
        if not (0 < preset_width <= MAX_SAFE_DIMENSION and 0 < preset_height <= MAX_SAFE_DIMENSION):
            continue

        for orientation_width, orientation_height in ((preset_width, preset_height), (preset_height, preset_width)):
            preset_aspect = orientation_width / orientation_height
            preset_pixels = orientation_width * orientation_height
            aspect_diff = abs(input_aspect - preset_aspect)
            candidates.append(
                {
                    "name": preset_name,
                    "width": orientation_width,
                    "height": orientation_height,
                    "aspect_diff": aspect_diff,
                    "pixel_diff": abs(math.log(input_pixels / preset_pixels)),
                    "is_flipped": (orientation_width, orientation_height) != (preset_width, preset_height),
                }
            )

    if not candidates:
        return None

    minimum_aspect_diff = min(candidate["aspect_diff"] for candidate in candidates)
    aspect_matched_candidates = (
        candidate
        for candidate in candidates
        if candidate["aspect_diff"] <= minimum_aspect_diff + ASPECT_RATIO_TOLERANCE
    )
    closest = min(
        aspect_matched_candidates,
        key=lambda candidate: (
            candidate["pixel_diff"],
            candidate["aspect_diff"],
            candidate["is_flipped"],
        ),
    )
    return {"name": closest["name"], "width": closest["width"], "height": closest["height"]}


def apply_flux_like_calculation(width, height, max_mp, max_dim, min_dim, multiple):
    current_mp = (width * height) / 1000000
    w = float(width)
    h = float(height)
    if current_mp > max_mp:
        scale = math.sqrt(max_mp / current_mp)
        w *= scale
        h *= scale

    max_d = max(w, h)
    if max_d > max_dim:
        scale = max_dim / max_d
        w *= scale
        h *= scale

    min_d = min(w, h)
    if min_d < min_dim:
        scale = min_dim / min_d
        w *= scale
        h *= scale

    w = max(min_dim, min(max_dim, round(w / multiple) * multiple))
    h = max(min_dim, min(max_dim, round(h / multiple) * multiple))
    # Nearest-grid rounding can exceed the advertised pixel cap. Only
    # correct an overshoot; preserve the ordinary nearest-grid result.
    max_pixels = max_mp * 1000000
    if w * h > max_pixels:
        scale = math.sqrt(max_pixels / (w * h))
        w = max(min_dim, math.floor(w * scale / multiple) * multiple)
        h = max(min_dim, math.floor(h * scale / multiple) * multiple)
        # A minimum edge can prevent proportional reduction. Reduce only the
        # longer edge if the minimum and pixel cap are compatible.
        if w * h > max_pixels:
            if w >= h:
                w = max(min_dim, math.floor(max_pixels / h / multiple) * multiple)
            else:
                h = max(min_dim, math.floor(max_pixels / w / multiple) * multiple)
    return {"width": w, "height": h}


def _unchanged_dimensions(width, height):
    return {"width": width, "height": height}


def _apply_closest_preset_strategy(width, height, presets, _options):
    closest = find_closest_preset(width, height, presets)
    if not closest:
        return _unchanged_dimensions(width, height)
    return {"width": closest["width"], "height": closest["height"]}


def _apply_closest_aspect_strategy(width, height, presets, options):
    closest = find_closest_preset(width, height, presets)
    if not closest:
        return _unchanged_dimensions(width, height)

    preset_aspect = closest["width"] / closest["height"]
    current_aspect = width / height
    tolerance = max(0.0, safe_float(options.get("tolerance"), ASPECT_RATIO_TOLERANCE))
    if abs(current_aspect - preset_aspect) < tolerance:
        return _unchanged_dimensions(width, height)
    return scale_to_preset_aspect_ratio(width, height, preset_aspect)


def _apply_flux_like_strategy(width, height, _presets, options):
    min_dimension = max(1, safe_int(options.get("min_dimension"), 320))
    max_dimension = max(min_dimension, safe_int(options.get("max_dimension"), 2560))
    return apply_flux_like_calculation(
        width,
        height,
        max(0.001, safe_float(options.get("max_megapixels"), 4.0)),
        max_dimension,
        min_dimension,
        max(1, safe_int(options.get("multiple"), 32)),
    )


def _apply_wan_pixel_range_strategy(width, height, _presets, options):
    min_pixels = max(1, safe_int(options.get("min_pixels"), 182080))
    max_pixels = max(min_pixels, safe_int(options.get("max_pixels"), 1195560))
    multiple = max(1, safe_int(options.get("multiple"), 16))
    target_pixels = max(min_pixels, min(max_pixels, width * height))
    aspect = width / height
    target_height = math.sqrt(target_pixels / aspect)
    target_width = target_height * aspect
    return {
        "width": max(multiple, round(target_width / multiple) * multiple),
        "height": max(multiple, round(target_height / multiple) * multiple),
    }


def _apply_pixel_range_strategy(width, height, _presets, options):
    current_pixels = width * height
    min_pixels = max(1, safe_int(options.get("min_pixels"), 589824))
    max_pixels = max(min_pixels, safe_int(options.get("max_pixels"), 4194304))
    if min_pixels <= current_pixels <= max_pixels:
        return _unchanged_dimensions(width, height)
    target_pixels = min_pixels if current_pixels < min_pixels else max_pixels
    aspect = width / height
    target_height = math.sqrt(target_pixels / aspect)
    return {"width": round(target_height * aspect), "height": round(target_height)}


CALCULATION_STRATEGIES = {
    "closest_aspect": _apply_closest_aspect_strategy,
    "closest_preset": _apply_closest_preset_strategy,
    "flux_like": _apply_flux_like_strategy,
    "pixel_range": _apply_pixel_range_strategy,
    "wan_pixel_range": _apply_wan_pixel_range_strategy,
}


def apply_custom_calculation(width, height, category, presets, profile=None):
    resolved_profile = profile
    if profile is None:
        resolved_profile = LEGACY_MODEL_PROFILES.get(category) if isinstance(category, str) else None
    if not isinstance(resolved_profile, dict) or not resolved_profile.get("strategy"):
        return _unchanged_dimensions(width, height)

    strategy_name = resolved_profile.get("strategy")
    strategy = CALCULATION_STRATEGIES.get(strategy_name) if isinstance(strategy_name, str) else None
    if strategy is None:
        log.warning("Unknown calculation strategy", strategy_name, "for category", category)
        return _unchanged_dimensions(width, height)

    options = resolved_profile.get("options")
    if not isinstance(options, dict):
        options = {}
    return strategy(width, height, presets, options)


def calculate_auto_fit(width, height, smart_fit, presets, preserve_scaling_ratio=False):
    closest = find_closest_preset(width, height, presets)
    if not closest:
        return {"width": width, "height": height, "selected_preset": None}

    if not smart_fit:
        return {"width": closest["width"], "height": closest["height"], "selected_preset": closest["name"]}

    if preserve_scaling_ratio:
        scaled = scale_to_exact_preset_ratio(width, height, closest["width"], closest["height"])
        return {"width": scaled["width"], "height": scaled["height"], "selected_preset": closest["name"]}

    preset_aspect = closest["width"] / closest["height"]
    current_aspect = width / height
    if abs(current_aspect - preset_aspect) < 0.01:
        return {"width": width, "height": height, "selected_preset": closest["name"]}

    scaled = scale_to_preset_aspect_ratio(width, height, preset_aspect)
    return {"width": scaled["width"], "height": scaled["height"], "selected_preset": closest["name"]}


def calculate_scaled_dimensions(width, height, scale, preserve_ratio, preserve_snap=False, snap_value=64):
    width, height = positive_dimensions(width, height)
    snap = normalize_scaling_setting("snap_value", snap_value)
    if isinstance(scale, int) and not isinstance(scale, bool) and scale > MAX_SAFE_DIMENSION:
        raise ValueError("Scaled dimensions exceed the supported integer range")
    scale = max(0.0, safe_float(scale, 1.0))
    if max(width, height) * scale > MAX_SAFE_DIMENSION:
        raise ValueError("Scaled dimensions exceed the supported integer range")
    if not preserve_ratio:
        if preserve_snap:
            scaled = (max(snap, round_half_up(width * scale / snap) * snap),
                      max(snap, round_half_up(height * scale / snap) * snap))
        else:
            scaled = (round(width * scale), round(height * scale))
        w, h = positive_dimensions(*scaled)
        return {"width": w, "height": h}

    divisor = math.gcd(max(1, width), max(1, height))
    ratio_x = width // divisor
    ratio_y = height // divisor
    # The reduced ratio's original multiplier is exactly the GCD.
    multiplier = divisor * scale
    if preserve_snap:
        # Reduced ratio components are coprime, so their common multiplier must
        # be a multiple of snap for both dimensions to be divisible by snap.
        ratio_scale = max(snap, round_half_up(multiplier / snap) * snap)
    else:
        ratio_scale = max(1, round(multiplier))
    w, h = positive_dimensions(ratio_x * ratio_scale, ratio_y * ratio_scale)
    return {"width": w, "height": h}


def apply_auto_resize(width, height, rescale_mode, upscale_value, target_resolution, target_megapixels, preserve_ratio, preserve_snap=False, snap_value=64):
    scale = calculate_rescale_factor(width, height, rescale_mode, upscale_value, target_resolution, target_megapixels)
    return calculate_scaled_dimensions(width, height, scale, preserve_ratio, preserve_snap, snap_value)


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


def apply_auto_snap(width, height, snap_value):
    snap = max(1, snap_value)
    return {
        "width": max(snap, round(width / snap) * snap),
        "height": max(snap, round(height / snap) * snap),
    }


def apply_backend_auto_detect_fallback(
    width,
    height,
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
    preserve_scaling_snap=False,
):
    log.debug(
        "Applying backend auto-detect fallback",
        f"{width}x{height}",
        "category=",
        selected_category,
        "rescale_mode=",
        rescale_mode,
    )
    result = calculate_resolution(
        "auto_detect",
        width,
        height,
        auto_fit_on_change=auto_fit_on_change,
        auto_resize_on_change=auto_resize_on_change,
        auto_snap_on_change=auto_snap_on_change,
        smart_fit=smart_fit,
        use_custom_calc=use_custom_calc,
        preserve_scaling_ratio=preserve_scaling_ratio,
        preserve_scaling_snap=preserve_scaling_snap,
        selected_category=selected_category,
        snap_value=snap_value,
        upscale_value=upscale_value,
        target_resolution=target_resolution,
        target_megapixels=target_megapixels,
        rescale_mode=rescale_mode,
        presets_json=auto_detect_presets_json,
    )
    log.debug("Backend auto-detect fallback result", result)
    return result["width"], result["height"]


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


def _step_auto_fit(width, height, category, smart_fit, presets, preserve_scaling_ratio):
    if not category:
        return width, height, None
    fitted = calculate_auto_fit(width, height, smart_fit, presets, preserve_scaling_ratio)
    return (*positive_dimensions(fitted["width"], fitted["height"]), fitted.get("selected_preset"))


def _step_auto_resize(
    width,
    height,
    rescale_mode,
    upscale_value,
    target_resolution,
    target_megapixels,
    preserve_scaling_ratio,
    preserve_scaling_snap,
    snap_value,
):
    resized = apply_auto_resize(
        width,
        height,
        rescale_mode,
        upscale_value,
        target_resolution,
        target_megapixels,
        preserve_scaling_ratio,
        preserve_scaling_snap,
        snap_value,
    )
    return resized["width"], resized["height"]


def _step_auto_snap(width, height, snap_value):
    snapped = apply_auto_snap(width, height, snap_value)
    return positive_dimensions(snapped["width"], snapped["height"])


def _step_custom_calc(width, height, category, presets, calculation_profile):
    if not category:
        return width, height
    calculated = apply_custom_calculation(
        width,
        height,
        category,
        presets,
        calculation_profile,
    )
    return positive_dimensions(calculated["width"], calculated["height"])


def calculate_resolution(
    action,
    width,
    height,
    auto_fit_on_change=False,
    auto_resize_on_change=False,
    auto_snap_on_change=False,
    smart_fit=False,
    use_custom_calc=False,
    preserve_scaling_ratio=False,
    selected_category="",
    snap_value=64,
    upscale_value=1.0,
    target_resolution=1080,
    target_megapixels=2.0,
    rescale_mode="resolution",
    presets_json="{}",
    scale_value=1.0,
    preserve_scaling_snap=False,
):
    width, height = normalize_calculation_dimension(width), normalize_calculation_dimension(height)
    snap_value = normalize_scaling_setting("snap_value", snap_value)
    selected_category = selected_category or ""
    presets, calculation_profile = load_calculation_config(presets_json)
    selected_preset = None

    log.debug(
        "Calculating resolution",
        "action=",
        action,
        "input=",
        f"{width}x{height}",
        "category=",
        selected_category,
    )

    if action == "auto_fit":
        width, height, selected_preset = _step_auto_fit(
            width, height, selected_category, smart_fit, presets, preserve_scaling_ratio
        )

    elif action == "auto_resize":
        width, height = _step_auto_resize(
            width,
            height,
            rescale_mode,
            upscale_value,
            target_resolution,
            target_megapixels,
            preserve_scaling_ratio,
            preserve_scaling_snap,
            snap_value,
        )

    elif action == "auto_snap":
        width, height = _step_auto_snap(width, height, snap_value)

    elif action == "custom_calc":
        width, height = _step_custom_calc(
            width, height, selected_category, presets, calculation_profile
        )

    elif action == "auto_detect":
        if auto_fit_on_change:
            width, height, selected_preset = _step_auto_fit(
                width, height, selected_category, smart_fit, presets, preserve_scaling_ratio
            )

        if auto_resize_on_change:
            width, height = _step_auto_resize(
                width,
                height,
                rescale_mode,
                upscale_value,
                target_resolution,
                target_megapixels,
                preserve_scaling_ratio,
                preserve_scaling_snap,
                snap_value,
            )

        if auto_snap_on_change:
            width, height = _step_auto_snap(width, height, snap_value)

        if use_custom_calc:
            width, height = _step_custom_calc(
                width, height, selected_category, presets, calculation_profile
            )

    elif action in ("rescale", "target_resolution_from_scale"):
        pass

    else:
        log.warning("Unsupported calculation action", action)
        raise ValueError(f"Unsupported calculation action: {action}")

    width, height = positive_dimensions(width, height)
    rescale_factor = calculate_rescale_factor(
        width,
        height,
        rescale_mode,
        upscale_value,
        target_resolution,
        target_megapixels,
    )

    result = {
        "width": width,
        "height": height,
        "rescale_factor": float(rescale_factor),
    }
    if selected_preset is not None:
        result["selected_preset"] = selected_preset
    if action == "target_resolution_from_scale":
        result["target_resolution"] = calculate_target_resolution_from_scale(
            width,
            height,
            scale_value,
        )
    log.debug("Calculation result", result)
    return result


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
            scale = step.get("factor")
            if "area" in step:
                scale = math.sqrt(step["area"] / (pair[0] * pair[1]))
            candidate = resolve_size(pair, divisor, {"kind": "resize", "width": pair[0] * scale, "height": pair[1] * scale}, lock, target, linked)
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
                                  fit=fit, resize=resize, presets=visible_presets(presets_json),
                                  rescale_mode=rescale_mode, upscale_value=upscale_value,
                                  target_resolution=target_resolution, target_megapixels=target_megapixels)
    if result["skipped"]:
        log.info("Skipped incompatible automatic operations", result["skipped"])
    return result["width"], result["height"]
