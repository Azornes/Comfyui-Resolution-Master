"""Optional logger configuration must not prevent the extension from loading."""
import importlib.util
from pathlib import Path

import pytest


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("broken", {}),
        ("null", {}),
        ("[]", {}),
        ('{"a": 42, "b": null, "c": {}, "d": "unknown", "e": "__members__"}', {}),
        ('{"a": "debug", "b": false, "c": "WARN", "d": "none"}',
         {"a": 10, "c": 30, "d": 100}),
    ],
)
def test_optional_logger_module_levels(monkeypatch, raw, expected):
    monkeypatch.setenv("AZLOGS_MODULE_LEVELS", raw)
    monkeypatch.setenv("AZLOGS_USE_COLORS", "false")
    path = Path(__file__).resolve().parents[1] / "core/log_system/logger.py"
    spec = importlib.util.spec_from_file_location("rcr_logger_config_test", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)

    assert module.logger.config["module_settings"] == expected
    assert module.logger.config["use_colors"] is False
    assert module.DEFAULT_CONFIG["module_settings"] == {}
