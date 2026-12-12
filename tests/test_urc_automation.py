import pytest
from core.auto_detect import calculate_automation
from core.resolution_math import resolve_size


def test_visible_feasible_fit_then_resize_with_fixed_width():
    presets = [
        {"group": "Display", "name": "Incompatible", "width": 1920, "height": 1080},
        {"group": "Hidden", "name": "Hidden", "width": 1000, "height": 1000, "isHidden": True},
        {"group": "Custom", "name": "Flipped", "width": 1200, "height": 1000},
    ]
    result = calculate_automation("auto_detect", [1000, 800], 8, "width", 1000,
                                  detected=(1920, 1080), fit=True, resize=True, presets=presets,
                                  rescale_mode="manual", upscale_value=.5)
    assert (result["width"], result["height"]) == (1000, 600)
    assert [s["kind"] for s in result["resolution_action"]["steps"]] == ["detect", "preset", "resize"]
    assert resolve_size([1000, 600], 8, result["resolution_action"], "width", 1000) == (1000, 600)
    assert result["selected_preset_identity"] is None


def test_no_feasible_fit_skips_automatic_but_rejects_manual():
    presets = [{"group": "Display", "name": "Full HD", "width": 1920, "height": 1080}]
    result = calculate_automation("auto_detect", [1000, 800], 8, "width", 1000,
                                  detected=(1920, 1080), fit=True, resize=True, presets=presets,
                                  rescale_mode="manual", upscale_value=.5)
    assert result["skipped"] == ["Fit"]
    assert (result["width"], result["height"]) == (1000, 536)
    with pytest.raises(ValueError, match="No visible preset"):
        calculate_automation("auto_fit", [1000, 800], 8, "width", 1000, presets=presets)


def test_all_locked_automatic_is_noop_even_without_presets():
    result = calculate_automation("auto_detect", [1024, 768], 16, "all", [1024, 768],
                                  detected=(1920, 1080), fit=True, resize=True)
    assert (result["width"], result["height"]) == (1024, 768)
    assert result["resolution_action"]["steps"] == []
    assert result["skipped"] == ["Detect"]


def test_applied_resize_replays_frozen_factor_not_live_output_setting():
    result = calculate_automation("auto_resize", [1000, 664], 8,
                                  rescale_mode="manual", upscale_value=.5)
    assert result["resolution_action"]["steps"] == [{"kind": "resize", "factor": .5, "width": 500, "height": 332}]
    assert (result["width"], result["height"]) == (496, 328)
    assert resolve_size([result["width"], result["height"]], 16, result["resolution_action"]) == (496, 336)


def test_combined_automation_preserves_nominal_scaled_candidate_on_effective_grid():
    result = calculate_automation("auto_detect", [512, 512], 8, detected=(1900, 1070),
                                  fit=True, resize=True,
                                  presets=[{"group": "Display", "name": "Full HD", "width": 1920, "height": 1080}],
                                  rescale_mode="manual", upscale_value=.5)
    assert result["resolution_action"]["steps"][-1] == {"kind": "resize", "factor": .5, "width": 960, "height": 540}
    assert (result["width"], result["height"]) == (960, 536)
    assert resolve_size([960, 536], 16, result["resolution_action"]) == (960, 544)
    actual = calculate_automation("auto_detect", [512, 512], 16, detected=(1900, 1070),
                                  fit=True, resize=True,
                                  presets=[{"group": "Display", "name": "Full HD", "width": 1920, "height": 1080}],
                                  rescale_mode="manual", upscale_value=.5)
    assert (actual["width"], actual["height"]) == (960, 544)
    assert actual["resolution_action"]["steps"][-1] == result["resolution_action"]["steps"][-1]


def test_replay_recomputes_resize_only_when_prior_preset_is_rejected():
    result = calculate_automation("auto_detect", [64, 64], 8, "mp", 4096, detected=(32, 56),
                                  fit=True, resize=True,
                                  presets=[{"group": "Custom", "name": "Almost square", "width": 56, "height": 72}],
                                  rescale_mode="manual", upscale_value=.5)
    assert (result["width"], result["height"]) == (56, 72)
    skipped = []
    assert resolve_size([56, 72], 16, result["resolution_action"], "mp", 4096, skipped=skipped) == (48, 80)
    assert skipped == ["Fit"]


@pytest.mark.parametrize("divisor,expected", [(8,(496,328)), (16,(496,336))])
def test_detection_resize_uses_raw_source_not_intermediate_grid(divisor,expected):
    result = calculate_automation("auto_detect", [512,512], divisor, detected=(1000,664),
                                  resize=True,rescale_mode="manual",upscale_value=.5)
    assert (result["width"],result["height"]) == expected
    assert result["resolution_action"]["steps"][-1] == {"kind":"resize","factor":.5,"width":500,"height":332}
