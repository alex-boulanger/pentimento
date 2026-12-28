import cv2
import numpy as np


def pigment_features(luminance: np.ndarray) -> bytes:
    """Fixed 0.5 mm grid keeps region detection independent of the viewing scale."""
    gray = cv2.resize(luminance, (420, 594), interpolation=cv2.INTER_AREA)
    paper = np.percentile(gray, 95)
    darkness = np.maximum(0, paper - gray.astype(np.float32)) / 255
    mask = (darkness > max(0.04, darkness.max() * 0.22)).astype(np.uint8)
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    distance = cv2.distanceTransform(1 - mask, cv2.DIST_L2, 5) * 0.5
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    parts = [darkness, np.minimum(distance, 365)]
    for contour in sorted(contours, key=cv2.contourArea, reverse=True)[:24]:
        if cv2.contourArea(contour) < 60:
            break
        points = cv2.approxPolyDP(contour, 1.5, True).reshape(-1, 2)
        if len(points) >= 3:
            parts.extend([np.array([len(points)]), (points + 0.5) * 0.5])
    return b"".join(part.astype("<f4", copy=False).tobytes() for part in parts)
