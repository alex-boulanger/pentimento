import os
from typing import Literal

os.environ.setdefault("OPENCV_IO_MAX_IMAGE_PIXELS", "50000000")

import cv2
import numpy as np
from fastapi import FastAPI, HTTPException, Query, Request, Response

from regions import pigment_features

app = FastAPI(title="Pentimento Vision")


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


@app.post("/analyze")
async def analyze(
    request: Request,
    resolution: Literal["768", "1536", "3072"] = "1536",
    features: bool = False,
    scale: float = Query(1, ge=1, le=4),
    x: float = Query(0.5, ge=0, le=1),
    y: float = Query(0.5, ge=0, le=1),
    smoothing: float = Query(1, ge=0.25, le=5),
):
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > 64 * 1024**2:
            raise HTTPException(413, "Scan exceeds 64 MiB.")
        data.extend(chunk)
    if not data.startswith((b"\x89PNG", b"\xff\xd8", b"II*\0", b"MM\0*")):
        raise HTTPException(422, "Choose a PNG, JPEG or TIFF scan.")
    try:
        image = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    except cv2.error:
        image = None
    if image is None:
        raise HTTPException(422, "Cannot decode scan. Use a valid image under 50 MP.")
    image = crop_a4(image, scale, x, y)
    height = int(resolution)
    width = round(height * 210 / 297)
    interpolation = cv2.INTER_AREA if height < image.shape[0] else cv2.INTER_LINEAR_EXACT
    preview = cv2.resize(image, (width, height), interpolation=interpolation)
    rgba = cv2.cvtColor(preview, cv2.COLOR_BGR2RGBA)
    tangent, luminance = fields(preview, sigma=smoothing * height / 768)
    extra = pigment_features(luminance) if features else b""
    layout = "rgba8,tangent-xy-f32le,luma8"
    if features:
        layout += ",pigment-v1-f32le"
    return Response(
        rgba.tobytes() + tangent.tobytes() + luminance.tobytes() + extra,
        media_type="application/octet-stream",
        headers={"X-Width": str(width), "X-Height": str(height),
                 "X-Layout": layout},
    )
