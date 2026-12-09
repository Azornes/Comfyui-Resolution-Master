"""Pinned-host MODEL/LATENT regression fixture and headless API driver.

Installed only by the existing real-host CI suite. No checkpoint weights or
production auto-resolution implementation are duplicated here.
"""
import json
import math
import time
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen


if __name__ != "__main__":
    import sys
    from types import SimpleNamespace
    from unittest.mock import patch

    import torch
    import nodes
    from comfy_api.latest import io
    from comfy import latent_formats as lf, model_base as mb, supported_models as sm
    from comfy import model_management as mm, sample, samplers
    from comfy.model_patcher import ModelPatcher
    from comfy_extras.nodes_custom_sampler import SamplerCustom, SamplerCustomAdvanced, Noise_EmptyNoise

    # Native model/config instances, deliberately without diffusion weights.
    FIXTURES = {
        "sd15": (sm.SD15, mb.BaseModel), "sd20": (sm.SD20, mb.BaseModel),
        "sdxl": (sm.SDXL, mb.SDXL), "refiner": (sm.SDXLRefiner, mb.SDXLRefiner),
        "playground": (sm.SDXL, mb.SDXL), "sd3": (sm.SD3, mb.SD3),
        "flux": (sm.Flux, mb.Flux), "flux2": (sm.Flux2, mb.Flux2),
        "hidream": (sm.HiDream, mb.HiDream), "zimage": (sm.ZImage, mb.Lumina2),
        "qwen": (sm.QwenImage, mb.QwenImage), "krea": (sm.Krea2, mb.Krea2),
        "qwen21": (sm.QwenImage21, mb.QwenImage21), "wan": (sm.WAN21_T2V, mb.WAN21),
        "svd": (sm.SVD_img2vid, mb.SVD_img2vid), "sv3d": (sm.SV3D_u, mb.SV3D_u),
    }

    class MLIContractModel:
        @classmethod
        def INPUT_TYPES(cls):
            return {"required": {"family": (list(FIXTURES) + ["audio", "unknown"],)}}
        RETURN_TYPES = ("MODEL",)
        FUNCTION = "run"
        CATEGORY = "testing"

        def run(self, family):
            cpu = torch.device("cpu")
            if family in FIXTURES:
                config_type, model_type = FIXTURES[family]
                params = dict(config_type.unet_config, disable_unet_model_creation=True)
                if family == "flux2":
                    params["hidden_size"] = 3072
                config = config_type(params)
                if family == "playground":
                    sampling = config.model_type({"edm_mean": torch.zeros(1), "edm_std": torch.ones(1)})
                    obj = model_type(config, model_type=sampling, device=cpu)
                else:
                    obj = model_type(config, device=cpu)
            else:
                obj = torch.nn.Module()
                obj.latent_format = lf.StableAudio1() if family == "audio" else lf.LatentFormat()
            return (ModelPatcher(obj, cpu, cpu),)

    class MLIContractPatch:
        @classmethod
        def INPUT_TYPES(cls):
            return {"required": {"model": ("MODEL",),
                "kind": (["none", "flux", "flux2", "sd15-d4", "missing", "invalid", "throw", "unknown-format"],)}}
        RETURN_TYPES = ("MODEL",)
        FUNCTION = "run"
        CATEGORY = "testing"

        def run(self, model, kind):
            model = model.clone()
            if kind == "throw":
                def fail(name):
                    raise AttributeError("fixture getter failure")
                model.get_model_object = fail
            elif kind == "sd15-d4":
                fmt = lf.SD15()
                fmt.spacial_downscale_ratio = 4
                model.add_object_patch("latent_format", fmt)
            elif kind != "none":
                formats = {"flux": lf.Flux, "flux2": lf.Flux2, "missing": lambda: None,
                    "invalid": lambda: SimpleNamespace(latent_channels=True, spacial_downscale_ratio=0,
                                                       latent_dimensions=2, temporal_downscale_ratio=1),
                    "unknown-format": lf.LatentFormat}
                model.add_object_patch("latent_format", formats[kind]())
            return (model,)

    class MLIContractVolatilePatch:
        """Native negative control: equal literal inputs, different MODEL."""
        next_flux2 = True

        @classmethod
        def INPUT_TYPES(cls):
            return {"required": {"model": ("MODEL",)}}
        RETURN_TYPES = ("MODEL",)
        FUNCTION = "run"
        CATEGORY = "testing"

        @classmethod
        def IS_CHANGED(cls, **kwargs):
            return float("NaN")

        def run(self, model):
            model = model.clone()
            cls = type(self)
            fmt = lf.Flux2() if cls.next_flux2 else lf.Flux()
            cls.next_flux2 = not cls.next_flux2
            model.add_object_patch("latent_format", fmt)
            return (model,)

    class URCContractTransport(io.ComfyNode):
        """One discriminating V3 schema/intent probe, not the URC solver."""
        @classmethod
        def define_schema(cls):
            return io.Schema(node_id="URCContractTransport", display_name="URC transport probe",
                category="testing", inputs=[
                    io.Int.Input("width", default=512, min=0, max=32768, step=8),
                    io.Int.Input("height", default=512, min=0, max=32768, step=8),
                    io.Combo.Input("latent_type", options=["latent_4x8", "latent_128x16", "latent_auto"]),
                    io.Int.Input("batch_size", default=1, min=1, max=4096),
                    io.Float.Input("target_megapixels", default=2.0, min=0, max=1000),
                    io.String.Input("resolution_intent", default="", optional=True),
                    io.Model.Input("model", optional=True),
                ], outputs=[io.Int.Output("width"), io.Int.Output("height"),
                    io.Float.Output("factor"), io.Int.Output("batch"), io.Latent.Output("latent")],
                hidden=[io.Hidden.prompt, io.Hidden.unique_id])

        @classmethod
        def execute(cls, width, height, latent_type, batch_size, target_megapixels,
                    resolution_intent="", model=None):
            module = sys.modules[nodes.NODE_CLASS_MAPPINGS["ResolutionMaster"].__module__]
            spec = module.resolve_auto_latent(model)
            d = spec.downscale
            inputs = cls.hidden.prompt[str(cls.hidden.unique_id)]["inputs"]
            linked = {axis: isinstance(inputs.get(axis), list) for axis in ("width", "height")}

            def nearest(value):
                lo = math.floor(value / d) * d
                hi = lo + d
                return lo if value - lo <= hi - value else hi

            for axis, value in (("width", width), ("height", height)):
                if linked[axis] and value % d:
                    raise ValueError("URC probe: incompatible linked " + axis)
            if resolution_intent:
                intent = json.loads(resolution_intent)
                # Exactly one representative axis/ratio case. No general
                # resolution policy here; the production solver is M02.
                assert intent["v"] == 1 and intent["lock"] == "ratio" and intent["axis"] == "width"
                if not linked["width"]:
                    width = nearest(intent["request"][0])
                if not linked["height"]:
                    height = nearest(width / intent["target"])
            else:
                if not linked["width"]:
                    width = nearest(width)
                if not linked["height"]:
                    height = nearest(height)
            latent = module.allocate_empty_latent(width, height, batch_size, spec, mm.intermediate_device())
            factor = math.sqrt(target_megapixels * 1_000_000 / (width * height))
            return io.NodeOutput(width, height, factor, batch_size, latent)

    class MLIContractDimensions:
        @classmethod
        def INPUT_TYPES(cls):
            return {"required": {"width": ("INT", {"default": 1048, "min": 1, "max": 32768}),
                                 "height": ("INT", {"default": 792, "min": 1, "max": 32768})}}
        RETURN_TYPES = ("INT", "INT", "IMAGE")
        FUNCTION = "run"
        CATEGORY = "testing"

        def run(self, width, height):
            return (width, height, torch.zeros((1, height, width, 3)))

    def check_native_sampler_paths(model, latent):
        expected = list(latent["samples"].shape)
        # Native sampler preparation, noise and metadata handling run normally;
        # only denoising is replaced because the fixture has no model weights.
        def capture_ksampler(model, noise, steps, cfg, sampler_name, scheduler, positive, negative, latent_image, **kw):
            assert list(noise.shape) == expected
            assert list(latent_image.shape) == expected
            return latent_image

        def capture_custom(model, noise, cfg, sampler, sigmas, positive, negative, latent_image, **kw):
            assert list(noise.shape) == expected
            assert list(latent_image.shape) == expected
            return latent_image

        with patch.object(sample, "sample", side_effect=capture_ksampler) as denoise:
            output = nodes.KSampler().sample(model, 1, 1, 1.0, "euler", "normal", [], [], latent)[0]
            assert denoise.call_count == 1
            assert list(output["samples"].shape) == expected
            assert "downscale_ratio_spacial" not in output
            assert "downscale_ratio_temporal" not in output
        with patch.object(sample, "sample_custom", side_effect=capture_custom) as denoise:
            output = SamplerCustom.execute(model, False, 1, 1.0, [], [], None, torch.tensor([1., 0.]), latent)[0]
            assert denoise.call_count == 1
            assert list(output["samples"].shape) == expected
            assert "downscale_ratio_spacial" not in output
            assert "downscale_ratio_temporal" not in output

        guider = samplers.CFGGuider(model)

        def capture_advanced(noise, latent_image, sampler, sigmas, **kw):
            assert list(noise.shape) == expected
            assert list(latent_image.shape) == expected
            return latent_image

        with patch.object(guider, "sample", side_effect=capture_advanced) as denoise:
            output = SamplerCustomAdvanced.execute(Noise_EmptyNoise(), guider, None,
                torch.tensor([1., 0.]), latent)[0]
            assert denoise.call_count == 1
            assert list(output["samples"].shape) == expected
            assert "downscale_ratio_spacial" not in output
            assert "downscale_ratio_temporal" not in output

    def check_allocator(model):
        # Actual production allocator, actual native object and torch tensor.
        # Distinguish the dtype policies; memory/device controls are scoped.
        module = sys.modules[nodes.NODE_CLASS_MAPPINGS["ResolutionMaster"].__module__]
        spec = module.resolve_auto_latent(model)
        fmt = model.get_model_object("latent_format")
        expected_dtype = torch.float64 if type(fmt) in (lf.Flux2, lf.QwenImage21) else torch.float16
        shape = [2, fmt.latent_channels] + ([1] if fmt.latent_dimensions == 3 else []) + [
            48 // fmt.spacial_downscale_ratio, 64 // fmt.spacial_downscale_ratio]
        required = math.prod(shape) * (torch.finfo(expected_dtype).bits // 8)
        with patch.object(mm, "intermediate_dtype", return_value=torch.float16), \
             patch.object(torch, "get_default_dtype", return_value=torch.float64), \
             patch.object(mm, "get_free_memory", return_value=required) as free:
            result = module.allocate_empty_latent(64, 48, 2, spec, torch.device("cpu"))
            tensor = result["samples"]
            assert list(tensor.shape) == shape and tensor.dtype == expected_dtype
            assert tensor.numel() * tensor.element_size() == required
            assert tensor.device.type == "cpu"
            free.assert_called_once_with(torch.device("cpu"))
            free.return_value = required - 1
            with patch.object(torch, "zeros") as zeros:
                try:
                    module.allocate_empty_latent(64, 48, 2, spec, torch.device("cpu"))
                except ValueError as error:
                    assert "empty latent requires" in str(error)
                else:
                    raise AssertionError("allocation guard did not reject")
                zeros.assert_not_called()
        return {"dtype": str(expected_dtype), "bytes": required, "guard": True}

    class MLIContractSink:
        @classmethod
        def INPUT_TYPES(cls):
            return {"required": {"width": ("INT",), "height": ("INT",), "factor": ("FLOAT",),
                                 "batch": ("INT",), "latent": ("LATENT",)},
                    "optional": {"model": ("MODEL",), "allocator_checks": ("BOOLEAN", {"default": False})}}
        RETURN_TYPES = ()
        FUNCTION = "run"
        CATEGORY = "testing"
        OUTPUT_NODE = True

        def run(self, width, height, factor, batch, latent, model=None, allocator_checks=False):
            tensor = latent["samples"]
            evidence = dict(width=width, height=height, factor=factor, batch=batch,
                shape=list(tensor.shape), spatial=latent.get("downscale_ratio_spacial"),
                temporal=latent.get("downscale_ratio_temporal"), dtype=str(tensor.dtype),
                device=str(tensor.device), empty=bool(torch.count_nonzero(tensor) == 0))
            if model is not None:
                prepared = sample.fix_empty_latent_channels(model, tensor, evidence["spatial"], evidence["temporal"])
                assert list(prepared.shape) == list(tensor.shape)
                check_native_sampler_paths(model, latent)
                evidence["native_sampler_preparation"] = True
                if allocator_checks:
                    evidence["allocator"] = check_allocator(model)
            return {"ui": {"mli": [json.dumps(evidence)]}}

    class MLIContractLatentSink:
        @classmethod
        def INPUT_TYPES(cls):
            return {"required": {"samples": ("LATENT",)},
                    "optional": {"fail": ("BOOLEAN", {"default": False})}}
        RETURN_TYPES = ()
        FUNCTION = "run"
        CATEGORY = "testing"
        OUTPUT_NODE = True

        def run(self, samples, fail=False):
            if fail:
                raise RuntimeError("Deliberate downstream WWR fixture failure")
            tensor = samples["samples"]
            return {"ui": {"mli": [json.dumps(dict(shape=list(tensor.shape), total=float(tensor.sum()),
                spatial=samples.get("downscale_ratio_spacial"), temporal=samples.get("downscale_ratio_temporal")))]}}

    class MLIContractFill:
        @classmethod
        def INPUT_TYPES(cls):
            return {"required": {"rank": ("INT", {"default": 4, "min": 4, "max": 5}),
                                 "value": ("INT", {"default": 0, "min": 0, "max": 1})}}
        RETURN_TYPES = ("LATENT",)
        FUNCTION = "run"
        CATEGORY = "testing"

        def run(self, rank, value):
            latent = {"samples": torch.full([1, 16] + ([1] if rank == 5 else []) + [16, 16], float(value)),
                      "downscale_ratio_spacial": 8}
            if rank == 5:
                latent["downscale_ratio_temporal"] = 4
            return (latent,)

    NODE_CLASS_MAPPINGS = {cls.__name__: cls for cls in (
        MLIContractModel, MLIContractPatch, MLIContractVolatilePatch, URCContractTransport, MLIContractDimensions, MLIContractSink,
        MLIContractLatentSink, MLIContractFill)}
else:
    root = Path("host-artifacts/mli-native")
    root.mkdir(parents=True, exist_ok=True)

    def request(path, payload=None):
        data = None if payload is None else json.dumps(payload).encode()
        with urlopen(Request("http://127.0.0.1:8188" + path, data=data,
                             headers={"Content-Type": "application/json"}), timeout=15) as response:
            return json.load(response)

    def graph(family=None, kind="none", latent_type="latent_auto", width=1048, height=792, **overrides):
        inputs = dict(mode="Manual", latent_type=latent_type, width=width, height=height,
            auto_detect=False, auto_detect_source="backend", auto_detect_width=0, auto_detect_height=0,
            auto_fit_on_change=False, auto_resize_on_change=False, auto_snap_on_change=False,
            smart_fit=False, use_custom_calc=False, preserve_scaling_ratio=False, selected_category="",
            snap_value=64, upscale_value=1.0, target_resolution=1080, target_megapixels=2.0,
            auto_detect_presets_json="{}", rescale_mode="megapixels", rescale_value=1.0, batch_size=2)
        inputs.update(overrides)
        result = {"2": {"class_type": "ResolutionMaster", "inputs": inputs},
                  "3": {"class_type": "MLIContractSink", "inputs": {
                      key: ["2", i] for i, key in enumerate(("width", "height", "factor", "batch", "latent"))}}}
        if family is not None:
            result["1"] = {"class_type": "MLIContractModel", "inputs": {"family": family}}
            result["4"] = {"class_type": "MLIContractPatch", "inputs": {"model": ["1", 0], "kind": kind}}
            inputs["model"] = ["4", 0]
        return result

    def submit(name, prompt, error=None):
        body = request("/prompt", {"prompt": prompt})
        pid = body["prompt_id"]
        deadline = time.monotonic() + 120
        while time.monotonic() < deadline:
            history = request("/history/" + pid)
            if pid in history:
                break
            time.sleep(.2)
        else:
            raise AssertionError("prompt timeout " + name)
        entry = history[pid]
        (root / (name + ".json")).write_text(json.dumps(entry, indent=2))
        if error is not None:
            assert entry["status"]["status_str"] == "error", (name, entry["status"])
            failures = [v for k, v in entry["status"]["messages"] if k == "execution_error"]
            assert any(str(v["node_id"]) == "2" and error in v["exception_message"] for v in failures), failures
            assert not entry["outputs"].get("2", {}).get("resolution_master_latent"), entry
            return None, entry
        assert entry["status"]["status_str"] == "success", (name, entry["status"])
        result = json.loads(entry["outputs"]["3"]["mli"][0])
        print("MLI_NATIVE", name, json.dumps(result), flush=True)
        return result, entry

    def positive(name, family, channels, divisor, rank=2, kind="none", allocator=False, **kwargs):
        prompt = graph(family, kind, **kwargs)
        if family is not None and kwargs.get("latent_type", "latent_auto") == "latent_auto":
            prompt["3"]["inputs"].update(model=["4", 0], allocator_checks=allocator)
        if rank == 3:
            prompt["5"] = {"class_type": "RepeatLatentBatch", "inputs": {"samples": ["2", 4], "amount": 2}}
            prompt["6"] = {"class_type": "LatentUpscaleBy", "inputs": {
                "samples": ["5", 0], "upscale_method": "nearest-exact", "scale_by": 2.0}}
            prompt["7"] = {"class_type": "MLIContractLatentSink", "inputs": {"samples": ["6", 0]}}
        result, entry = submit(name, prompt)
        requested = [kwargs.get("width", 1048), kwargs.get("height", 792)]
        def nearest(value):
            whole, remainder = divmod(value, divisor)
            return max(divisor, (whole + (2 * remainder > divisor)) * divisor)
        w, h = map(nearest, requested)
        assert [result[k] for k in ("width", "height", "batch")] == [w, h, 2], result
        assert math.isclose(result["factor"], math.sqrt(2_000_000 / (w*h))), result
        assert result["shape"] == [2, channels] + ([1] if rank == 3 else []) + [h//divisor, w//divisor]
        assert result["spatial"] == divisor and result["temporal"] == (4 if rank == 3 else None)
        assert result["device"] == "cpu" and result["empty"]
        feedback = entry["outputs"].get("2", {}).get("resolution_master_latent")
        if kwargs.get("latent_type", "latent_auto") == "latent_auto":
            assert isinstance(feedback, list) and len(feedback) == 1, (name, feedback)
            actual = feedback[0]
            assert actual["connected"] is (family is not None), (name, actual)
            assert [actual[k] for k in ("channels", "spatial", "dimensions", "temporal")] == [
                channels, divisor, rank, 4 if rank == 3 else 1], (name, actual)
            assert actual["requested"] == requested and actual["represented"] == [w, h], (name, actual)
            assert actual["batch"] == result["batch"], (name, actual)
            if family is None:
                assert actual["model_family"] is None and actual["format_family"] is None
            else:
                assert actual["model_family"] and actual["format_family"], (name, actual)
            if kind in ("flux2", "flux"):
                assert actual["model_family"] == "SD15" and actual["format_family"] == (
                    "Flux2" if kind == "flux2" else "Flux"), (name, actual)
        else:
            assert feedback is None, (name, feedback)
        if family is not None and kwargs.get("latent_type", "latent_auto") == "latent_auto":
            assert result["native_sampler_preparation"] is True
            if allocator:
                assert result["allocator"]["guard"] is True
        if rank == 3:
            consumer = json.loads(entry["outputs"]["7"]["mli"][0])
            assert consumer == {"shape": [4, channels, 1, 2*(h//divisor), 2*(w//divisor)],
                                "total": 0.0, "spatial": divisor, "temporal": 4}
        return entry

    for family, channels, divisor, rank in (
        ("sd15", 4, 8, 2), ("sd20", 4, 8, 2), ("sdxl", 4, 8, 2), ("refiner", 4, 8, 2),
        ("playground", 4, 8, 2), ("sd3", 16, 8, 2), ("flux", 16, 8, 2), ("flux2", 128, 16, 2),
        ("hidream", 16, 8, 2), ("zimage", 16, 8, 2), ("qwen", 16, 8, 3), ("krea", 16, 8, 3),
        ("qwen21", 64, 16, 2)):
        positive(family, family, channels, divisor, rank, allocator=family in ("sd15", "flux2", "qwen", "qwen21"))
    repeated = positive("repeat-qwen21", "qwen21", 64, 16, allocator=True)
    def cached(entry):
        return {str(n) for k, v in entry["status"]["messages"] if k == "execution_cached" for n in v["nodes"]}
    assert "2" in cached(repeated)
    assert "2" not in cached(positive("patched-flux2", "sd15", 128, 16, kind="flux2"))
    assert "2" not in cached(positive("patched-flux", "sd15", 16, 8, kind="flux"))
    positive("no-model", None, 4, 8)
    positive("manual-standard", "sd15", 4, 8, latent_type="latent_4x8")
    positive("manual-flux2", "flux2", 128, 16, latent_type="latent_128x16")
    for name, family, kind, error in (
        ("wan", "wan", "none", "model role"), ("audio", "audio", "none", "model role"),
        ("svd", "svd", "none", "model role"), ("sv3d", "sv3d", "none", "model role"),
        ("video-patched", "svd", "flux2", "model role"), ("unknown-patched", "unknown", "flux", "model role"),
        ("rank3-patched", "qwen", "flux", "role/rank"), ("rank2-patched-unknown", "sd15", "unknown-format", "format"),
        ("missing", "sd15", "missing", "could not read"), ("invalid", "sd15", "invalid", "positive integer"),
        ("throw", "sd15", "throw", "could not read")):
        submit(name, graph(family, kind), error)
    submit("minimum", graph("flux2", width=0), "width must be an integer")
    positive("small-positive", "flux2", 128, 16, width=7)
    submit("manual-mismatch", graph("flux2", latent_type="latent_4x8"), "128 latent channels")
    for name, value in (("omitted", None), ("invalid-selector", "invalid")):
        prompt = graph()
        if value is None:
            del prompt["2"]["inputs"]["latent_type"]
        else:
            prompt["2"]["inputs"]["latent_type"] = value
        try:
            request("/prompt", {"prompt": prompt})
        except HTTPError as error:
            body = json.load(error)
            assert error.code == 400 and "2" in body["node_errors"], body
            (root / (name + ".json")).write_text(json.dumps(body, indent=2))
        else:
            raise AssertionError("invalid native prompt accepted: " + name)

    # A linked size is exact external authority, not a local rounding request.
    prompt = graph("flux2")
    prompt["8"] = {"class_type": "MLIContractDimensions", "inputs": {"width": 1048, "height": 792}}
    prompt["2"]["inputs"].update(width=["8", 0], height=["8", 1])
    submit("linked-incompatible", prompt, "linked width")
    prompt["8"]["inputs"].update(width=1040, height=784)
    result, _ = submit("linked-compatible", prompt)
    assert (result["width"], result["height"]) == (1040, 784) and result["shape"] == [2,128,49,65]
    assert math.isclose(result["factor"], math.sqrt(2_000_000/(1040*784)))

    prompt = graph("flux2", width=512, height=512, auto_detect=True)
    prompt["8"] = {"class_type": "MLIContractDimensions", "inputs": {"width": 1048, "height": 792}}
    prompt["2"]["inputs"]["input_image"] = ["8", 2]
    result, _ = submit("detected", prompt)
    assert (result["width"], result["height"]) == (1040,784) and result["shape"] == [2,128,49,65]
    assert math.isclose(result["factor"], math.sqrt(2_000_000/(1040*784)))

    intent = json.dumps({"v":1,"lock":"ratio","target":1.5,"action":{"kind":"width","value":1003}})
    prompt = graph("flux2", width=1000, height=664, resolution_intent=intent)
    result, entry = submit("urc-actual-ratio-intent", prompt)
    assert (result["width"],result["height"]) == (1008,672)
    assert result["shape"] == [2,128,42,63]
    assert math.isclose(result["factor"],math.sqrt(2_000_000/(1008*672)))
    assert entry["outputs"]["2"]["resolution_master_latent"][0]["represented"] == [1008,672]
    prompt["8"] = {"class_type":"MLIContractDimensions","inputs":{"width":1008,"height":16}}
    prompt["2"]["inputs"]["width"] = ["8",0]
    result,_ = submit("urc-actual-compatible-ratio-link",prompt)
    assert (result["width"],result["height"]) == (1008,672)
    prompt["8"]["inputs"]["width"] = 1000
    submit("urc-actual-incompatible-ratio-link",prompt,"linked width")

    # OSR: verify the actual native output and headless automation, not the
    # serialized display factor, for all three modes.
    for mode in ("manual", "megapixels", "resolution"):
        settings = dict(rescale_mode=mode, upscale_value=.5, target_megapixels=.5184,
                        target_resolution=540, preserve_scaling_ratio=True,
                        preserve_scaling_snap=True, snap_value=64, rescale_value=.5)
        prompt = graph(width=1920,height=1080,latent_type="latent_4x8",**settings)
        result,_ = submit("osr-output-"+mode,prompt)
        assert (result["width"],result["height"]) == (1920,1080),result
        assert math.isclose(result["factor"],.5),result
        prompt["2"]["inputs"].update(auto_detect=True,auto_resize_on_change=True,input_image=["8",2])
        prompt["8"] = {"class_type":"MLIContractDimensions","inputs":{"width":1920,"height":1080}}
        result,_ = submit("osr-auto-"+mode,prompt)
        assert (result["width"],result["height"]) == (1024,576),result
        assert math.isclose(result["factor"],.5 if mode=="manual" else .9375),result
    high_factor=32768*4/3/64
    result,_=submit("osr-high-derived-factor",graph(width=64,height=64,
        latent_type="latent_4x8",rescale_mode="resolution",target_resolution=32768,rescale_value=high_factor))
    assert (result["width"],result["height"])==(64,64),result
    assert math.isclose(result["factor"],high_factor) and result["factor"]>100,result

    # Node-controlled positive detection normalizes on the actual native
    # grid. The headless and acknowledged frontend paths agree.
    for marker in ("backend", "frontend"):
        prompt = graph("flux2", width=8, height=32, auto_detect=True,
                       auto_detect_source=marker, auto_detect_width=8, auto_detect_height=32)
        prompt["8"] = {"class_type": "MLIContractDimensions", "inputs": {"width": 8, "height": 32}}
        prompt["2"]["inputs"]["input_image"] = ["8", 2]
        result,_ = submit("detected-below-divisor-" + marker, prompt)
        assert (result["width"],result["height"]) == (16,32)
        assert result["shape"] == [2,128,2,1]
    prompt = graph("flux2", latent_type="latent_128x16", auto_detect=True)
    prompt["8"] = {"class_type": "MLIContractDimensions", "inputs": {"width": 8, "height": 32}}
    prompt["2"]["inputs"]["input_image"] = ["8", 2]
    result, _ = submit("legacy-detected-clamp", prompt)
    assert (result["width"], result["height"]) == (16, 32)
    assert result["shape"] == [2, 128, 2, 1]
    prompt = graph("flux2", auto_detect=True, auto_resize_on_change=True,
                   rescale_mode="manual", upscale_value=0.0)
    prompt["8"] = {"class_type": "MLIContractDimensions", "inputs": {"width": 64, "height": 48}}
    prompt["2"]["inputs"]["input_image"] = ["8", 2]
    result, _ = submit("auto-automation-clamp", prompt)
    assert (result["width"], result["height"]) == (16, 16)
    assert result["shape"] == [2, 128, 1, 1]

    # A supported active object patch must bound the committed 1px candidate
    # directly, not inherit the editor's provisional 8px minimum.
    for marker in ("backend", "frontend-automated"):
        prompt = graph("sd15", kind="sd15-d4", width=1, height=1, auto_detect=True,
                       auto_detect_source=marker, auto_detect_width=64, auto_detect_height=48,
                       auto_resize_on_change=True, rescale_mode="manual", upscale_value=0.0)
        prompt["8"] = {"class_type": "MLIContractDimensions", "inputs": {"width": 64, "height": 48}}
        prompt["2"]["inputs"]["input_image"] = ["8", 2]
        result, _ = submit("patched-d4-" + marker, prompt)
        assert (result["width"], result["height"]) == (4, 4)
        assert result["spatial"] == 4 and result["shape"] == [2, 4, 1, 1]

    # Exact observed 4px geometry is also valid for this actual patched model.
    prompt = graph("sd15", kind="sd15-d4", width=4, height=32, auto_detect=True,
                   auto_detect_source="frontend", auto_detect_width=4, auto_detect_height=32)
    prompt["8"] = {"class_type": "MLIContractDimensions", "inputs": {"width": 4, "height": 32}}
    prompt["2"]["inputs"]["input_image"] = ["8", 2]
    result, _ = submit("patched-d4-exact", prompt)
    assert (result["width"], result["height"]) == (4, 32)
    assert result["spatial"] == 4 and result["shape"] == [2, 4, 8, 1]

    # The editor's committed pixel target can be resolved against a different
    # native base. Both native paths must emit the factor for the final base.
    for marker in ("backend", "frontend-automated"):
        prompt = graph("flux2", width=16, height=12, auto_detect=True,
                       auto_detect_source=marker, auto_detect_width=64, auto_detect_height=48,
                       auto_resize_on_change=True, rescale_mode="megapixels",
                       target_megapixels=.000192, rescale_value=1.0)
        prompt["8"] = {"class_type": "MLIContractDimensions", "inputs": {"width": 64, "height": 48}}
        prompt["2"]["inputs"]["input_image"] = ["8", 2]
        result,_ = submit("osr-provisional-factor-"+marker,prompt)
        assert (result["width"],result["height"])==(16,16),result
        assert math.isclose(result["factor"],math.sqrt(192/256)),result

    # Even a stale automated marker cannot authorize enlarging a linked input.
    for dimension, output in (("width", 0), ("height", 1)):
        prompt = graph("flux2", width=16, height=12, auto_detect=True,
                       auto_detect_source="frontend-automated", auto_detect_width=64, auto_detect_height=48)
        prompt["8"] = {"class_type": "MLIContractDimensions", "inputs": {"width": 64, "height": 48}}
        prompt["9"] = {"class_type": "MLIContractDimensions", "inputs": {"width": 16, "height": 12}}
        prompt["2"]["inputs"].update(input_image=["8", 2], **{dimension: ["9", output]})
        if dimension == "height":
            submit("automated-stale-linked-" + dimension, prompt, "linked height")
        else:
            result,_ = submit("automated-stale-linked-" + dimension,prompt)
            assert (result["width"],result["height"]) == (16,16)

    # Actual native nonzero-offset composite, positive 4D control and 5D limitation.
    for rank, expected in ((4, 3840.0), (5, 0.0)):
        prompt = {"1": {"class_type": "MLIContractFill", "inputs": {"rank": rank, "value": 0}},
                  "2": {"class_type": "MLIContractFill", "inputs": {"rank": rank, "value": 1}},
                  "4": {"class_type": "LatentComposite", "inputs": {
                      "samples_to": ["1", 0], "samples_from": ["2", 0], "x": 0, "y": 8, "feather": 0}},
                  "3": {"class_type": "MLIContractLatentSink", "inputs": {"samples": ["4", 0]}}}
        result, _ = submit("composite-rank" + str(rank), prompt)
        assert result["total"] == expected
    print("MLI_NATIVE_CONTRACT_PASS", flush=True)
