import json
import math
import unittest

from core.auto_detect import (
    CALCULATION_CONFIG_VERSION,
    CALCULATION_CONFIG_VERSION_KEY,
    CALCULATION_PRESETS_KEY,
    CALCULATION_PROFILE_KEY,
    CALCULATION_STRATEGIES,
    LEGACY_MODEL_PROFILES,
    apply_auto_resize,
    apply_auto_snap,
    apply_custom_calculation,
    calculate_rescale_factor,
    calculate_scaled_dimensions,
    calculate_resolution,
    calculate_target_resolution_from_scale,
    find_closest_preset,
    load_calculation_config,
    normalize_calculation_dimension,
)


class ScalingSnapTests(unittest.TestCase):
    def test_snap_only_rounds_each_dimension(self):
        self.assertEqual(calculate_scaled_dimensions(1000, 600, 1.23, False, True, 64), {"width": 1216, "height": 768})
        self.assertEqual(calculate_scaled_dimensions(1000, 600, 0, False, True, 64), {"width": 64, "height": 64})

    def test_ratio_and_snap_preserve_both_constraints(self):
        for width, height, scale, snap in [(1920, 1080, 0.5, 64), (1080, 1920, 1.3, 32), (1000, 600, 0.01, 64), (1359, 1472, 1.2, 16)]:
            with self.subTest(width=width, height=height, scale=scale, snap=snap):
                result = calculate_scaled_dimensions(width, height, scale, True, True, snap)
                self.assertEqual(result["width"] % snap, 0)
                self.assertEqual(result["height"] % snap, 0)
                self.assertEqual(result["width"] * height, result["height"] * width)
        self.assertEqual(calculate_scaled_dimensions(1920, 1080, 0.5, True, True, 64), {"width": 1024, "height": 576})

    def test_all_scaling_modes_and_auto_detect_honor_snap(self):
        for action in ("auto_resize", "auto_detect"):
            for mode in ("manual", "resolution", "megapixels"):
                result = calculate_resolution(action, 1920, 1080, auto_resize_on_change=True, preserve_scaling_ratio=True, preserve_scaling_snap=True, snap_value=64, upscale_value=0.5, rescale_mode=mode)
                self.assertEqual(result["width"] % 64, 0)
                self.assertEqual(result["height"] % 64, 0)
                self.assertEqual(result["width"] * 9, result["height"] * 16)

    def test_resize_rounding_and_constraints(self):
        for width, height, scale, ratio, snap, expected in (
            (65, 67, 0.5, False, False, (32, 34)),
            (12, 8, 0.625, True, False, (6, 4)),
            (96, 160, 1, False, True, (128, 192)),
            (1000, 600, 0, False, False, (1, 1)),
        ):
            with self.subTest(width=width, height=height, scale=scale):
                result = calculate_resolution('auto_resize', width, height, rescale_mode='manual', upscale_value=scale, preserve_scaling_ratio=ratio, preserve_scaling_snap=snap)
                self.assertEqual((result['width'], result['height']), expected)

    def test_safe_integer_and_exact_ratio_resize_boundaries(self):
        for width in (2**53-1, 2**53-3):
            for preserve_ratio in (False, True):
                self.assertEqual(calculate_scaled_dimensions(width, 1, 1, preserve_ratio, True, 1), {"width": width, "height": 1})
        self.assertEqual(calculate_scaled_dimensions(15,10,0.5,True,True,1), {"width":9,"height":6})
        with self.assertRaises(ValueError):
            calculate_scaled_dimensions(2**53-1,1,1,True,True,64)

    def test_disabled_snap_preserves_existing_scaling(self):
        self.assertEqual(calculate_scaled_dimensions(1000, 600, 1.23, False), {"width": 1230, "height": 738})


