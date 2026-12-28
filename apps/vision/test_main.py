import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

from main import app

client = TestClient(app)


@pytest.mark.parametrize("extension", [".png", ".jpg", ".tiff"])
def test_vertical_edge_has_vertical_tangents(extension):
    image = np.zeros((297, 210, 3), np.uint8)
    image[:, 105:] = 255
    response = client.post("/analyze?resolution=768", content=cv2.imencode(extension, image)[1].tobytes())
    assert response.status_code == 200
    assert response.headers["x-layout"] == "rgba8,tangent-xy-f32le,luma8"
    width = int(response.headers["x-width"])
    height = int(response.headers["x-height"])
    assert (width, height) == (543, 768)
    field = np.frombuffer(response.content, "<f4", count=2 * width * height, offset=4 * width * height).reshape(height, width, 2)
    assert np.allclose(field[:, :, 0], 0)
    assert field[:, width // 2, 1].min() > 0.01
    assert np.allclose(field[:, 0], 0)


def test_invalid_input():
    assert client.post("/analyze", content=b"bad").status_code == 422


@pytest.mark.parametrize("shape", [(297, 420), (297, 297), (501, 210)])
def test_center_crop_matches_manual_crop(shape):
    image = np.zeros(shape, np.uint8)
    y, x = (shape[0] - 297) // 2, (shape[1] - 210) // 2
    center = image[y:y + 297, x:x + 210]
    center[:] = 255
    center[30:110, 50:90] = 80

    def analyze(scan):
        data = cv2.imencode(".png", scan)[1].tobytes()
        response = client.post("/analyze?resolution=768", content=data)
        assert response.status_code == 200
        return response.content

    assert analyze(image) == analyze(center)


def test_crop_position_and_scale():
    image = np.zeros((594, 420), np.uint8)
    image[297:, 210:] = 255
    data = cv2.imencode(".png", image)[1].tobytes()
    for position, expected in [(0, 0), (1, 255)]:
        response = client.post(
            f"/analyze?resolution=768&scale=2&x={position}&y={position}", content=data
        )
        assert response.status_code == 200
        assert response.content[543 * 768 * 12:] == bytes([expected]) * (543 * 768)


def test_smoothing_softens_luminance_edge():
    image = np.zeros((297, 210), np.uint8)
    image[:, 105:] = 255
    data = cv2.imencode(".png", image)[1].tobytes()

    def contrast(smoothing):
        response = client.post(f"/analyze?resolution=768&smoothing={smoothing}", content=data)
        luma = np.frombuffer(response.content, np.uint8, offset=543 * 768 * 12)
        return int(luma[273]) - int(luma[269])

    assert contrast(5) < contrast(1)


def test_pigment_features_are_aligned_with_the_crop():
    image = np.full((594, 420), 255, np.uint8)
    image[200:300, 100:180] = 50
    response = client.post("/analyze?features=true&resolution=768",
                           content=cv2.imencode(".png", image)[1].tobytes())
    assert response.status_code == 200
    assert response.headers["x-layout"].endswith(",pigment-v1-f32le")
    data = np.frombuffer(response.content, "<f4", offset=543 * 768 * 13)
    size = 594 * 420
    assert data[250 * 420 + 140] > 0.75
    assert data[size + 250 * 420 + 140] == 0
    assert data[size] > 100
    assert data[2 * size] == (len(data) - 2 * size - 1) // 2
    vertices = data[2 * size + 1:].reshape(-1, 2)
    assert np.allclose(vertices.mean(axis=0), [70, 125], atol=1)
