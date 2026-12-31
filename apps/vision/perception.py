"""Raster studies of the completed painting, independent of plot geometry."""
import cv2
import numpy as np

WIDTH, HEIGHT = 543, 768
SCALES_MM = (0.5, 1.5, 4.0)


def strength(values, floor=1.0):
    # A robust white point gives faded washes a useful range. Ignore flat
    # paper when estimating it, and bound amplification on nearly blank scans.
    active = values[values > floor * 0.04]
    high = max(floor, np.percentile(active, 99) if active.size else 0)
    return np.minimum(values / high, 1).astype(np.float32)


def analyse_scale(lab, sigma):
    smooth = cv2.GaussianBlur(lab, (0, 0), sigma)
    dx = cv2.Sobel(smooth, cv2.CV_32F, 1, 0, scale=sigma / 8)
    dy = cv2.Sobel(smooth, cv2.CV_32F, 0, 1, scale=sigma / 8)
    energy = dx * dx + dy * dy
    light = np.sqrt(energy[:, :, 0])
    colour = np.sqrt(energy[:, :, 1] + energy[:, :, 2])
    edges = strength(np.hypot(light, colour))

    # Principal axis of the colour gradient tensor, rotated to the tangent.
    angle = 0.5 * np.arctan2(-2 * (dx * dy).sum(2), (dy * dy - dx * dx).sum(2))
    direction = np.mod(angle / np.pi, 1)

    # A dark deposit has positive curvature across its centre and little
    # curvature along it. Suppress shoulders where brightness is still changing.
    l = smooth[:, :, 0]
    def derivative(x, y):
        return cv2.Sobel(l, cv2.CV_32F, x, y, scale=sigma**2 / 4)

    xx, yy, xy = derivative(2, 0), derivative(0, 2), derivative(1, 1)
    delta = np.hypot(xx - yy, 2 * xy)
    major, minor = (xx + yy + delta) / 2, (xx + yy - delta) / 2
    ridges = np.maximum(0, major - np.abs(minor) - light)
    return edges, strength(light), strength(colour), strength(ridges), direction


def perception(data):
    if len(data) != WIDTH * HEIGHT * 4:
        raise ValueError("Invalid perception image size.")
    rgba = np.frombuffer(data, np.uint8).reshape(HEIGHT, WIDTH, 4)
    lab = cv2.cvtColor(rgba[:, :, :3].astype(np.float32) / 255, cv2.COLOR_RGB2LAB)
    scales = [analyse_scale(lab, mm * HEIGHT / 297) for mm in SCALES_MM]
    # Let neighbouring maxima line up when a soft edge shifts with scale.
    fine, middle, broad = (s[0] for s in scales)
    persistence = np.cbrt(fine * cv2.dilate(middle, np.ones((5, 5), np.uint8)) *
                          cv2.dilate(broad, np.ones((13, 13), np.uint8)))
    paper = np.percentile(lab[:, :, 0], 98)
    pigment = strength(np.maximum(0, paper - lab[:, :, 0]), 3)
    # Plane order matches Perception.tsx. Each scale includes a tangent map.
    planes = [p for scale in scales for p in scale] + [persistence, pigment]
    return b"".join(np.rint(p * 255).astype(np.uint8).tobytes() for p in planes)