class InvalidCalculationInputTests(unittest.TestCase):
    def test_non_finite_input_uses_existing_defaults(self):
        result = calculate_resolution('auto_resize', float('inf'), float('nan'), rescale_mode='manual', upscale_value=float('inf'))
        self.assertEqual(result, {'width': 1, 'height': 1, 'rescale_factor': 1.0})

    def test_execution_and_api_share_scaling_normalization(self):
        for mode, upscale, resolution, mp in (("manual", float("inf"), 1080, 2), ("resolution", 1, -720, 2), ("megapixels", 1, 1080, float("nan"))):
            with self.subTest(mode=mode):
                result = calculate_resolution("rescale", 640, 480, rescale_mode=mode, upscale_value=upscale, target_resolution=resolution, target_megapixels=mp)
                self.assertEqual(calculate_rescale_factor(640, 480, mode, upscale, resolution, mp), result["rescale_factor"])
        self.assertAlmostEqual(calculate_rescale_factor(640, 480, "resolution", 1, -720, 2), math.sqrt((16 / 9) / (640 * 480)))

    def test_zero_and_tiny_scale_are_positive_before_every_model_strategy(self):
        for scale in (0, 1e-12):
            for category in LEGACY_MODEL_PROFILES:
                for snap in (False, True):
                    with self.subTest(scale=scale, category=category, snap=snap):
                        result = calculate_resolution("auto_detect", 512, 512,
                            auto_resize_on_change=True, auto_snap_on_change=snap,
                            use_custom_calc=True, selected_category=category,
                            rescale_mode="manual", upscale_value=scale)
                        self.assertGreaterEqual(result["width"], 1)
                        self.assertGreaterEqual(result["height"], 1)

    def test_numeric_defaults_bounds_and_unsafe_calculated_dimensions(self):
        for value in (float("nan"), float("inf"), None, "bad", True, [], "0x10"):
            self.assertEqual(calculate_rescale_factor(512, 512, "manual", value, 1080, 2), 1)
            self.assertEqual(calculate_rescale_factor(512, 512, "megapixels", 1, 1080, value), math.sqrt(2e6/(512*512)))
        self.assertEqual(calculate_rescale_factor(512, 512, "manual", 0, 1080, 2), 0)
        self.assertEqual(calculate_rescale_factor(512, 512, "manual", 1e308, 1080, 2), 100)
        self.assertEqual(calculate_rescale_factor(512, 512, "megapixels", 1, 1080, 1e308), math.sqrt(1e9/(512*512)))
        self.assertEqual(calculate_rescale_factor(512, 512, "resolution", 1, -10**400, 2), math.sqrt((1080*(16/9)*1080)/(512*512)))
        self.assertEqual(calculate_rescale_factor(512, 512, "manual", 10**400, 1080, 2), 1)
        self.assertEqual(calculate_rescale_factor(512, 512, "manual", 10**300, 1080, 2), 100)
        with self.assertRaises(ValueError):
            calculate_scaled_dimensions(512, 512, 1e308, False)
        with self.assertRaises(ValueError):
            calculate_scaled_dimensions(512, 512, 10**400, False)
        with self.assertRaises(ValueError):
            calculate_resolution("rescale", 10**400, 512)
        with self.assertRaises(ValueError):
            calculate_target_resolution_from_scale(512, 512, 10**400)

    def test_invalid_profile_keys_do_not_break_calculation(self):
        self.assertEqual(apply_custom_calculation(640, 480, [], {}), {'width': 640, 'height': 480})
        self.assertEqual(apply_custom_calculation(640, 480, 'Standard', {}, {'strategy': ['bad']}), {'width': 640, 'height': 480})


