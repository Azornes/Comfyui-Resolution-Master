try:
    from aiohttp import web
    from server import PromptServer
except Exception:
    web = None
    PromptServer = None

from .auto_detect import (calculate_automation, calculate_rescale_factor, calculate_target_resolution_from_scale,
                          normalize_calculation_dimension, normalize_scaling_setting, safe_float, visible_presets)
from .resolution_math import LOCKS, valid_grid
import json
from .log_system import create_module_logger
from .source_geometry import read_file_geometry


log = create_module_logger(__name__)
_routes_registered = False


def _payload_bool(payload, key, default=False):
    value = payload.get(key, default)
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        return value.lower() in ("1", "true", "yes", "on")
    return bool(value)


def _normalize_payload(payload):
    # A missing image cannot be replaced with a default size for automation.
    if payload.get("action") == "auto_detect" and any(safe_float(payload.get(k)) <= 0 for k in ("width", "height")):
        raise ValueError("Missing or invalid image dimensions")
    return {
        "action": payload.get("action", "rescale"),
        "width": normalize_calculation_dimension(payload.get("width"), 512),
        "height": normalize_calculation_dimension(payload.get("height"), 512),
        "auto_fit_on_change": _payload_bool(payload, "auto_fit_on_change"),
        "auto_resize_on_change": _payload_bool(payload, "auto_resize_on_change"),
        "upscale_value": normalize_scaling_setting("upscale_value", payload.get("upscale_value")),
        "target_resolution": normalize_scaling_setting("target_resolution", payload.get("target_resolution")),
        "target_megapixels": normalize_scaling_setting("target_megapixels", payload.get("target_megapixels")),
        "rescale_mode": payload.get("rescale_mode") or "resolution",
        "presets_json": payload.get("presets_json") or "[]",
        "scale_value": payload.get("scale_value", 1.0),
    }


def _calculate(payload, normalized):
    action = normalized["action"]
    width, height = normalized["width"], normalized["height"]
    scaling = {key: normalized[key] for key in ("rescale_mode", "upscale_value", "target_resolution", "target_megapixels")}
    if action in ("rescale", "target_resolution_from_scale"):
        result = {"width": width, "height": height,
                  "rescale_factor": calculate_rescale_factor(width, height, **scaling)}
        if action == "target_resolution_from_scale":
            result["target_resolution"] = calculate_target_resolution_from_scale(width, height, normalized["scale_value"])
        return result
    current = payload.get("current", [width, height])
    divisor = payload.get("divisor", 8)
    if not valid_grid(divisor):
        raise ValueError("Invalid native latent divisor")
    intent = json.loads(payload.get("resolution_intent") or "{}")
    if not isinstance(intent, dict) or intent.get("lock", "none") not in LOCKS:
        raise ValueError("Invalid resolution lock intent")
    return calculate_automation(action, current, divisor, intent.get("lock", "none"),
                                intent.get("target"), detected=(width, height) if action == "auto_detect" else None,
                                fit=normalized["auto_fit_on_change"], resize=normalized["auto_resize_on_change"],
                                presets=visible_presets(normalized["presets_json"]), **scaling)


def register_calculation_routes():
    global _routes_registered
    if _routes_registered:
        log.debug("Calculation routes already registered")
        return
    if PromptServer is None or getattr(PromptServer, "instance", None) is None or web is None:
        log.warning("Calculation routes unavailable because PromptServer or aiohttp is missing")
        return

    @PromptServer.instance.routes.post("/resolutionmaster/calculate")
    async def calculate_resolutionmaster(request):
        try:
            payload = await request.json()
            if not isinstance(payload, dict):
                raise ValueError("Request body must be a JSON object.")

            source_size = {}
            if "file_source" in payload:
                if payload.get("action") != "auto_detect":
                    raise ValueError("File sources are only supported for auto-detect.")
                width, height = await read_file_geometry(payload["file_source"])
                payload = {**payload, "width": width, "height": height}
                source_size = {"source_width": width, "source_height": height}
            normalized = _normalize_payload(payload)
            log.debug(
                "Calculation request",
                "action=",
                normalized["action"],
                "input=",
                f"{normalized['width']}x{normalized['height']}",
            )
            result = _calculate(payload, normalized)
            log.debug("Calculation response", result)
            return web.json_response({"ok": True, **result, **source_size})
        except (ValueError, TypeError, OverflowError, RecursionError) as error:
            log.warning("Invalid calculation request", error)
            return web.json_response({"ok": False, "error": str(error)}, status=400)
        except Exception as error:
            log.exception("Unhandled calculation request error")
            return web.json_response({"ok": False, "error": str(error)}, status=500)

    _routes_registered = True
    log.info("Registered calculation route", "/resolutionmaster/calculate")
