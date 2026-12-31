import os
import json
import struct
import sys

os.environ.setdefault("OPENCV_IO_MAX_IMAGE_PIXELS", "50000000")

import cv2
import numpy as np

from regions import pigment_features

MAX_BYTES = 64 * 1024**2


def crop_a4(image: np.ndarray, scale: float, x: float, y: float) -> np.ndarray:
    h, w = image.shape[:2]
    width = min(w, max(1, round(h * 210 / 297)))
    height = min(h, max(1, round(w * 297 / 210)))
    width = max(1, round(width / scale))
    height = max(1, round(height / scale))
    left, top = int((w - width) * x), int((h - height) * y)
    return image[top:top + height, left:left + width]


def fields(image: np.ndarray, sigma: float) -> tuple[np.ndarray, np.ndarray]:
    luminance = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255
    smooth = cv2.GaussianBlur(luminance, (0, 0), sigma)
    dx = cv2.Sobel(smooth, cv2.CV_32F, 1, 0, scale=1 / 8)
    dy = cv2.Sobel(smooth, cv2.CV_32F, 0, 1, scale=1 / 8)
    # Preserve magnitude so the generator can skip low-contrast areas.
    tangent = np.stack((-dy, dx), axis=-1).astype("<f4", copy=False)
    return tangent, cv2.convertScaleAbs(smooth, alpha=255)


def decode(data):
    if len(data) > MAX_BYTES:
        raise ValueError("Scan exceeds 64 MiB.")
    if not data.startswith((b"\x89PNG", b"\xff\xd8", b"II*\0", b"MM\0*")):
        raise ValueError("Choose a PNG, JPEG or TIFF scan.")
    try:
        image = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    except cv2.error:
        image = None
    if image is None:
        raise ValueError("Cannot decode scan. Use a valid image under 50 MP.")
    return image


def analyze(data: bytes, resolution=768, scale=1, x=0.5, y=0.5, smoothing=1):
    if resolution not in (768, 1536, 3072) or not (
        1 <= scale <= 4 and 0 <= x <= 1 and 0 <= y <= 1 and 0.25 <= smoothing <= 5
    ):
        raise ValueError("Invalid analysis settings.")
    image = decode(data)
    image = crop_a4(image, scale, x, y)
    height = int(resolution)
    width = round(height * 210 / 297)
    interpolation = cv2.INTER_AREA if height < image.shape[0] else cv2.INTER_LINEAR_EXACT
    preview = cv2.resize(image, (width, height), interpolation=interpolation)
    rgba = cv2.cvtColor(preview, cv2.COLOR_BGR2RGBA)
    tangent, luminance = fields(preview, sigma=smoothing * height / 768)
    return b"".join((rgba.tobytes(), tangent.tobytes(), luminance.tobytes(), pigment_features(luminance)))


def serve(source, sink):
    # JSON settings line, then exactly size bytes. Negative reply lengths denote UTF-8 errors.
    while header := source.readline():
        settings = json.loads(header)
        size = settings.pop("size")
        if not 0 <= size <= MAX_BYTES:
            raise ValueError("Invalid scan size.")
        data = source.read(size)
        if len(data) != size:
            return
        try:
            action = settings.pop("lama", None)
            if settings.pop("perception", False):
                from perception import perception
                result = perception(data)
            elif action is None:
                result = analyze(data, **settings)
            else:
                try:
                    import lama
                    if action == "run":
                        result = lama.reconstruct(crop_a4(decode(data), 1, 0.5, 0.5), settings["mask"])
                    elif action in ("check", "status", "download", "cancel"):
                        result = lama.model.control(action)
                    else:
                        raise ValueError("Invalid LaMa command.")
                except Exception as error:
                    raise ValueError(f"LaMa unavailable. {error}") from error
            length = len(result)
        except ValueError as error:
            result = str(error).encode()
            length = -len(result)
        sink.write(struct.pack("<i", length))
        sink.write(result)
        sink.flush()
        del data, result


if __name__ == "__main__":
    try:
        serve(sys.stdin.buffer, sys.stdout.buffer)
    finally:
        if "lama" in sys.modules:
            sys.modules["lama"].model.control("cancel")
