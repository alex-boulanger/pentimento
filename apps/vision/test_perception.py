import numpy as np
import pytest
from perception import perception, WIDTH, HEIGHT


def maps(pixels):
    return np.frombuffer(perception(pixels.tobytes()), np.uint8).reshape(17, HEIGHT, WIDTH)


def test_quiet_paper_and_invalid_input():
    with pytest.raises(ValueError):
        perception(b"")
    flat = maps(np.full((HEIGHT, WIDTH, 4), 240, np.uint8))
    assert not flat[[0, 1, 2, 3, 5, 10, 15, 16]].any()


def test_faint_step_ridge_and_chromatic_boundaries():
    rgba = np.full((HEIGHT, WIDTH, 4), 245, np.uint8)
    rgba[:, 110:210, :3] = 239
    rgba[:, 300:305, :3] = 200
    rgba[:, 410:, :3] = [255, 240, 245]
    m = maps(rgba)
    assert m[15, 20, 110] > m[15, 20, 150] + 20
    assert m[1, 20, 110] > m[2, 20, 110]
    assert m[2, 20, 410] > m[1, 20, 410]
    assert m[3, 20, 302] > m[3, 20, 300]
    assert m[0, 20, 302] < m[0, 20, 300]
    assert m[16, 20, 302] > m[16, 20, 150] > m[16, 20, 50]
    assert 120 < m[4, 20, 110] < 135
    assert m[10, 20, 100] > m[0, 20, 100]