class FindClosestPresetTests(unittest.TestCase):
    def test_equal_aspect_ratio_uses_pixel_count_tiebreaker(self):
        presets = {
            "small": {"width": 1200, "height": 800},
            "large": {"width": 1500, "height": 1000},
        }

        closest = find_closest_preset(1600, 1000, presets)

        self.assertEqual(closest, {"name": "large", "width": 1500, "height": 1000})

    def test_selection_is_independent_of_preset_order(self):
        presets = {
            "A": {"width": 402, "height": 400},
            "B": {"width": 759, "height": 750},
            "C": {"width": 1021, "height": 1000},
        }

        forward = find_closest_preset(1000, 1000, presets)
        reversed_order = find_closest_preset(1000, 1000, dict(reversed(list(presets.items()))))

        self.assertEqual(forward, reversed_order)
        self.assertEqual(forward["name"], "B")

    def test_flipped_orientation_can_be_selected(self):
        presets = {"landscape": {"width": 1000, "height": 700}}

        closest = find_closest_preset(700, 1000, presets)

        self.assertEqual(closest, {"name": "landscape", "width": 700, "height": 1000})

    def test_native_orientation_name_wins_over_flipped_duplicate(self):
        presets = {
            "landscape": {"width": 1152, "height": 896},
            "portrait": {"width": 896, "height": 1152},
        }

        closest = find_closest_preset(900, 1150, presets)

        self.assertEqual(closest, {"name": "portrait", "width": 896, "height": 1152})

    def test_invalid_presets_are_ignored(self):
        presets = {
            "not-an-object": "1024x1024",
            "zero": {"width": 0, "height": 1024},
            "invalid": {"width": "wide", "height": 1024},
        }

        self.assertIsNone(find_closest_preset(1000, 1000, presets))

    def test_hidden_presets_are_ignored(self):
        presets = {
            "hidden-square": {"width": 1024, "height": 1024, "isHidden": True},
            "visible-landscape": {"width": 1216, "height": 832, "isHidden": False},
        }

        closest = find_closest_preset(1200, 800, presets)

        self.assertEqual(
            closest,
            {"name": "visible-landscape", "width": 1216, "height": 832},
        )
        self.assertIsNone(
            find_closest_preset(
                1000,
                1000,
                {"hidden": {"width": 1024, "height": 1024, "isHidden": True}},
            )
        )


class PresetLoadingTests(unittest.TestCase):
    def test_load_calculation_config_accepts_only_json_objects(self):
        self.assertEqual(
            load_calculation_config('{"square": {"width": 512, "height": 512}}'),
            ({"square": {"width": 512, "height": 512}}, None),
        )
        self.assertEqual(load_calculation_config(None), ({}, None))
        for invalid in ("[]", "not-json"):
            with self.subTest(invalid=invalid):
                self.assertEqual(load_calculation_config(invalid), ({}, {}))

    def test_calculation_config_extracts_profile_and_presets(self):
        config_json = json.dumps(
            {
                CALCULATION_CONFIG_VERSION_KEY: CALCULATION_CONFIG_VERSION,
                CALCULATION_PROFILE_KEY: {
                    "strategy": "closest_preset",
                    "options": {},
                },
                CALCULATION_PRESETS_KEY: {
                    "square": {"width": 1024, "height": 1024},
                },
            }
        )

        presets, profile = load_calculation_config(config_json)

        self.assertEqual(presets["square"]["width"], 1024)
        self.assertEqual(profile["strategy"], "closest_preset")


