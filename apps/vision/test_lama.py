import hashlib
import io
import json
import threading
import numpy as np
import pytest
import lama


@pytest.fixture
def checkpoint(monkeypatch, tmp_path):
    payload = b"test model"
    monkeypatch.setenv("HF_HUB_CACHE", str(tmp_path))
    monkeypatch.setattr(lama, "SIZE", len(payload))
    monkeypatch.setattr(lama, "SHA256", hashlib.sha256(payload).hexdigest())
    monkeypatch.setattr(lama.urllib.request, "urlopen", lambda *a, **k: io.BytesIO(payload))
    return payload


def test_cache_available_offline_after_verified_download(checkpoint, monkeypatch):
    client = lama.Model()
    assert json.loads(client.control("check"))["phase"] == "missing"
    client.control("download")
    client.thread.join()
    assert json.loads(client.control("status"))["phase"] == "ready"
    assert lama.model_path().read_bytes() == checkpoint
    monkeypatch.setattr(lama.urllib.request, "urlopen", lambda *a, **k: pytest.fail("unexpected network"))
    assert json.loads(lama.Model().control("check"))["phase"] == "ready"


def test_corrupt_or_cancelled_download_is_never_used(checkpoint, monkeypatch):
    stop = threading.Event()
    lama.fetch(lambda n: stop.set(), stop)
    assert not list(lama.model_path().parent.iterdir())
    stop.clear()
    monkeypatch.setattr(lama.urllib.request, "urlopen", lambda *a, **k: io.BytesIO(checkpoint[::-1]))
    with pytest.raises(ValueError, match="verification"):
        lama.fetch(lambda n: None, stop)
    assert not list(lama.model_path().parent.iterdir())
    lama.model_path().write_bytes(checkpoint[::-1])
    assert json.loads(lama.Model().control("check"))["phase"] == "missing"


def test_hidden_pixels_never_reach_model():
    captured = []

    class Runtime:
        def load(self):
            return self

        def run(self, names, inputs):
            assert inputs["image"].shape == (1, 3, 512, 512)
            assert inputs["mask"].shape == (1, 1, 512, 512)
            captured.append(inputs["image"])
            return [inputs["image"] * 255]

    mask = dict(x=105, y=148.5, width=70, length=125, angle=-32)
    image = np.full((1188, 840, 3), 180, np.uint8)
    first = lama.reconstruct(image, mask, Runtime())
    image[540:640, 380:460] = 0
    assert lama.reconstruct(image, mask, Runtime()) == first
    np.testing.assert_array_equal(*captured)
    assert len(first) == 543*768*4
    with pytest.raises(ValueError):
        lama.reconstruct(image, dict(mask, x=0), Runtime())
