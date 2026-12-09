import importlib
import json
import sys
import types
import unittest
from types import SimpleNamespace
from unittest.mock import patch


class FakeNodeOutput:
    def __init__(self, *values, ui=None):
        self.values = values
        self.ui = ui


class FakeComfyNode:
    hidden = SimpleNamespace(unique_id="node-1", prompt={})


class FakeImage:
    def __init__(self, shape):
        self.shape = shape

    def dim(self):
        return len(self.shape)


def load_aztoolkit_with_runtime_stubs():
    fake_torch = types.ModuleType("torch")
    fake_torch.zeros = lambda shape, device=None, dtype=None: {"shape": list(shape), "device": device, "dtype": dtype}
    fake_torch.get_default_dtype = lambda: "float32"
    fake_torch.finfo = lambda dtype: SimpleNamespace(bits=16 if dtype == "float16" else 32)

    fake_model_management = types.ModuleType("comfy.model_management")
    fake_model_management.intermediate_device = lambda: "test-device"
    fake_model_management.intermediate_dtype = lambda: "float16"
    fake_model_management.get_free_memory = lambda device: 64 * 2**30
    fake_comfy = types.ModuleType("comfy")
    fake_comfy.__path__ = []
    fake_comfy.model_management = fake_model_management

    fake_io = SimpleNamespace(
        ComfyNode=FakeComfyNode,
        Schema=object,
        NodeOutput=FakeNodeOutput,
    )
    fake_latest = types.ModuleType("comfy_api.latest")
    fake_latest.io = fake_io
    fake_comfy_api = types.ModuleType("comfy_api")
    fake_comfy_api.__path__ = []
    fake_comfy_api.latest = fake_latest

    stubs = {
        "torch": fake_torch,
        "comfy": fake_comfy,
        "comfy.model_management": fake_model_management,
        "comfy_api": fake_comfy_api,
        "comfy_api.latest": fake_latest,
    }
    with patch.dict(sys.modules, stubs):
        sys.modules.pop("aztoolkit", None)
        return importlib.import_module("aztoolkit")


class ResolutionMasterTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.aztoolkit = load_aztoolkit_with_runtime_stubs()
        cls.node_class = cls.aztoolkit.ResolutionMaster

    def setUp(self):
        self.node_class.hidden = SimpleNamespace(unique_id="node-1", prompt={})

    def execute_kwargs(self, **overrides):
        values = {
            "mode": "Manual",
            "latent_type": "latent_4x8",
            "width": 1024,
            "height": 768,
            "auto_detect": False,
            "auto_detect_source": "backend",
            "auto_detect_width": 0,
            "auto_detect_height": 0,
            "auto_fit_on_change": False,
            "auto_resize_on_change": False,
            "auto_snap_on_change": False,
            "smart_fit": False,
            "use_custom_calc": False,
            "preserve_scaling_ratio": False,
            "selected_category": "",
            "snap_value": 64,
            "upscale_value": 1.0,
            "target_resolution": 1080,
            "target_megapixels": 2.0,
            "auto_detect_presets_json": "{}",
            "rescale_mode": "manual",
            "rescale_value": 1.0,
            "batch_size": 2,
            "input_image": None,
        }
        values.update(overrides)
        return values

    def test_derived_output_factor_can_exceed_manual_slider_limit(self):
        result = self.node_class.execute(**self.execute_kwargs(
            width=64, height=64, rescale_mode="resolution", target_resolution=32768, rescale_value=100))
        self.assertEqual(result.values[:2], (64,64))
        self.assertAlmostEqual(result.values[2], 32768 * 4 / 3 / 64)
        self.assertGreater(result.values[2],100)

    def test_connected_model_checks_actual_latent_format(self):
        compatible = SimpleNamespace(model=SimpleNamespace(latent_format=SimpleNamespace(latent_channels=4, spacial_downscale_ratio=8)))
        result = self.node_class.execute(**self.execute_kwargs(model=compatible))
        self.assertEqual(result.values[-1]["samples"]["shape"], [2, 4, 96, 128])
        incompatible = SimpleNamespace(model=SimpleNamespace(latent_format=SimpleNamespace(latent_channels=128, spacial_downscale_ratio=16)))
        with self.assertRaisesRegex(ValueError, "128 latent channels"):
            self.node_class.execute(**self.execute_kwargs(model=incompatible))
        result = self.node_class.execute(**self.execute_kwargs(model=incompatible, latent_type="latent_128x16"))
        self.assertEqual(result.values[-1]["samples"]["shape"], [2, 128, 48, 64])

    def test_auto_without_model_normalizes_dimensions_and_keeps_manual_default(self):
        result = self.node_class.execute(**self.execute_kwargs(
            latent_type="latent_auto", width=1025, height=769))
        self.assertEqual(result.values[:2], (1024, 768))
        self.assertEqual(result.values[-1]["samples"]["shape"], [2, 4, 96, 128])
        self.assertEqual(result.values[-1]["samples"]["dtype"], "float16")
        self.assertEqual(result.values[-1]["downscale_ratio_spacial"], 8)
        self.assertNotIn("downscale_ratio_temporal", result.values[-1])
        self.assertEqual(result.ui, {"resolution_master_latent": [{
            "connected": False, "model_family": None, "format_family": None,
            "channels": 4, "spatial": 8, "dimensions": 2, "temporal": 1,
            "requested": [1025, 769], "represented": [1024, 768], "batch": 2,
        }]})

    def test_auto_warning_and_factor_use_final_geometry(self):
        spec = self.aztoolkit.LatentSpec(128, 16, 2, 1, True)
        with patch.object(self.aztoolkit, "resolve_auto_latent", return_value=spec):
            with self.assertLogs(self.aztoolkit.__name__, level="WARNING") as warning:
                result = self.node_class.execute(**self.execute_kwargs(
                    latent_type="latent_auto", width=1048, height=792,
                    rescale_mode="megapixels", target_megapixels=2.0))
        self.assertEqual(result.values[:2], (1040, 784))
        self.assertAlmostEqual(result.values[2], (2_000_000 / (1040 * 784)) ** 0.5)
        self.assertEqual(result.values[-1]["samples"]["shape"], [2, 128, 49, 65])
        self.assertEqual(result.ui["resolution_master_latent"][0]["represented"], [1040, 784])
        self.assertEqual(result.ui["resolution_master_latent"][0]["requested"], [1048, 792])
        self.assertEqual(len(warning.records), 1)
        self.assertEqual(warning.records[0].getMessage(),
            "Resolution Master: resolution normalized: requested 1048x792, resolved 1040x784, divisor 16")

    def test_auto_feedback_uses_single_resolved_native_contract_after_allocation(self):
        spec = self.aztoolkit.LatentSpec(16, 8, 3, 4, False, "QwenImage", "Wan21")
        model = object()
        with patch.object(self.aztoolkit, "resolve_auto_latent", return_value=spec) as resolve:
            result = self.node_class.execute(**self.execute_kwargs(
                latent_type="latent_auto", model=model, width=65, height=49))
            resolve.assert_called_once_with(model)
        self.assertEqual(result.values[-1]["samples"]["shape"], [2, 16, 1, 6, 8])
        self.assertEqual(result.ui, {"resolution_master_latent": [{
            "connected": True, "model_family": "QwenImage", "format_family": "Wan21",
            "channels": 16, "spatial": 8, "dimensions": 3, "temporal": 4,
            "requested": [65, 49], "represented": [64, 48], "batch": 2,
        }]})

    def test_auto_detection_normalizes_small_node_controlled_size_but_rejects_exact_link(self):
        spec = self.aztoolkit.LatentSpec(128, 16, 2, 1, True)
        with patch.object(self.aztoolkit, "resolve_auto_latent", return_value=spec):
            for marker in ("backend", "frontend"):
                with self.subTest(marker=marker):
                    result = self.node_class.execute(**self.execute_kwargs(
                        latent_type="latent_auto", auto_detect=True,
                        input_image=FakeImage((1,32,8,3)), width=8, height=32,
                        auto_detect_source=marker, auto_detect_width=8, auto_detect_height=32))
                    self.assertEqual(result.values[:2], (16,32))
                    self.assertEqual(result.values[-1]["samples"]["shape"], [2,128,2,1])
            self.node_class.hidden.prompt = {"node-1":{"inputs":{"width":["source",0]}}}
            with patch.object(self.aztoolkit.torch, "zeros") as zeros:
                with self.assertRaisesRegex(ValueError, "linked width"):
                    self.node_class.execute(**self.execute_kwargs(
                        latent_type="latent_auto", width=8, height=32))
                zeros.assert_not_called()
        self.node_class.hidden.prompt = {}
        legacy = self.node_class.execute(**self.execute_kwargs(
            latent_type="latent_128x16", auto_detect=True,
            input_image=FakeImage((1,32,8,3)), batch_size=1))
        self.assertEqual(legacy.values[:2], (16,32))

    def test_auto_fallback_automation_uses_actual_divisor(self):
        spec = self.aztoolkit.LatentSpec(128, 16, 2, 1, True)
        with patch.object(self.aztoolkit, "resolve_auto_latent", return_value=spec):
            result = self.node_class.execute(**self.execute_kwargs(
                latent_type="latent_auto", auto_detect=True, input_image=FakeImage((1,512,512,3)),
                auto_resize_on_change=True, upscale_value=0, batch_size=1))
        self.assertEqual(result.values[:2], (16,16))
        self.assertEqual(result.values[-1]["samples"]["shape"], [1,128,1,1])

    def test_committed_automation_uses_actual_bound_without_recalculation(self):
        for divisor in (4, 8, 16):
            spec = self.aztoolkit.LatentSpec(4, divisor, 2, 1, False)
            for width, height in ((1, 1), (16, 12), (32, 24)):
                with self.subTest(divisor=divisor, candidate=(width, height)):
                    self.node_class.hidden.prompt = {"node-1": {"inputs": {"width": width, "height": height}}}
                    with patch.object(self.aztoolkit, "resolve_auto_latent", return_value=spec), \
                         patch.object(self.aztoolkit, "apply_backend_auto_detect_fallback") as fallback:
                        result = self.node_class.execute(**self.execute_kwargs(
                            latent_type="latent_auto", width=width, height=height, auto_detect=True,
                            auto_detect_source="frontend-automated", auto_detect_width=64, auto_detect_height=48,
                            input_image=FakeImage((1,48,64,3)), batch_size=1))
                        fallback.assert_not_called()
                    from core.resolution_math import nearest_grid
                    expected = (nearest_grid(width, divisor), nearest_grid(height, divisor))
                    self.assertEqual(result.values[:2], expected)
                    self.assertEqual(result.values[-1]["samples"]["shape"],
                        [1,4,expected[1]//divisor,expected[0]//divisor])

    def test_final_grid_respects_exact_links_independently_of_detection_origin(self):
        spec = self.aztoolkit.LatentSpec(128, 16, 2, 1, True)
        base = dict(latent_type="latent_auto", width=16, height=12, auto_detect=True,
                    auto_detect_source="frontend-automated", auto_detect_width=64, auto_detect_height=48,
                    input_image=FakeImage((1,48,64,3)), batch_size=1)
        for label, inputs, changes in (
            ("linked width", {"width":["source",0],"height":12}, {}),
            ("linked height", {"width":16,"height":["source",1]}, {}),
            ("unknown prompt", {}, {}),
            ("disabled", {"width":16,"height":12}, {"auto_detect":False}),
            ("no image", {"width":16,"height":12}, {"input_image":None}),
            ("legacy manual", {"width":16,"height":12}, {"latent_type":"latent_128x16"}),
            ("exact acknowledgment", {"width":16,"height":12}, {"auto_detect_source":"frontend"}),
        ):
            with self.subTest(label=label):
                self.node_class.hidden.prompt = {"node-1":{"inputs":inputs}}
                with patch.object(self.aztoolkit, "resolve_auto_latent", return_value=spec), \
                     patch.object(self.aztoolkit, "apply_backend_auto_detect_fallback") as fallback:
                    if label == "linked height":
                        with self.assertRaisesRegex(ValueError, "linked height"):
                            self.node_class.execute(**self.execute_kwargs(**(base | changes)))
                    else:
                        result = self.node_class.execute(**self.execute_kwargs(**(base | changes)))
                        self.assertEqual(result.values[:2], (16,16))
                    fallback.assert_not_called()

    def test_committed_automation_raw_mismatch_retains_backend_fallback(self):
        spec = self.aztoolkit.LatentSpec(128, 16, 2, 1, True)
        self.node_class.hidden.prompt = {"node-1":{"inputs":{"width":16,"height":12}}}
        with patch.object(self.aztoolkit, "resolve_auto_latent", return_value=spec), \
             patch.object(self.aztoolkit, "apply_backend_auto_detect_fallback", return_value=(32,24)) as fallback:
            result = self.node_class.execute(**self.execute_kwargs(
                latent_type="latent_auto", width=16, height=12, auto_detect=True,
                auto_detect_source="frontend-automated", auto_detect_width=64, auto_detect_height=48,
                input_image=FakeImage((1,96,128,3)), batch_size=1))
            fallback.assert_called_once()
        self.assertEqual(result.values[:2], (32,16))

    def test_shared_allocator_single_frame_and_actual_dtype_guard(self):
        spec = self.aztoolkit.LatentSpec(16, 8, 3, 4, False)
        result = self.aztoolkit.allocate_empty_latent(1048, 792, 2, spec, "test-device")
        self.assertEqual(result["samples"]["shape"], [2, 16, 1, 99, 131])
        self.assertEqual(result["samples"]["dtype"], "float16")
        self.assertEqual(result["downscale_ratio_spacial"], 8)
        self.assertEqual(result["downscale_ratio_temporal"], 4)
        required = 2 * 16 * 99 * 131 * 2
        with patch.object(self.aztoolkit.comfy.model_management, "get_free_memory", return_value=required - 1):
            with patch.object(self.aztoolkit.torch, "zeros") as zeros:
                with self.assertRaisesRegex(ValueError, "empty latent requires"):
                    self.aztoolkit.allocate_empty_latent(1048, 792, 2, spec, "test-device")
                zeros.assert_not_called()

    def test_detect_image_dimensions_supports_hwc_and_bhwc(self):
        self.assertEqual(self.node_class.detect_image_dimensions(FakeImage((600, 800, 3))), (800, 600))
        self.assertEqual(self.node_class.detect_image_dimensions(FakeImage((2, 600, 800, 3))), (800, 600))
        self.assertIsNone(self.node_class.detect_image_dimensions(FakeImage((800, 600))))

    def test_backend_auto_resize_preserves_ratio_and_snap(self):
        result = self.node_class.execute(**self.execute_kwargs(
            auto_detect=True, input_image=FakeImage((1, 1080, 1920, 3)),
            auto_resize_on_change=True, upscale_value=0.5,
            preserve_scaling_ratio=True, preserve_scaling_snap=True, snap_value=64,
        ))
        self.assertEqual(result.values[:2], (1024, 576))

    def test_empty_local_image_gallery_selection_is_detected_from_prompt(self):
        self.node_class.hidden = SimpleNamespace(
            unique_id="node-1",
            prompt={
                "node-1": {"inputs": {"input_image": ["gallery", 0]}},
                "gallery": {
                    "class_type": "LocalImageGallery",
                    "inputs": {"selected_image": " none "},
                },
            },
        )

        self.assertTrue(
            self.node_class.is_empty_local_image_gallery_input(
                self.node_class.hidden.prompt,
                self.node_class.hidden.unique_id,
            )
        )

        self.node_class.hidden.prompt["gallery"]["inputs"]["selected_image"] = "selected.png"
        self.assertFalse(self.node_class.is_empty_local_image_gallery_input(
            self.node_class.hidden.prompt, self.node_class.hidden.unique_id
        ))

    def test_execute_creates_expected_latent_shapes(self):
        standard = self.node_class.execute(**self.execute_kwargs(width=1025, height=769))
        flux2 = self.node_class.execute(
            **self.execute_kwargs(latent_type="latent_128x16", batch_size=3)
        )

        self.assertEqual(standard.values[4]["samples"]["shape"], [2, 4, 96, 128])
        self.assertEqual(standard.values[4]["samples"]["device"], "test-device")
        self.assertEqual(flux2.values[4]["samples"]["shape"], [3, 128, 48, 64])
        self.assertEqual(standard.values[:2], (1024, 768))
        self.assertEqual(standard.values[4]["downscale_ratio_spacial"], 8)
        self.assertEqual(flux2.values[4]["downscale_ratio_spacial"], 16)
        self.assertEqual(standard.values[4]["samples"]["dtype"], "float16")
        self.assertEqual(flux2.values[4]["samples"]["dtype"], "float32")

    def test_invalid_or_unaffordable_latent_is_rejected_before_allocation(self):
        with patch.object(self.aztoolkit.torch, "zeros") as zeros:
            for overrides in ({"width": 0}, {"height": 0}, {"batch_size": 0}, {"width": 32769}, {"width": 1.5}, {"width": 10**400}):
                with self.subTest(overrides=overrides):
                    with self.assertRaisesRegex(ValueError, "must be an integer"):
                        self.node_class.execute(**self.execute_kwargs(**overrides))
            zeros.assert_not_called()
        with patch.object(self.aztoolkit.comfy.model_management, "get_free_memory", return_value=1024):
            with patch.object(self.aztoolkit.torch, "zeros") as zeros:
                with self.assertRaisesRegex(ValueError, "empty latent requires"):
                    self.node_class.execute(**self.execute_kwargs())
                zeros.assert_not_called()

    def test_native_intent_resolves_original_axis_and_ratio_against_effective_grid(self):
        spec = self.aztoolkit.LatentSpec(128, 16, 2, 1, True)
        intent = json.dumps({"v":1, "lock":"ratio", "target":1.5,
                             "action":{"kind":"width", "value":1003}})
        with patch.object(self.aztoolkit, "resolve_auto_latent", return_value=spec):
            result = self.node_class.execute(**self.execute_kwargs(latent_type="latent_auto",
                width=1000, height=664, batch_size=1, rescale_mode="megapixels",
                resolution_intent=intent))
            self.assertEqual(result.values[:2], (1008,672))
            self.assertAlmostEqual(result.values[2], (2_000_000/(1008*672))**.5)
            self.assertEqual(result.values[-1]["samples"]["shape"], [1,128,42,63])
            self.assertEqual(result.ui["resolution_master_latent"][0]["represented"], [1008,672])
            self.node_class.hidden.prompt = {"node-1":{"inputs":{"width":["source",0]}}}
            result = self.node_class.execute(**self.execute_kwargs(latent_type="latent_auto",
                width=1008, height=664, batch_size=1, resolution_intent=intent))
            self.assertEqual(result.values[:2], (1008,672))
            with patch.object(self.aztoolkit.torch, "zeros") as zeros:
                with self.assertRaisesRegex(ValueError, "linked width"):
                    self.node_class.execute(**self.execute_kwargs(latent_type="latent_auto",
                        width=1000, height=664, resolution_intent=intent))
                zeros.assert_not_called()

    def test_invalid_intent_and_incompatible_fixed_lock_do_not_allocate(self):
        with patch.object(self.aztoolkit.torch, "zeros") as zeros:
            for intent in ('{}', '{"v":1,"lock":"unknown","action":{}}',
                           json.dumps({"v":1,"lock":"width","target":1000,
                                       "action":{"kind":"pair","width":1000,"height":768}})):
                with self.subTest(intent=intent), self.assertRaises(ValueError):
                    self.node_class.execute(**self.execute_kwargs(latent_type="latent_128x16",
                        width=1000, height=768, resolution_intent=intent))
            zeros.assert_not_called()

    def test_execute_applies_backend_fallback_to_new_tensor_dimensions(self):
        with (
            patch.object(
                self.aztoolkit,
                "apply_backend_auto_detect_fallback",
                return_value=(640, 640),
            ) as fallback,
        ):
            result = self.node_class.execute(
                **self.execute_kwargs(auto_detect=True, input_image=FakeImage((1, 600, 800, 3)))
            )

        self.assertIsNone(result.ui)
        fallback.assert_called_once()
        self.assertEqual(result.values[:2], (640, 640))
        self.assertEqual(result.values[4]["samples"]["shape"], [2, 4, 80, 80])

    def test_unacknowledged_frontend_observation_runs_backend_automation(self):
        for marker, width, height in (("backend", 800, 600), ("backend", 512, 512), ("frontend", 1600, 1200)):
            with self.subTest(marker=marker, width=width):
                result = self.node_class.execute(**self.execute_kwargs(
                    width=width, height=height, auto_detect=True, auto_detect_source=marker,
                    auto_detect_width=800, auto_detect_height=600, input_image=FakeImage((1,600,800,3)),
                    auto_resize_on_change=True, upscale_value=2))
                self.assertEqual(result.values[:3], (1600,1200,2))

    def test_restored_acknowledgment_preserves_saved_output_only_for_matching_tensor(self):
        for marker, raw, expected in (
            ("frontend", (800, 600), (1024, 768)),
            ("backend", (800, 600), (1600, 1200)),
            ("frontend", (640, 480), (1600, 1200)),
            ("frontend-empty", (0, 0), (1024, 768)),
        ):
            with self.subTest(marker=marker, raw=raw):
                result = self.node_class.execute(**self.execute_kwargs(
                    width=1024, height=768, auto_detect=True, auto_detect_source=marker,
                    auto_detect_width=raw[0], auto_detect_height=raw[1],
                    input_image=FakeImage((1, 600, 800, 3)),
                    auto_resize_on_change=True, upscale_value=2))
                self.assertEqual(result.values[:3], (*expected, 2))
                self.assertEqual(result.values[4]["samples"]["shape"],
                                 [2, 4, expected[1] // 8, expected[0] // 8])

    def test_auto_detect_fallback_matches_native_commit_bounds_for_both_latent_formats(self):
        for latent, minimum, channels in (("latent_4x8",8,4),("latent_128x16",16,128)):
            for scale, expected in ((0,minimum),(100,32768)):
                with self.subTest(latent=latent,scale=scale):
                    result = self.node_class.execute(**self.execute_kwargs(
                        auto_detect=True,input_image=FakeImage((1,512,512,3)),
                        auto_resize_on_change=True,upscale_value=scale,latent_type=latent,batch_size=1))
                    self.assertEqual(result.values[:3], (expected,expected,scale))
                    self.assertEqual(result.values[4]["samples"]["shape"],[1,channels,expected//minimum,expected//minimum])

    def test_execute_skips_duplicate_fallback_when_frontend_matches_tensor(self):
        with patch.object(self.aztoolkit, "apply_backend_auto_detect_fallback") as fallback:
            result = self.node_class.execute(
                **self.execute_kwargs(
                    auto_detect=True,
                    auto_detect_source="frontend",
                    auto_detect_width=800,
                    auto_detect_height=600,
                    width=800,
                    height=600,
                    input_image=FakeImage((1, 600, 800, 3)),
                )
            )

        fallback.assert_not_called()
        self.assertEqual(result.values[:2], (800, 600))

    def test_stale_empty_marker_cannot_suppress_a_nonempty_queued_gallery(self):
        self.node_class.hidden = SimpleNamespace(unique_id="node-1", prompt={
            "node-1": {"inputs": {"input_image": ["gallery", 0]}},
            "gallery": {"class_type": "LocalImageGallery", "inputs": {"selected_image": "new.png"}},
        })
        result = self.node_class.execute(**self.execute_kwargs(
            auto_detect=True, auto_detect_source="frontend-empty",
            input_image=FakeImage((1, 600, 800, 3))))
        self.assertEqual(result.values[:2], (800, 600))
        self.assertEqual(result.values[4]["samples"]["shape"], [2, 4, 75, 100])

    def test_execute_skips_detection_when_frontend_source_is_explicitly_empty(self):
        with (
            patch.object(self.aztoolkit, "apply_backend_auto_detect_fallback") as fallback,
        ):
            result = self.node_class.execute(
                **self.execute_kwargs(
                    auto_detect=True,
                    auto_detect_source="frontend-empty",
                    width=512,
                    height=384,
                    input_image=FakeImage((1, 600, 800, 3)),
                )
            )

        self.assertIsNone(result.ui)
        fallback.assert_not_called()
        self.assertEqual(result.values[:2], (512, 384))


if __name__ == "__main__":
    unittest.main()