class CalculationStrategyRegistryTests(unittest.TestCase):
    def test_versioned_missing_invalid_or_unknown_profile_never_uses_legacy(self):
        for profile in (None, {}, {"strategy": ""}, {"strategy": "unknown"}, "bad", []):
            for action in ("custom_calc", "auto_detect"):
                with self.subTest(profile=profile, action=action):
                    config = json.dumps({CALCULATION_CONFIG_VERSION_KEY: 1,
                        CALCULATION_PROFILE_KEY: profile, CALCULATION_PRESETS_KEY: {}})
                    result = calculate_resolution(action, 100, 100,
                        selected_category="Flux", use_custom_calc=True, presets_json=config)
                    self.assertEqual((result["width"], result["height"]), (100, 100))
        for invalid in (True, 2, "1", None, {"invalid": True}):
            config = json.dumps({CALCULATION_CONFIG_VERSION_KEY: invalid,
                CALCULATION_PROFILE_KEY: LEGACY_MODEL_PROFILES["Flux"]})
            self.assertEqual(load_calculation_config(config), ({}, {}))
        for malformed in ("[]", "not-json", json.dumps({CALCULATION_CONFIG_VERSION_KEY: 1})):
            result = calculate_resolution("custom_calc", 100, 100,
                selected_category="Flux", presets_json=malformed)
            self.assertEqual((result["width"], result["height"]), (100, 100))

    def test_legacy_named_preset_and_saved_exact_versioned_dimensions_are_preserved(self):
        presets = {CALCULATION_CONFIG_VERSION_KEY: {"width": 915, "height": 1144}}
        self.assertEqual(load_calculation_config(json.dumps(presets)), (presets, None))
        for config in (presets, {CALCULATION_CONFIG_VERSION_KEY: 1,
                CALCULATION_PROFILE_KEY: {"strategy": "closest_preset", "options": {}},
                CALCULATION_PRESETS_KEY: presets}):
            result = calculate_resolution("custom_calc", 915, 1144,
                selected_category="SDXL", presets_json=json.dumps(config))
            self.assertEqual((result["width"], result["height"]), (915, 1144))

    def test_current_profile_and_legacy_rules_use_same_shared_strategy(self):
        presets = {"wide": {"width": 1216, "height": 832},
                   "square": {"width": 1024, "height": 1024},
                   "hidden": {"width": 100, "height": 100, "isHidden": True}}
        for category, profile in LEGACY_MODEL_PROFILES.items():
            current = json.dumps({CALCULATION_CONFIG_VERSION_KEY: 1,
                CALCULATION_PROFILE_KEY: profile, CALCULATION_PRESETS_KEY: presets})
            for action in ("custom_calc", "auto_detect"):
                for w, h in ((100, 100), (1623, 2464), (800, 1200), (6000, 4000)):
                    with self.subTest(category=category, action=action, size=(w, h)):
                        params = dict(selected_category=category, use_custom_calc=True)
                        self.assertEqual(calculate_resolution(action, w, h, presets_json=current, **params),
                            calculate_resolution(action, w, h, presets_json=json.dumps(presets), **params))

    def test_every_legacy_profile_uses_a_registered_strategy(self):
        for category, profile in LEGACY_MODEL_PROFILES.items():
            with self.subTest(category=category):
                self.assertIn(profile["strategy"], CALCULATION_STRATEGIES)

    def test_profile_can_enable_a_future_category_without_backend_branch(self):
        config_json = json.dumps(
            {
                CALCULATION_CONFIG_VERSION_KEY: CALCULATION_CONFIG_VERSION,
                CALCULATION_PROFILE_KEY: {
                    "strategy": "closest_preset",
                    "options": {},
                },
                CALCULATION_PRESETS_KEY: {
                    "landscape": {"width": 1216, "height": 832},
                },
            }
        )

        result = calculate_resolution(
            "custom_calc",
            800,
            1200,
            selected_category="Future Model",
            presets_json=config_json,
        )

        self.assertEqual((result["width"], result["height"]), (832, 1216))


