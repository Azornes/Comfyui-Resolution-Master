"""Resolve geometry from authorized direct file selections, without a cache."""

import asyncio
import os
from pathlib import Path, PureWindowsPath
import sys

_slots = asyncio.Semaphore(2)
_MAX_BYTES = 256 * 1024 * 1024
_MAX_PIXELS = 64 * 1024 * 1024
_STILL_FORMATS = {"JPEG", "PNG", "WEBP", "TIFF", "BMP", "GIF"}


def _relative_name(name):
    if not isinstance(name, str) or not name or "\x00" in name:
        raise ValueError("Invalid image selection.")
    windows = PureWindowsPath(name)
    if Path(name).is_absolute() or windows.drive or windows.root or ".." in windows.parts or ".." in Path(name).parts:
        raise ValueError("Invalid image selection.")
    return name


def _contained_file(root, name):
    root = Path(root).resolve(strict=True)
    file = (root / _relative_name(name)).resolve(strict=True)
    if not file.is_relative_to(root) or not file.is_file():
        raise ValueError("Image is not an authorized regular file.")
    return file


def _gallery_root(root):
    # The registered loader's own server configuration is authoritative.
    # No import name or absolute path supplied by the request is trusted.
    import nodes

    loader = nodes.NODE_CLASS_MAPPINGS.get("LocalImageGallery")
    module = sys.modules.get(getattr(loader, "__module__", ""))
    allowed = getattr(module, "load_source_folders", None)
    if not callable(allowed) or not isinstance(root, str) or not root or root == "__ALL__":
        raise ValueError("Gallery source cannot be attributed.")
    for entry in allowed():
        path = entry.get("path")
        if isinstance(path, str) and path and os.path.normpath(path) == os.path.normpath(root):
            return path
    raise ValueError("Gallery source is not configured.")


def resolve_file_geometry(descriptor):
    from PIL import Image, ImageOps

    if not isinstance(descriptor, dict):
        raise ValueError("Invalid file source.")
    loader, selection = descriptor.get("loader"), descriptor.get("selection")
    try:
        if loader == "native":
            import folder_paths

            if not isinstance(selection, str):
                raise ValueError("Invalid native selection.")
            name, root = folder_paths.annotated_filepath(selection)
            root = root if root is not None else folder_paths.get_input_directory()
            file = _contained_file(root, name)
        elif loader == "gallery":
            file = _contained_file(_gallery_root(descriptor.get("root")), selection)
        else:
            raise ValueError("Unsupported file source.")
        if file.stat().st_size > _MAX_BYTES:
            raise ValueError("Image is too large for pre-execution sizing.")
        with Image.open(file) as image:
            if image.format not in _STILL_FORMATS or image.width * image.height > _MAX_PIXELS:
                raise ValueError("Unsupported image geometry.")
            # Native multi-frame decoding is not certified by a first-frame
            # Pillow observation. Gallery's actual loader uses its first frame.
            if loader == "native" and getattr(image, "n_frames", 1) != 1:
                raise ValueError("Multi-frame source requires runtime detection.")
            with ImageOps.exif_transpose(image) as oriented:
                width, height = oriented.size
            if width <= 0 or height <= 0:
                raise ValueError("Invalid image geometry.")
            return width, height
    except (OSError, RuntimeError, Image.DecompressionBombError) as error:
        raise ValueError("Image geometry unavailable.") from error


async def read_file_geometry(descriptor):
    # A disconnected HTTP client does not free a slot while its decode runs.
    if _slots.locked():
        raise ValueError("Image geometry probe busy; retry explicitly.")
    await _slots.acquire()
    task = asyncio.create_task(asyncio.to_thread(resolve_file_geometry, descriptor))

    def release(done):
        _slots.release()
        if not done.cancelled():
            done.exception()

    task.add_done_callback(release)
    return await asyncio.shield(task)
