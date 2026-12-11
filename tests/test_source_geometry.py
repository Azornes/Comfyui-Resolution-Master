import asyncio
import sys
import threading
import types

import pytest
from PIL import Image

from core import source_geometry


@pytest.fixture
def roots(tmp_path, monkeypatch):
    paths = {name: tmp_path / name for name in ("input", "output", "temp", "A", "B", "AB")}
    for path in paths.values():
        path.mkdir()
    folder_paths = types.ModuleType("folder_paths")

    def annotated(name):
        for kind in ("input", "output", "temp"):
            suffix = f" [{kind}]"
            if name.endswith(suffix):
                return name[:-len(suffix)], str(paths[kind])
        return name, None

    folder_paths.annotated_filepath = annotated
    folder_paths.get_input_directory = lambda: str(paths["input"])
    gallery = types.ModuleType("test_native_gallery")
    gallery.LocalImageGallery = type("LocalImageGallery", (), {"__module__": gallery.__name__})
    gallery.load_source_folders = lambda: [{"path": str(paths[k])} for k in ("input", "A", "B")]
    nodes = types.ModuleType("nodes")
    nodes.NODE_CLASS_MAPPINGS = {"LocalImageGallery": gallery.LocalImageGallery}
    for module in (folder_paths, gallery, nodes):
        monkeypatch.setitem(sys.modules, module.__name__, module)
    return paths


def save(path, size=(173, 91), orientation=1):
    path.parent.mkdir(parents=True, exist_ok=True)
    exif = Image.Exif()
    exif[274] = orientation
    with Image.new("RGB", size) as im:
        im.save(path, exif=exif)


def native(selection):
    return {"loader": "native", "selection": selection}


def gallery(root, selection):
    return {"loader": "gallery", "root": str(root), "selection": selection}


def test_native_roots_subfolders_and_large_geometry(roots):
    for kind, selection, size in [
        ("input", "sub/a.png", (2048, 1152)),
        ("output", "sub/a.png [output]", (144, 88)),
        ("temp", "sub/a.png [temp]", (112, 72)),
    ]:
        save(roots[kind] / "sub/a.png", size)
        assert asyncio.run(source_geometry.read_file_geometry(native(selection))) == size


@pytest.mark.parametrize("ext", ["jpg", "png", "webp"])
@pytest.mark.parametrize("orientation", range(1, 9))
def test_exif_orientation(roots, ext, orientation):
    path = roots["input"] / f"rotated.{ext}"
    save(path, orientation=orientation)
    expected = (91, 173) if orientation >= 5 else (173, 91)
    assert source_geometry.resolve_file_geometry(native(path.name)) == expected


def test_gallery_same_name_distinct_server_roots(roots):
    save(roots["A"] / "same.jpg", (174, 92), 6)
    save(roots["B"] / "same.jpg", (92, 174), 6)
    assert source_geometry.resolve_file_geometry(gallery(roots["A"], "same.jpg")) == (92, 174)
    assert source_geometry.resolve_file_geometry(gallery(roots["B"], "same.jpg")) == (174, 92)


def test_file_access_fails_closed(roots):
    save(roots["AB"] / "escape.png")
    save(roots["input"] / "ok.png")
    (roots["A"] / "link.png").symlink_to(roots["AB"] / "escape.png")
    (roots["input"] / "link.png").symlink_to(roots["AB"] / "escape.png")
    (roots["A"] / "dirlink").symlink_to(roots["AB"], target_is_directory=True)
    (roots["input"] / "broken.png").write_bytes(b"not an image")
    (roots["input"] / "dir").mkdir()
    with Image.new("RGB", (4, 4)) as first, Image.new("RGB", (4, 4), "red") as second:
        first.save(roots["input"] / "animated.gif", save_all=True, append_images=[second])
    cases = [
        native("../AB/escape.png"), native(str(roots["AB"] / "escape.png")),
        native("link.png"), native("missing.png"), native("broken.png"),
        native("dir"), native(""), native("bad\x00.png"), native("animated.gif"),
        native(r"C:\outside.png"), native(r"..\AB\escape.png"),
        gallery(roots["A"], "../AB/escape.png"), gallery(roots["A"], "link.png"),
        gallery(roots["A"], "dirlink/escape.png"),
        gallery(roots["A"], str(roots["AB"] / "escape.png")),
        gallery(roots["AB"], "escape.png"), gallery("__ALL__", "ok.png"),
        gallery("", "ok.png"), {"loader": "other", "selection": "ok.png"},
    ]
    for descriptor in cases:
        with pytest.raises(ValueError):
            source_geometry.resolve_file_geometry(descriptor)
    assert source_geometry.resolve_file_geometry(native("ok.png")) == (173, 91)


def test_decode_work_is_bounded(roots, monkeypatch):
    save(roots["input"] / "ok.png")
    monkeypatch.setattr(source_geometry, "_MAX_PIXELS", 10)
    with pytest.raises(ValueError):
        source_geometry.resolve_file_geometry(native("ok.png"))
    monkeypatch.setattr(source_geometry, "_MAX_PIXELS", 100000)
    monkeypatch.setattr(source_geometry, "_MAX_BYTES", 1)
    with pytest.raises(ValueError):
        source_geometry.resolve_file_geometry(native("ok.png"))


def test_cancelled_decode_retains_slot_until_worker_finishes(monkeypatch):
    async def scenario():
        loop = asyncio.get_running_loop()
        slots = asyncio.Semaphore(2)
        started = {key: asyncio.Event() for key in ("first", "second")}
        finish = {key: threading.Event() for key in started}

        def decode(key):
            if key in started:
                loop.call_soon_threadsafe(started[key].set)
                assert finish[key].wait(10), "test did not release decoder"
            return (173, 91)

        monkeypatch.setattr(source_geometry, "_slots", slots)
        monkeypatch.setattr(source_geometry, "resolve_file_geometry", decode)
        tasks = [asyncio.create_task(source_geometry.read_file_geometry(key)) for key in started]
        try:
            for event in started.values():
                await asyncio.wait_for(event.wait(), 5)
            with pytest.raises(ValueError, match="busy"):
                await source_geometry.read_file_geometry("third")
            tasks[0].cancel()
            with pytest.raises(asyncio.CancelledError):
                await tasks[0]
            with pytest.raises(ValueError, match="busy"):
                await source_geometry.read_file_geometry("third")

            finish["first"].set()
            # Wait for the worker completion callback to return its actual slot.
            await asyncio.wait_for(slots.acquire(), 5)
            slots.release()
            assert await source_geometry.read_file_geometry("third") == (173, 91)
            finish["second"].set()
            assert await asyncio.wait_for(tasks[1], 5) == (173, 91)
            # Both original slots must now be available, not only one.
            await asyncio.wait_for(slots.acquire(), 5)
            await asyncio.wait_for(slots.acquire(), 5)
            slots.release()
            slots.release()
        finally:
            for event in finish.values():
                event.set()
            await asyncio.gather(*tasks, return_exceptions=True)

    asyncio.run(scenario())