class ScalingTests(unittest.TestCase):
    def test_rescale_factor_modes(self):
        self.assertEqual(calculate_rescale_factor(640, 480, "manual", 1.5, 1080, 2.0), 1.5)
        self.assertEqual(calculate_rescale_factor(1000, 1000, "megapixels", 1.0, 1080, 4.0), 2.0)
        self.assertTrue(
            math.isclose(
                calculate_rescale_factor(1920, 1080, "resolution", 1.0, 1080, 2.0),
                1.0,
            )
        )

    def test_output_intent_is_separate_from_actual_resize(self):
        for mode, factor, target, mp in (("manual", .5, 1080, 4), ("megapixels", 1, 1080, 4), ("resolution", 1, 1080, 4)):
            settings = dict(rescale_mode=mode, upscale_value=factor, target_resolution=target, target_megapixels=mp,
                            preserve_scaling_ratio=True, preserve_scaling_snap=True, snap_value=64)
            result = calculate_resolution("rescale", 1920, 1080, **settings)
            self.assertEqual((result["width"],result["height"]), (1920,1080))
            expected = calculate_rescale_factor(1920,1080,mode,factor,target,mp)
            self.assertEqual(result["rescale_factor"],expected)
            resized = calculate_resolution("auto_resize",1920,1080,**settings)
            detected = calculate_resolution("auto_detect",1920,1080,auto_resize_on_change=True,**settings)
            self.assertEqual(resized,detected)
            self.assertEqual(resized["width"] % 64,0)
            self.assertEqual(resized["height"] % 64,0)
            self.assertEqual(resized["rescale_factor"],calculate_rescale_factor(resized["width"],resized["height"],mode,factor,target,mp))
        self.assertAlmostEqual(calculate_rescale_factor(64,64,"resolution",1,32768,2),32768*4/3/64)

    def test_auto_resize_supports_each_mode(self):
        self.assertEqual(apply_auto_resize(640, 480, "manual", 1.5, 1080, 2.0, False), {"width": 960, "height": 720})
        self.assertEqual(
            apply_auto_resize(1000, 1000, "megapixels", 1.0, 1080, 4.0, False),
            {"width": 2000, "height": 2000},
        )
        self.assertEqual(
            apply_auto_resize(1920, 1080, "resolution", 1.0, 720, 2.0, False),
            {"width": 1280, "height": 720},
        )

    def test_preserve_ratio_returns_an_exact_reduced_ratio(self):
        result = apply_auto_resize(1000, 600, "manual", 1.5, 1080, 2.0, True)

        self.assertEqual(result["width"] * 3, result["height"] * 5)
        self.assertGreater(result["width"], 1000)

    def test_snap_never_returns_zero(self):
        self.assertEqual(apply_auto_snap(1, 31, 64), {"width": 64, "height": 64})

    def test_target_resolution_from_scale_uses_sixteen_by_nine_pixel_equivalent(self):
        self.assertEqual(calculate_target_resolution_from_scale(512, 512, 2.0), 768)

    def test_auto_resize_uses_identical_rescale_logic(self):
        # Verify that for different modes, apply_auto_resize scales exactly by calculate_rescale_factor
        width, height = 800, 600
        for mode in ("manual", "megapixels", "resolution"):
            upscale_value = 1.6
            target_resolution = 720
            target_megapixels = 1.2
            factor = calculate_rescale_factor(width, height, mode, upscale_value, target_resolution, target_megapixels)
            resized = apply_auto_resize(width, height, mode, upscale_value, target_resolution, target_megapixels, False)
            self.assertEqual(resized["width"], round(width * factor))
            self.assertEqual(resized["height"], round(height * factor))


