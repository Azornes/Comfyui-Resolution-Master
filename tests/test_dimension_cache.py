import asyncio
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from core import dimension_cache


class FakeRoutes:
    def __init__(self):
        self.get_handlers = {}

    def get(self, path):
        def register(handler):
            if path in self.get_handlers:
                raise AssertionError(f"Duplicate route: {path}")
            self.get_handlers[path] = handler
            return handler

        return register


class FakeWeb:
    @staticmethod
    def json_response(payload, status=200):
        return SimpleNamespace(payload=payload, status=status)


class DimensionCacheTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(dimension_cache._image_dimensions_cache, clear=True))
        self.enterContext(patch.object(dimension_cache, "_routes_registered", False))

    def test_store_normalizes_node_id_dimensions_and_timestamp(self):
        with patch.object(dimension_cache.time, "time", return_value=123.5):
            dimension_cache.store_detected_dimensions(42, "1024", 768.9)

        self.assertEqual(
            dimension_cache.get_detected_dimensions("42"),
            {"width": 1024, "height": 768, "timestamp": 123.5},
        )

    def test_missing_node_id_is_not_cached(self):
        dimension_cache.store_detected_dimensions(None, 1024, 768)

        self.assertEqual(dimension_cache._image_dimensions_cache, {})

    def test_dimension_route_reports_miss_and_hit(self):
        routes = FakeRoutes()
        prompt_server = SimpleNamespace(instance=SimpleNamespace(routes=routes))
        with (
            patch.object(dimension_cache, "PromptServer", prompt_server),
            patch.object(dimension_cache, "web", FakeWeb),
        ):
            dimension_cache.register_dimension_routes()
            handler = routes.get_handlers["/resolutionmaster/dimensions/{node_id}"]
            dimension_cache.register_dimension_routes()
            self.assertIs(routes.get_handlers["/resolutionmaster/dimensions/{node_id}"], handler)
            missing_request = SimpleNamespace(match_info={"node_id": "node-1"})
            missing = asyncio.run(handler(missing_request))
            self.assertEqual(missing.status, 200)
            self.assertEqual(missing.payload, {"found": False})

            with patch.object(dimension_cache.time, "time", return_value=200.0):
                dimension_cache.store_detected_dimensions("node-1", 640, 480)
                dimension_cache.store_detected_dimensions("node-2", 800, 600)
            found = asyncio.run(handler(missing_request))
            self.assertEqual(found.status, 200)
            self.assertEqual(
                found.payload,
                {"found": True, "width": 640, "height": 480, "timestamp": 200.0},
            )
            other = asyncio.run(handler(SimpleNamespace(match_info={"node_id": "node-2"})))
            self.assertEqual(other.payload, {"found": True, "width": 800, "height": 600, "timestamp": 200.0})
            with patch.object(dimension_cache.time, "time", return_value=201.0):
                dimension_cache.store_detected_dimensions("node-1", 1024, 768)
            self.assertEqual(asyncio.run(handler(missing_request)).payload,
                             {"found": True, "width": 1024, "height": 768, "timestamp": 201.0})
            self.assertEqual(asyncio.run(handler(SimpleNamespace(match_info={"node_id": "node-2"}))).payload,
                             other.payload)


if __name__ == "__main__":
    unittest.main()
