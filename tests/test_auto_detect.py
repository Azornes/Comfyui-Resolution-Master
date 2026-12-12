import json
import math
import pytest

from core.auto_detect import (calculate_automation, calculate_rescale_factor,
    calculate_target_resolution_from_scale, normalize_calculation_dimension, visible_presets)


@pytest.mark.parametrize("mode,factor,target,mp,expected", [
    ("manual", 1.5, 1080, 2, (960,720)),
    ("megapixels", 1, 1080, 4, (2000,2000)),
    ("resolution", 1, 720, 2, (1280,720)),
])
def test_resize_modes(mode, factor, target, mp, expected):
    base = {"manual": [640,480], "megapixels": [1000,1000], "resolution": [1920,1080]}[mode]
    result = calculate_automation("auto_resize", base, 8, rescale_mode=mode,
                                 upscale_value=factor, target_resolution=target, target_megapixels=mp)
    assert (result["width"], result["height"]) == expected
    assert result["rescale_factor"] == calculate_rescale_factor(*expected, mode, factor, target, mp)


@pytest.mark.parametrize("value", [float("nan"), float("inf"), None, "bad", True, [], "0x10"])
def test_numeric_defaults(value):
    assert calculate_rescale_factor(512,512,"manual",value,1080,2) == 1
    assert calculate_rescale_factor(512,512,"megapixels",1,1080,value) == math.sqrt(2e6/(512*512))


def test_numeric_limits_and_factor_semantics():
    assert calculate_rescale_factor(512,512,"manual",0,1080,2) == 0
    assert calculate_rescale_factor(512,512,"manual",1e308,1080,2) == 100
    assert calculate_rescale_factor(512,512,"megapixels",1,1080,1e308) == math.sqrt(1e9/(512*512))
    assert calculate_rescale_factor(512,512,"resolution",1,-10**400,2) == math.sqrt((1080*(16/9)*1080)/(512*512))
    assert calculate_rescale_factor(512,512,"manual",10**400,1080,2) == 1
    assert calculate_rescale_factor(512,512,"manual",10**300,1080,2) == 100
    assert math.isclose(calculate_rescale_factor(64,64,"resolution",1,32768,2),32768*4/3/64)
    with pytest.raises(ValueError):
        normalize_calculation_dimension(10**400)
    with pytest.raises(ValueError):
        calculate_target_resolution_from_scale(512,512,10**400)
    assert calculate_target_resolution_from_scale(512,512,2) == 768


def test_equivalent_resize_uses_same_factor_at_grid_midpoint():
    factor = calculate_rescale_factor(40, 40, "resolution", 1, 507, 2)
    result = calculate_automation("auto_resize", [40, 40], 8, rescale_mode="resolution", target_resolution=507)
    assert result["resolution_action"]["steps"][0]["width"] == 40 * factor == 676
    assert (result["width"], result["height"]) == (672, 672)


def test_visible_presets_supports_old_native_payload_without_model_policy():
    entries = {"Old custom": {"width": 915, "height": 1144}}
    config = {"__resolutionMasterConfigVersion": 1,
              "__resolutionMasterProfile": {"strategy": "flux_like"},
              "__resolutionMasterPresets": entries}
    for payload in (entries, config):
        assert visible_presets(json.dumps(payload)) == [{"width": 915,"height":1144,"name":"Old custom","group":""}]
    assert visible_presets("not-json") == []
    assert visible_presets("false") == []


def test_matching_prefers_area_and_native_orientation_and_excludes_invalid_entries():
    presets = [{"group":"A","name":"Small","width":1200,"height":800},
               {"group":"B","name":"Large","width":1500,"height":1000}]
    for entries in (presets, list(reversed(presets))):
        assert calculate_automation("auto_fit",[1600,1000],8,presets=entries)["selected_preset_identity"] == ["B","Large"]
    presets = [{"group":"A","name":"Landscape","width":1152,"height":896},
               {"group":"B","name":"Portrait","width":896,"height":1152},
               {"group":"C","name":"Hidden","width":900,"height":1150,"isHidden":True},
               {"width":0,"height":512}, "invalid"]
    result = calculate_automation("auto_fit",[900,1150],8,presets=presets)
    assert result["selected_preset_identity"] == ["B","Portrait"]
    result = calculate_automation("auto_fit",[900,1150],8,presets=presets[:1])
    assert (result["width"],result["height"]) == (896,1152)
    assert result["selected_preset_identity"] is None