class ModelCalculationTests(unittest.TestCase):
    def test_flux_applies_megapixel_dimension_and_multiple_constraints(self):
        self.assertEqual(
            apply_custom_calculation(4000, 2000, "Flux", {}),
            {"width": 2560, "height": 1280},
        )
        self.assertEqual(
            apply_custom_calculation(100, 100, "Flux", {}),
            {"width": 320, "height": 320},
        )

    def test_flux2_output_stays_within_bounds_and_uses_multiples_of_sixteen(self):
        result = apply_custom_calculation(8000, 4000, "Flux.2", {})

        self.assertLessEqual(max(result.values()), 3840)
        self.assertGreaterEqual(min(result.values()), 320)
        self.assertEqual(result["width"] % 16, 0)
        self.assertEqual(result["height"] % 16, 0)
        self.assertLessEqual(result["width"] * result["height"], 6_000_000)

    def test_flux_grid_rounding_never_exceeds_built_in_pixel_caps(self):
        for category, cap, multiple, maximum, examples in (
            ("Flux", 4_000_000, 32, 2560, ((1560, 2564), (1588, 2518), (1623, 2464))),
            ("Flux.2", 6_000_000, 16, 3840, ((1581, 3795), (1595, 3761), (1609, 3729))),
        ):
            for w, h in (*examples, (100, 100), (1, 32768), (32768, 32768)):
                with self.subTest(category=category, size=(w, h)):
                    result = apply_custom_calculation(w, h, category, {})
                    flipped = apply_custom_calculation(h, w, category, {})
                    self.assertEqual((result["width"], result["height"]), (flipped["height"], flipped["width"]))
                    self.assertTrue(all(320 <= value <= maximum and value % multiple == 0 for value in result.values()))
                    self.assertLessEqual(result["width"] * result["height"], cap)

    def test_flux_custom_cap_with_minimum_edge(self):
        profile = {"strategy": "flux_like", "options": {"max_megapixels": 0.12,
            "min_dimension": 320, "max_dimension": 2560, "multiple": 32}}
        for w, h, expected in ((320, 480, (320, 352)), (480, 320, (352, 320))):
            with self.subTest(size=(w, h)):
                result = apply_custom_calculation(w, h, "Flux", {}, profile)
                self.assertEqual((result["width"], result["height"]), expected)
                self.assertLessEqual(result["width"] * result["height"], 120000)

    def test_wan_clamps_small_inputs_and_uses_multiples_of_sixteen(self):
        result = apply_custom_calculation(100, 100, "WAN", {})

        self.assertEqual(result, {"width": 432, "height": 432})
        self.assertEqual(result["width"] % 16, 0)
        self.assertEqual(result["height"] % 16, 0)

    def test_qwen_scales_out_of_range_inputs_and_preserves_valid_inputs(self):
        self.assertEqual(
            apply_custom_calculation(100, 100, "Qwen-Image", {}),
            {"width": 768, "height": 768},
        )
        self.assertEqual(
            apply_custom_calculation(1024, 1024, "Qwen-Image", {}),
            {"width": 1024, "height": 1024},
        )
        self.assertEqual(
            apply_custom_calculation(3000, 3000, "Qwen-Image", {}),
            {"width": 2048, "height": 2048},
        )

    def test_preset_matched_model_selects_flipped_orientation(self):
        presets = {"landscape": {"width": 1216, "height": 832}}

        result = apply_custom_calculation(800, 1200, "HiDream Dev", presets)

        self.assertEqual(result, {"width": 832, "height": 1216})

    def test_z_image_turbo_uses_active_discrete_presets(self):
        presets = {
            "square": {"width": 1024, "height": 1024},
            "widescreen": {"width": 1280, "height": 720},
            "hidden-portrait": {"width": 896, "height": 1152, "isHidden": True},
            "custom-portrait": {"width": 832, "height": 1248, "isCustom": True},
        }

        self.assertEqual(
            apply_custom_calculation(1260, 730, "ZImageTurbo", presets),
            {"width": 1280, "height": 720},
        )
        self.assertEqual(
            apply_custom_calculation(810, 1220, "ZImageTurbo", presets),
            {"width": 832, "height": 1248},
        )
        self.assertEqual(
            apply_custom_calculation(900, 1200, "ZImageTurbo", {}),
            {"width": 900, "height": 1200},
        )

    def test_unknown_category_leaves_dimensions_unchanged(self):
        self.assertEqual(
            apply_custom_calculation(1024, 768, "Unknown Model", {}),
            {"width": 1024, "height": 768},
        )


