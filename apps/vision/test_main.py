import cv2
import numpy as np
import pytest
from io import BytesIO
import struct
from main import analyze, serve


@pytest.mark.parametrize("extension", [".png", ".jpg", ".tiff"])
def test_vertical_edge_has_vertical_tangents(extension):
    image = np.zeros((297, 210, 3), np.uint8)
    image[:, 105:] = 255
    result = analyze(cv2.imencode(extension, image)[1].tobytes())
    width, height = 543, 768
    field = np.frombuffer(result, "<f4", count=2 * width * height, offset=4 * width * height).reshape(height, width, 2)
    assert np.allclose(field[:, :, 0], 0)
    assert field[:, width // 2, 1].min() > 0.01
    assert np.allclose(field[:, 0], 0)


def test_invalid_input():
    with pytest.raises(ValueError, match="PNG"):
        analyze(b"bad")


def test_worker_recovers_after_invalid_scan():
    png = cv2.imencode(".png", np.zeros((297, 210), np.uint8))[1].tobytes()
    source = BytesIO(b'{"size":3}\nbad' + b'{"size":%d,"resolution":768}\n' % len(png) + png)
    sink = BytesIO()
    serve(source, sink)
    sink.seek(0)
    error_size, = struct.unpack("<i", sink.read(4))
    assert error_size < 0 and b"PNG" in sink.read(-error_size)
    size, = struct.unpack("<i", sink.read(4))
    assert size > 0 and sink.read(size) == analyze(png)


@pytest.mark.parametrize("shape", [(297, 420), (297, 297), (501, 210)])
def test_center_crop_matches_manual_crop(shape):
    image = np.zeros(shape, np.uint8)
    y, x = (shape[0] - 297) // 2, (shape[1] - 210) // 2
    center = image[y:y + 297, x:x + 210]
    center[:] = 255
    center[30:110, 50:90] = 80

    def render(scan):
        return analyze(cv2.imencode(".png", scan)[1].tobytes())

    assert render(image) == render(center)


def test_crop_position_and_scale():
    image = np.zeros((594, 420), np.uint8)
    image[297:, 210:] = 255
    data = cv2.imencode(".png", image)[1].tobytes()
    for position, expected in [(0, 0), (1, 255)]:
        result = analyze(data, scale=2, x=position, y=position)
        assert result[543 * 768 * 12:543 * 768 * 13] == bytes([expected]) * (543 * 768)


def test_smoothing_softens_luminance_edge():
    image = np.zeros((297, 210), np.uint8)
    image[:, 105:] = 255
    data = cv2.imencode(".png", image)[1].tobytes()

    def contrast(smoothing):
        result = analyze(data, smoothing=smoothing)
        luma = np.frombuffer(result, np.uint8, offset=543 * 768 * 12)
        return int(luma[273]) - int(luma[269])

    assert contrast(5) < contrast(1)


def test_pigment_features_are_aligned_with_the_crop():
    image = np.full((594, 420), 255, np.uint8)
    image[200:300, 100:180] = 50
    result = analyze(cv2.imencode(".png", image)[1].tobytes())
    data = np.frombuffer(result, "<f4", offset=543 * 768 * 13)
    size = 594 * 420
    assert data[250 * 420 + 140] > 0.75
    assert data[size + 250 * 420 + 140] == 0
    assert data[size] > 100
    assert data[2 * size] == (len(data) - 2 * size - 1) // 2
    vertices = data[2 * size + 1:].reshape(-1, 2)
    assert np.allclose(vertices.mean(axis=0), [70, 125], atol=1)
