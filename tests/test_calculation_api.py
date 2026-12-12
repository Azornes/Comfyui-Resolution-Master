import asyncio
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from core import calculation_api


class FakeRoutes:
    def __init__(self):
        self.post_handlers = {}

    def post(self, path):
        def register(handler):
            if path in self.post_handlers:
                raise AssertionError(f"Duplicate route: {path}")
            self.post_handlers[path] = handler
            return handler

        return register


class FakeWeb:
    @staticmethod
    def json_response(payload, status=200):
        return SimpleNamespace(payload=payload, status=status)


class FakeRequest:
    def __init__(self, payload=None, error=None):
        self.payload = payload
        self.error = error

    async def json(self):
        if self.error is not None:
            raise self.error
        return self.payload


class PayloadNormalizationTests(unittest.TestCase):
    def test_non_finite_numbers_use_api_defaults(self):
        normalized = calculation_api._normalize_payload({'width': float('inf'), 'height': float('nan'), 'target_resolution': float('inf'), 'target_megapixels': 'NaN', 'upscale_value': '-Infinity'})
        self.assertEqual((normalized['width'], normalized['height'], normalized['target_resolution'], normalized['target_megapixels'], normalized['upscale_value']), (512, 512, 1080, 2.0, 1.0))

    def test_string_booleans_and_numbers_are_normalized(self):
        normalized = calculation_api._normalize_payload(
            {
                "action": "auto_detect",
                "width": "1024",
                "height": "768",
                "auto_fit_on_change": "YES",
                "auto_resize_on_change": "false",
                "target_megapixels": "3.5",
            }
        )

        self.assertEqual(normalized["width"], 1024)
        self.assertEqual(normalized["height"], 768)
        self.assertTrue(normalized["auto_fit_on_change"])
        self.assertFalse(normalized["auto_resize_on_change"])
        self.assertEqual(normalized["target_megapixels"], 3.5)

    def test_missing_and_invalid_values_use_api_defaults(self):
        normalized = calculation_api._normalize_payload({"width": "wide", "height": None})

        self.assertEqual(normalized["action"], "rescale")
        self.assertEqual(normalized["width"], 512)
        self.assertEqual(normalized["height"], 512)
        self.assertEqual(normalized["rescale_mode"], "resolution")
        self.assertEqual(normalized["presets_json"], "[]")


