"""Optional local LaMa inference. Only the pinned checkpoint uses the network."""
import hashlib
import json
import os
from pathlib import Path
import ssl
import tempfile
import threading
import urllib.request

import certifi
import cv2
import numpy as np

REVISION = "c3c0c9e468934d62e79c329e35d82dd09ff8c444"
SHA256 = "1faef5301d78db7dda502fe59966957ec4b79dd64e16f03ed96913c7a4eb68d6"
SIZE = 208044816
URL = f"https://huggingface.co/Carve/LaMa-ONNX/resolve/{REVISION}/lama_fp32.onnx"


def model_path():
    root = Path(os.getenv("XDG_CACHE_HOME", Path.home() / ".cache"))
    home = Path(os.getenv("HF_HOME", root / "huggingface"))
    hub = Path(os.getenv("HF_HUB_CACHE", home / "hub"))
    return hub / "models--Carve--LaMa-ONNX" / "blobs" / SHA256


def valid(path):
    if not path.is_file() or path.stat().st_size != SIZE:
        return False
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest() == SHA256


def fetch(progress, cancelled):
    path = model_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    context = ssl.create_default_context(cafile=certifi.where())
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as out:
        temp = Path(out.name)
        try:
            with urllib.request.urlopen(URL, timeout=30, context=context) as stream:
                while not cancelled.is_set():
                    chunk = stream.read(256 * 1024)
                    if not chunk:
                        break
                    if out.tell() + len(chunk) > SIZE:
                        raise ValueError("Unexpected LaMa model size.")
                    out.write(chunk)
                    progress(out.tell())
            out.close()
            if cancelled.is_set():
                return
            if not valid(temp):
                raise ValueError("The LaMa download failed verification. Please retry.")
            if not cancelled.is_set():
                temp.replace(path)
        finally:
            temp.unlink(missing_ok=True)


class Model:
    def __init__(self):
        self.state = {"phase": "unchecked"}
        self.cancelled = threading.Event()
        self.thread = None
        self.session = None

    def _download(self):
        try:
            def progress(n):
                self.state = {"phase": "downloading", "received": n}

            fetch(progress, self.cancelled)
            self.state = {"phase": "missing" if self.cancelled.is_set() else "ready"}
        except Exception as error:
            self.state = ({"phase": "missing"} if self.cancelled.is_set() else
                          {"phase": "error", "message": f"Could not download LaMa. {error}"})

    def control(self, action):
        # The worker handles one command at a time. Only the file transfer runs
        # on another thread, so progress and cancellation do not queue behind it.
        running = self.thread and self.thread.is_alive()
        if action == "cancel" and running:
            self.cancelled.set()
        elif not running and action in ("check", "download"):
            if self.session or valid(model_path()):
                self.state = {"phase": "ready"}
            elif action == "download":
                self.cancelled.clear()
                self.state = {"phase": "downloading", "received": 0}
                self.thread = threading.Thread(target=self._download)
                self.thread.start()
            else:
                self.state = {"phase": "missing"}
        return json.dumps({**self.state, "total": SIZE}).encode()

    def load(self):
        if self.session is None:
            if not valid(model_path()):
                raise ValueError("LaMa is missing or damaged. Download it again.")
            import onnxruntime as ort
            ort.disable_telemetry_events()
            config = ort.SessionOptions()
            config.intra_op_num_threads = min(4, os.cpu_count() or 1)
            self.session = ort.InferenceSession(str(model_path()), config, providers=["CPUExecutionProvider"])
        return self.session


model = Model()


def reconstruct(image, reserve, runtime=model):
    """Work on the original A4 crop, clearing concealed pixels before resampling."""
    x, y, length, width, angle = (float(reserve[k]) for k in ("x", "y", "length", "width", "angle"))
    if not np.isfinite([x, y, length, width, angle]).all() or not (0 < length <= 297 and 0 < width <= 210):
        raise ValueError("Invalid LaMa mask.")
    h, w = image.shape[:2]
    corners = cv2.boxPoints(((x, y), (length, width), angle))
    if (corners < -0.001).any() or (corners > [210.001, 297.001]).any():
        raise ValueError("Keep the mask inside the sheet.")
    pixels = corners * [w / 210, h / 297]
    hidden = np.zeros((h, w), np.uint8)
    cv2.fillConvexPoly(hidden, np.rint(pixels - 0.5).astype(np.int32), 255)
    hidden = cv2.dilate(hidden, np.ones((3, 3), np.uint8))
    # Preserve the physical aspect ratio. Give small openings more resolution
    # and keep surrounding paint in view even near the edge of the page.
    side = min(h, max(0.35*h, 1.65*np.ptp(pixels, axis=0).max()))
    left, top = np.clip(pixels.mean(axis=0) - side/2, np.minimum([w-side, h-side], 0),
                        np.maximum([w-side, h-side], 0))
    transform = np.array([[1, 0, -left], [0, 1, -top]], np.float64) * (512 / side)
    def square(array):
        return cv2.warpAffine(array, transform, (512, 512), borderMode=cv2.BORDER_REPLICATE)
    rgb = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
    rgb[hidden != 0] = 0
    mask = cv2.dilate(square(hidden), np.ones((3, 3), np.uint8)) > 0
    source = square(rgb)
    source[mask] = 0
    inputs = {"image": source.transpose(2, 0, 1)[None].astype(np.float32)/255,
              "mask": mask[None, None].astype(np.float32)}
    output = runtime.load().run(["output"], inputs)[0][0]
    if output.shape != (3, 512, 512) or not np.isfinite(output).all():
        raise ValueError("Invalid LaMa prediction.")
    prediction = output.transpose(1, 2, 0).clip(0, 255).round().astype(np.uint8)
    target = (543, 768)
    inverse = cv2.invertAffineTransform(transform) * np.array([[543/w], [768/h]])
    layer = cv2.warpAffine(prediction, inverse, target, borderMode=cv2.BORDER_REPLICATE)
    return cv2.cvtColor(layer, cv2.COLOR_RGB2RGBA).tobytes()