class CalculateResolutionTests(unittest.TestCase):
    def test_auto_detect_applies_actions_in_documented_order(self):
        presets = json.dumps({"square": {"width": 512, "height": 512}})

        result = calculate_resolution(
            "auto_detect",
            1000,
            700,
            auto_fit_on_change=True,
            auto_resize_on_change=True,
            auto_snap_on_change=True,
            use_custom_calc=True,
            selected_category="Flux",
            snap_value=300,
            upscale_value=2.0,
            rescale_mode="manual",
            presets_json=presets,
        )

        self.assertEqual(result["width"], 896)
        self.assertEqual(result["height"], 896)
        self.assertEqual(result["selected_preset"], "square")
        self.assertEqual(result["rescale_factor"], 2.0)

    def test_single_actions_produce_expected_transformations(self):
        presets = json.dumps({"preset_1": {"width": 1024, "height": 768}})

        # auto_fit standalone vs auto_detect with auto_fit_on_change
        fit_res = calculate_resolution("auto_fit", 1000, 800, selected_category="Standard", presets_json=presets)
        auto_fit_res = calculate_resolution("auto_detect", 1000, 800, auto_fit_on_change=True, selected_category="Standard", presets_json=presets)
        self.assertEqual(fit_res["width"], 1024)
        self.assertEqual(fit_res["height"], 768)
        self.assertEqual(fit_res["selected_preset"], "preset_1")
        self.assertEqual(fit_res["width"], auto_fit_res["width"])
        self.assertEqual(fit_res["height"], auto_fit_res["height"])
        self.assertEqual(fit_res["selected_preset"], auto_fit_res["selected_preset"])

        # auto_snap standalone vs auto_detect with auto_snap_on_change
        snap_res = calculate_resolution("auto_snap", 500, 500, snap_value=64)
        auto_snap_res = calculate_resolution("auto_detect", 500, 500, auto_snap_on_change=True, snap_value=64)
        self.assertEqual(snap_res["width"], 512)
        self.assertEqual(snap_res["height"], 512)
        self.assertEqual(snap_res["width"], auto_snap_res["width"])
        self.assertEqual(snap_res["height"], auto_snap_res["height"])

        # custom_calc standalone vs auto_detect with use_custom_calc
        calc_res = calculate_resolution("custom_calc", 3000, 3000, selected_category="Flux")
        auto_calc_res = calculate_resolution("auto_detect", 3000, 3000, use_custom_calc=True, selected_category="Flux")
        self.assertEqual(calc_res["width"], 1984)
        self.assertEqual(calc_res["height"], 1984)
        self.assertEqual(calc_res["width"], auto_calc_res["width"])
        self.assertEqual(calc_res["height"], auto_calc_res["height"])

    def test_auto_fit_requires_selected_category(self):
        presets = json.dumps({"square": {"width": 512, "height": 512}})
        for action in ("auto_fit", "auto_detect"):
            with self.subTest(action=action):
                result = calculate_resolution(
                    action, 700, 1000, auto_fit_on_change=True,
                    selected_category="", presets_json=presets,
                )
                self.assertEqual((result["width"], result["height"]), (700, 1000))
                self.assertNotIn("selected_preset", result)

    def test_invalid_dimensions_are_normalized_to_positive_integers(self):
        result = calculate_resolution("rescale", "invalid", 0)

        self.assertEqual(result["width"], 1)
        self.assertEqual(result["height"], 1)

    def test_unsupported_action_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "Unsupported calculation action"):
            calculate_resolution("unknown-action", 512, 512)



class CalculationDimensionParityTests(unittest.TestCase):
    def test_dimension_normalization_and_snap_rounding_preserve_safe_integer_contract(self):
        maximum = 2**53 - 1
        for value, expected in ((512.9, 513), ("512.9", 513), ("5.129e2", 513), ("1024", 1024),
                                ("1_024", 1), ("１２８", 1), (True, 1), (0, 1), (maximum, maximum)):
            with self.subTest(value=value):
                self.assertEqual(normalize_calculation_dimension(value), expected)
                self.assertEqual(calculate_resolution("rescale", value, 512)["width"], expected)
        for value in ("1e308", "9007199254740992.0", 1e308, -1e308):
            with self.assertRaises(ValueError):
                normalize_calculation_dimension(value)
        for width in (maximum, maximum - 2):
            for ratio in (False, True):
                self.assertEqual(calculate_scaled_dimensions(width, 1, 1, ratio, True, 1),
                                 {"width": width, "height": 1})
        self.assertEqual(calculate_scaled_dimensions(15, 10, 0.5, True, True, 1), {"width": 9, "height": 6})


if __name__ == "__main__":
    unittest.main()