class CalculationRouteTests(unittest.TestCase):
    def setUp(self):
        self.routes = FakeRoutes()
        prompt_server = SimpleNamespace(instance=SimpleNamespace(routes=self.routes))
        self.enterContext(patch.object(calculation_api, "PromptServer", prompt_server))
        self.enterContext(patch.object(calculation_api, "web", FakeWeb))
        self.enterContext(patch.object(calculation_api, "_routes_registered", False))
        calculation_api.register_calculation_routes()
        self.handler = self.routes.post_handlers["/resolutionmaster/calculate"]

    def test_route_calculates_a_normalized_request(self):
        calculation_api.register_calculation_routes()
        self.assertIs(self.routes.post_handlers["/resolutionmaster/calculate"], self.handler)
        response = asyncio.run(
            self.handler(
                FakeRequest(
                    {
                        "action": "auto_detect",
                        "width": "70",
                        "height": "95",
                        "current": [512,512],
                        "divisor": 16,
                    }
                )
            )
        )

        self.assertEqual(response.status, 200)
        self.assertTrue(response.payload["ok"])
        self.assertEqual(response.payload["width"], 64)
        self.assertEqual(response.payload["height"], 96)

    def test_failed_detection_never_scales_or_fits_the_previous_size(self):
        payload = {"action": "auto_detect", "current": [1024, 1024], "divisor": 8,
                   "resolution_intent": '{"v":1,"lock":"ratio","target":1}',
                   "auto_resize_on_change": True, "rescale_mode": "manual", "upscale_value": 2}
        missing = asyncio.run(self.handler(FakeRequest(payload)))
        self.assertEqual(missing.status, 400)
        payload.update(width=1, height=1)
        for fit in (False, True):
            payload.update(auto_fit_on_change=fit, presets_json='[{"width": 512, "height": 512}]')
            response = asyncio.run(self.handler(FakeRequest(payload)))
            self.assertEqual(response.status, 200)
            result = response.payload
            self.assertEqual(result["skipped"], ["Detect"])
            self.assertEqual(result["resolution_action"]["steps"], [])
            payload["current"] = [result["width"], result["height"]]
            self.assertEqual(payload["current"], [1024, 1024])

    def test_route_returns_400_for_non_object_or_unsupported_action(self):
        for payload in (["not", "an", "object"], {"action": "unsupported"}):
            with self.subTest(payload=payload):
                response = asyncio.run(self.handler(FakeRequest(payload)))

                self.assertEqual(response.status, 400)
                self.assertFalse(response.payload["ok"])
                self.assertIn("error", response.payload)

    def test_extreme_numeric_requests_have_finite_results_or_clear_client_errors(self):
        response = asyncio.run(self.handler(FakeRequest({"action":"auto_resize","rescale_mode":"manual","upscale_value":1e308})))
        self.assertEqual(response.status, 200)
        self.assertEqual((response.payload["width"],response.payload["height"],response.payload["rescale_factor"]), (32768,32768,100))
        for payload in ({"action":"rescale","width":10**400},
                        {"action":"rescale","width":-10**400},
                        {"action":"target_resolution_from_scale","scale_value":1e308},
                        {"action":"target_resolution_from_scale","scale_value":10**400}):
            with self.subTest(action=payload["action"]):
                response = asyncio.run(self.handler(FakeRequest(payload)))
                self.assertEqual(response.status, 400)
                self.assertFalse(response.payload["ok"])

    def test_dimension_strings_and_numbers_share_the_normalization_contract(self):
        for value, expected in ((512.9, 513), ("512.9", 513), ("5.129e2", 513), ("1024", 1024),
                                ("1_024", 512), ("１２８", 512), (True, 512), (0, 1), (2**53-1, 2**53-1)):
            with self.subTest(value=value):
                response = asyncio.run(self.handler(FakeRequest({"action":"rescale","width":value})))
                self.assertEqual(response.status, 200)
                self.assertEqual(response.payload["width"], expected)
        for value in ("1e308", "9007199254740992.0", 1e308, -1e308):
            with self.subTest(value=value):
                response = asyncio.run(self.handler(FakeRequest({"action":"rescale","width":value})))
                self.assertEqual(response.status, 400)
                self.assertFalse(response.payload["ok"])

    def test_file_geometry_precedes_normalization_and_missing_source_never_succeeds(self):
        descriptor = {"loader": "native", "selection": "file.png"}
        payload = {"action": "auto_detect", "width": 512, "height": 512, "file_source": descriptor}
        with patch.object(calculation_api, "read_file_geometry", return_value=(173, 91)) as read:
            response = asyncio.run(self.handler(FakeRequest(payload)))
        read.assert_awaited_once_with(descriptor)
        self.assertEqual(response.status, 200)
        self.assertEqual((response.payload["source_width"], response.payload["source_height"]), (173, 91))
        self.assertEqual((response.payload["width"], response.payload["height"]), (176, 88))
        with patch.object(calculation_api, "read_file_geometry", side_effect=ValueError("Unknown file")):
            response = asyncio.run(self.handler(FakeRequest(payload)))
        self.assertEqual(response.status, 400)
        self.assertFalse(response.payload["ok"])
        self.assertNotIn("width", response.payload)
        response = asyncio.run(self.handler(FakeRequest({**payload, "action": "rescale"})))
        self.assertEqual(response.status, 400)

    def test_route_returns_500_for_unexpected_request_failure(self):
        response = asyncio.run(self.handler(FakeRequest(error=RuntimeError("request failed"))))

        self.assertEqual(response.status, 500)
        self.assertEqual(response.payload, {"ok": False, "error": "request failed"})


if __name__ == "__main__":
    unittest.main()
