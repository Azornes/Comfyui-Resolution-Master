"""Direct MODEL admission and allocation against the pinned native runtime.

Run in the existing Linux image with --cpu. The same real model factory is
registered as the native integration fixture; no checkpoints or server needed.
"""
import math
from pathlib import Path
import runpy
from unittest.mock import patch

import comfy.options
comfy.options.enable_args_parsing()

import pytest
import torch
from comfy import model_management as mm
import aztoolkit as product

fixture = runpy.run_path(str(Path(__file__).parent / "browser" / "native-latent.py"),
                         run_name="rtc_native_model_fixture")
model_factory = fixture["MLIContractModel"]()
patch_factory = fixture["MLIContractPatch"]()

# Independently specified model admissions, including equal geometry but
# different exact native model/configuration classes.
families = (
    ("sd15", 4, 8, 2), ("sd20", 4, 8, 2), ("sdxl", 4, 8, 2),
    ("refiner", 4, 8, 2), ("playground", 4, 8, 2), ("sd3", 16, 8, 2),
    ("flux", 16, 8, 2), ("flux2", 128, 16, 2), ("hidream", 16, 8, 2),
    ("zimage", 16, 8, 2), ("qwen", 16, 8, 3), ("krea", 16, 8, 3),
    ("qwen21", 64, 16, 2),
)
cpu = torch.device("cpu")


def check(model, channels, grid, rank, default_dtype):
    spec = product.resolve_auto_latent(model)
    temporal = 4 if rank == 3 else 1
    assert (spec.channels, spec.downscale, spec.rank, spec.temporal, spec.default_dtype) == (
        channels, grid, rank, temporal, default_dtype), spec
    shape = [2, channels] + ([1] if rank == 3 else []) + [48 // grid, 64 // grid]
    dtype = torch.float64 if default_dtype else torch.float16
    required = math.prod(shape) * (torch.finfo(dtype).bits // 8)
    with patch.object(mm, "intermediate_dtype", return_value=torch.float16), \
         patch.object(torch, "get_default_dtype", return_value=torch.float64), \
         patch.object(mm, "get_free_memory", return_value=required) as free:
        result = product.allocate_empty_latent(64, 48, 2, spec, cpu)
        tensor = result["samples"]
        assert list(tensor.shape) == shape and tensor.dtype == dtype and tensor.device == cpu
        assert tensor.numel() * tensor.element_size() == required
        assert not torch.count_nonzero(tensor)
        assert result["downscale_ratio_spacial"] == grid
        assert result.get("downscale_ratio_temporal") == (temporal if rank == 3 else None)
        free.assert_called_once_with(cpu)
        free.return_value = required - 1
        with patch.object(torch, "zeros") as zeros, pytest.raises(ValueError, match="empty latent requires"):
            try:
                product.allocate_empty_latent(64, 48, 2, spec, cpu)
            finally:
                zeros.assert_not_called()
    if model is not None:
        assert spec.model_family and spec.format_family
    return spec


for family, channels, grid, rank in families:
    model = model_factory.run(family)[0]
    check(model, channels, grid, rank, family in ("flux2", "qwen21"))
    print("NATIVE_MODEL_ADMITTED", family)

check(None, 4, 8, 2, False)
for kind, channels, grid, dtype, expected_format in (
    ("flux", 16, 8, False, "Flux"), ("flux2", 128, 16, True, "Flux2"),
    ("sd15-d4", 4, 4, False, "SD15"),
):
    model = patch_factory.run(model_factory.run("sd15")[0], kind)[0]
    spec = check(model, channels, grid, 2, dtype)
    assert (spec.model_family, spec.format_family) == ("SD15", expected_format)

for family, kind, message in (
    ("wan", "none", "model role"), ("audio", "none", "model role"),
    ("svd", "none", "model role"), ("sv3d", "none", "model role"),
    ("svd", "flux2", "model role"), ("unknown", "none", "model role"),
    ("unknown", "flux", "model role"), ("qwen", "flux", "role/rank"),
    ("sd15", "unknown-format", "format"), ("sd15", "missing", "could not read"),
    ("sd15", "invalid", "positive integer"), ("sd15", "throw", "could not read"),
):
    model = patch_factory.run(model_factory.run(family)[0], kind)[0]
    with pytest.raises(ValueError, match=message):
        product.resolve_auto_latent(model)

print("NATIVE_MODEL_CONTRACT_PASS")
