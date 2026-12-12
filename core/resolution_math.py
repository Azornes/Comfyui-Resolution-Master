"""Pure URC sizing contract; mirrored in js/canvas/resolution_math.js.

Area targets use pixels, ratio targets use width/height. No host state.
"""
import json
import math

MAX = 32768
EPS = 1e-10
AREA = 1.10
SHAPE = 1.05
LOCKS = ("none", "width", "height", "ratio", "mp", "all")


def positive(value):
    # Reject bools/coercion, infinity, NaN and integers beyond float range.
    return type(value) in (int, float) and 0 < value <= 1.7976931348623157e308


def valid_grid(divisor):
    return type(divisor) is int and 1 <= divisor <= MAX


def valid_dimension(value):
    return type(value) is int and 1 <= value <= MAX


def aligned(value, divisor):
    return valid_dimension(value) and value % divisor == 0


def nearest_grid(value, divisor):
    if not positive(value) or not valid_grid(divisor):
        return None
    value = max(divisor, min(MAX // divisor * divisor, value))
    lo = math.floor(value / divisor) * divisor
    hi = lo + divisor
    return lo if value - lo <= hi - value else hi


def within(value, target, tolerance):
    return positive(value) and positive(target) and max(value / target, target / value) <= tolerance + EPS


def ratio_fits(width, height, ratio, divisor):
    return within(width / height, ratio, SHAPE) and (
        abs(height - width / ratio) <= divisor / 2 + EPS
        or abs(width - height * ratio) <= divisor / 2 + EPS
    )


def closest_pair(area, ratio, divisor, fixed_width=None, fixed_height=None):
    if not positive(area) or not positive(ratio) or not valid_grid(divisor):
        return None
    # No feasible bounded grid pair can lie outside these ranges. Check
    # before products/square roots so extreme JSON numbers cannot overflow.
    max_ratio = MAX / divisor * SHAPE
    if not divisor ** 2 / AREA <= area <= MAX ** 2 * AREA or not 1 / max_ratio <= ratio <= max_ratio:
        return None
    iw, ih = math.sqrt(area * ratio), math.sqrt(area / ratio)
    if not positive(iw) or not positive(ih):
        return None
    bound = math.sqrt(AREA * SHAPE)
    best = None
    # Tolerances bound the ideal-axis intervals. Both anchors are required
    # to retain candidates with either nearest-grid companion.
    for flip in (False, True):
        ideal = ih if flip else iw
        fixed, other_fixed = (fixed_height, fixed_width) if flip else (fixed_width, fixed_height)
        lo = max(divisor, math.ceil((ideal / bound - EPS) / divisor) * divisor)
        hi = min(MAX, math.floor((ideal * bound + EPS) / divisor) * divisor)
        if fixed is not None and not lo <= fixed <= hi:
            continue
        anchors = (fixed,) if fixed is not None else range(lo, hi + 1, divisor)
        for a in anchors:
            ideal_b = a * ratio if flip else a / ratio
            if not positive(ideal_b):
                continue
            floor = math.floor(ideal_b / divisor) * divisor
            for b in (floor, floor + divisor):
                if (other_fixed is not None and b != other_fixed) or abs(b - ideal_b) > divisor / 2 + EPS:
                    continue
                w, h = (b, a) if flip else (a, b)
                if not aligned(w, divisor) or not aligned(h, divisor) or not within(w * h, area, AREA) or not ratio_fits(w, h, ratio, divisor):
                    continue
                score = (w - iw) ** 2 + (h - ih) ** 2
                exact = abs(w / h / ratio - 1) <= EPS
                pixels = w * h
                if best is None or score < best[0] - 1e-8 or (
                    abs(score - best[0]) <= 1e-8
                    and (exact and not best[1] or exact == best[1] and (pixels, w) < (best[2], best[3]))
                ):
                    best = (score, exact, pixels, w, h)
    return (best[3], best[4]) if best is not None else None


def resolve_size(current, divisor, action, lock="none", target=None, linked=None, *, skipped=None):
    """Resolve an aligned pair or None. Optionally collect skipped replay steps."""
    if linked is None:
        linked = {}
    if (not isinstance(current, (list, tuple)) or len(current) != 2 or not all(map(valid_dimension, current))
            or not valid_grid(divisor) or lock not in LOCKS or not isinstance(action, dict)
            or not isinstance(linked, dict) or lock in ("ratio", "mp") and not positive(target)):
        return None
    W, H = current
    d = divisor
    lock_w = W if lock in ("width", "all") else None
    lock_h = H if lock in ("height", "all") else None
    fw, fh = linked.get("width", lock_w), linked.get("height", lock_h)
    if ((fw is not None and not aligned(fw, d)) or (fh is not None and not aligned(fh, d))
            or (lock_w is not None and fw != lock_w) or (lock_h is not None and fh != lock_h)
            or ("width" in linked and fw is None) or ("height" in linked and fh is None)):
        return None

    def snap(value):
        return nearest_grid(value, d)

    def optional(key, default):
        # JSON null and an absent optional field both mean no override.
        value = action.get(key)
        return default if value is None else value

    def shape(ratio):
        if fw is not None:
            return fw, fh if fh is not None else snap(fw / ratio)
        return snap(fh * ratio), fh

    def budget(area):
        if fw is not None:
            return fw, fh if fh is not None else snap(area / fw)
        return snap(area / fh), fh

    def fit(area, ratio):
        return closest_pair(area, ratio, d, fw, fh)

    if action.get("kind") == "automation":
        # A bounded replay of one committed operation, not an operation history.
        # The same nominal steps resolve on the actual native grid.
        base, steps = action.get("base"), action.get("steps")
        if (not isinstance(base, list) or len(base) != 2 or not all(map(positive, base))
                or not isinstance(steps, list) or len(steps) > 3
                or type(action.get("automatic")) is not bool):
            return None
        order = ["detect", "preset", "resize"]
        kinds = [step.get("kind") if isinstance(step, dict) else None for step in steps]
        if any(kind not in order for kind in kinds) or len(set(kinds)) != len(kinds) or kinds != sorted(kinds, key=order.index):
            return None
        pair = resolve_size(current, d, {"kind": "pair", "width": base[0], "height": base[1]}, lock, target, linked)
        if lock == "all":
            return pair
        fit_rejected = False
        nominal = base
        for step in steps:
            origin = pair or current
            candidate = step
            if step["kind"] == "resize" and fit_rejected:
                # The committed raw scaled pair is authoritative unless a
                # preceding optional operation failed on this effective grid.
                if pair is None:
                    return None
                nw = fw if fw is not None else nominal[0]
                nh = fh if fh is not None else nominal[1]
                scale = step.get("factor")
                if "area" in step:
                    area = step["area"]
                    scale = math.sqrt(area / (nw * nh)) if positive(area) else None
                if not positive(scale):
                    if skipped is not None:
                        skipped.append("Resize")
                    continue
                candidate = {"kind": "resize", "width": nw * scale, "height": nh * scale}
            resolved = resolve_size(origin, d, candidate, lock, target, linked)
            if resolved is None:
                if not action["automatic"]:
                    return None
                if skipped is not None:
                    skipped.append({"detect": "Detect", "preset": "Fit", "resize": "Resize"}[step["kind"]])
                # Fit is optional. Detect owns the origin of all subsequent steps.
                if step["kind"] == "detect":
                    return pair
                fit_rejected = step["kind"] == "preset"
                continue
            pair = resolved
            if step["kind"] == "detect":
                nominal = [step["width"], step["height"]]
        return pair

    w, h = snap(W), snap(H)
    want_ratio = want_area = axis = None
    kind = action.get("kind")
    if kind in ("width", "height"):
        axis = kind
        if not positive(action.get("value")) or (fw if kind == "width" else fh) is not None:
            return None
        if kind == "width":
            w = snap(action["value"])
            h = fh if fh is not None else snap(w / target) if lock == "ratio" else snap(target / w) if lock == "mp" else snap(optional("other", H))
        else:
            h = snap(action["value"])
            w = fw if fw is not None else snap(h * target) if lock == "ratio" else snap(target / h) if lock == "mp" else snap(optional("other", W))
    elif kind == "swap":
        if lock == "ratio" and W != H:
            return None
        w, h = H, W
    elif kind == "ratio":
        want_ratio = action.get("value")
        if not positive(want_ratio) or lock in ("ratio", "all"):
            return None
        if lock == "mp":
            pair = fit(target, want_ratio)
            if pair is None:
                return None
            w, h = pair
        elif fw is not None or fh is not None:
            w, h = shape(want_ratio)
        else:
            edge = snap(optional("edge", max(W, H)))
            if edge is None:
                return None
            w, h = (edge, snap(edge / want_ratio)) if want_ratio >= 1 else (snap(edge * want_ratio), edge)
    elif kind in ("area", "area_ratio"):
        if lock in ("mp", "all"):
            return None
        want_area = action.get("value") if kind == "area" else action.get("area")
        want_ratio = target if lock == "ratio" else optional("ratio", W / H)
        if not positive(want_area) or not positive(want_ratio):
            return None
        if (fw is not None or fh is not None) and lock != "ratio" and kind == "area":
            w, h = budget(want_area)
            want_ratio = None
        else:
            pair = fit(want_area, want_ratio)
            if pair is None:
                return None
            w, h = pair
    elif kind in ("preset", "pair", "detect", "resize"):
        rw, rh = action.get("width"), action.get("height")
        if not positive(rw) or not positive(rh):
            return None
        if kind == "preset":
            if rw > MAX or rh > MAX:
                return None
            w, h = snap(rw), snap(rh)
        elif fw is not None and fh is not None:
            w, h = fw, fh
        elif kind == "pair" and fw is None and fh is None and (
            lock == "ratio" and ratio_fits(snap(rw), snap(rh), target, d)
            or lock == "mp" and within(snap(rw) * snap(rh), target, AREA)
        ):
            w, h = snap(rw), snap(rh)
        elif lock in ("ratio", "mp"):
            if fw is not None or fh is not None:
                w, h = shape(target) if lock == "ratio" else budget(target)
            else:
                pair = fit(target if lock == "mp" else rw * rh, target if lock == "ratio" else rw / rh)
                if pair is None:
                    return None
                w, h = pair
        else:
            w, h = fw if fw is not None else snap(rw), fh if fh is not None else snap(rh)
    else:
        return None
    if not aligned(w, d) or not aligned(h, d) or (fw is not None and w != fw) or (fh is not None and h != fh):
        return None
    if lock == "ratio" and (not ratio_fits(w, h, target, d)
            or axis == "width" and abs(h - w / target) > d / 2 + EPS
            or axis == "height" and abs(w - h * target) > d / 2 + EPS):
        return None
    if lock == "mp" and not within(w * h, target, AREA):
        return None
    if (want_ratio is not None and not ratio_fits(w, h, want_ratio, d)) or (want_area is not None and not within(w * h, want_area, AREA)):
        return None
    return w, h


def resolve_native_size(width, height, divisor, intent_json="", linked=None, detected=None, *, skipped=None):
    """Project one native request onto the effective grid.

    The optional declared string carries a lock and original sizing action.
    Width/height are the submitted preview or raw API values. Native links
    have independent exact authority. A missing intent is the old literal
    API contract, not an instruction to run any old model policy.
    """
    linked = {} if linked is None else linked
    if not valid_grid(divisor):
        raise ValueError("Resolution Master: invalid native latent divisor.")
    for name, value in linked.items():
        if not aligned(value, divisor):
            raise ValueError(f"Resolution Master: linked {name} {value!r} must be a positive integer multiple of native divisor {divisor}.")

    lock, target, action = "none", None, {"kind": "pair", "width": width, "height": height}
    if intent_json:
        try:
            intent = json.loads(intent_json)
            if (not isinstance(intent, dict) or type(intent.get("v")) is not int or intent["v"] != 1
                    or intent.get("lock") not in LOCKS or not isinstance(intent.get("action"), dict)):
                raise ValueError("invalid intent")
            lock, target, action = intent["lock"], intent.get("target"), intent["action"]
        except (TypeError, ValueError, RecursionError) as error:
            raise ValueError("Resolution Master: invalid serialized resolution intent.") from error

    current = [width, height]
    # Fixed locks retain their captured values even if a native link
    # overwrites the corresponding prompt widget. Do not silently unlock.
    if lock in ("width", "height", "all"):
        fixed = {"width": target} if lock == "width" else {"height": target} if lock == "height" else (
            dict(zip(("width", "height"), target)) if isinstance(target, list) and len(target) == 2 else {})
        if not fixed or not all(map(valid_dimension, fixed.values())):
            raise ValueError("Resolution Master: invalid fixed resolution lock.")
        for axis, value in fixed.items():
            index = 0 if axis == "width" else 1
            if current[index] != value:
                raise ValueError(f"Resolution Master: {axis} conflicts with its fixed resolution lock.")
    if not all(map(valid_dimension, current)):
        # Preserve native detection authority when the incoming literal is
        # invalid but a valid detected candidate will replace it.
        if detected is None or lock != "none" or not all(positive(v) for v in detected):
            axis = "width" if not valid_dimension(width) else "height"
            raise ValueError(f"Resolution Master: {axis} must be an integer from 1 to 32768.")
        current = [nearest_grid(v, divisor) for v in detected]

    # A new upstream link supersedes an old local edit to that same axis.
    # The other axis still participates in the active ratio/area constraint.
    if action.get("kind") in linked:
        action = {"kind": "pair", "width": width, "height": height}
    if detected is not None:
        candidate = resolve_size(current, divisor, {"kind": "detect", "width": detected[0], "height": detected[1]},
                                 lock, target, linked)
        if candidate is not None and lock != "all":
            return candidate
        if skipped is not None:
            skipped.append("Detect")
        # Restoring the previous intent is not a second source event.
        # Its replay must not add historical skips to this receipt.
        skipped = None
    pair = resolve_size(current, divisor, action, lock, target, linked, skipped=skipped)
    if pair is None:
        raise ValueError(f"Resolution Master: no feasible resolution for {lock} lock on native {divisor}px grid; check dimensions, targets and linked inputs.")
    return pair
