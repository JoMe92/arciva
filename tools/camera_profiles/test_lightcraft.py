"""Offline checks for the LightCraft decoder and the shipped corrections."""

from __future__ import annotations

import base64
import json
import tempfile
import unittest
import zlib
from pathlib import Path

import numpy as np

if __package__:
    from . import lightcraft as lc
else:
    import lightcraft as lc


class LightCraftTests(unittest.TestCase):
    def test_comparison_starts_at_the_same_provia_color(self) -> None:
        profiles = json.loads(lc.OUTPUT.with_name("profiles.json").read_bytes())
        provia = next(p for p in profiles if p["id"] == "fujifilm-provia")
        rgb = np.array([[0.22, 0.55, 0.77], [0.46, 0.46, 0.46], [0.8, 0.6, 0.5]])
        linear, matched = lc.linear_input(provia, rgb)
        self.assertTrue(matched.all())
        np.testing.assert_allclose(lc.model.apply(provia, linear), rgb, atol=0.25 / 255)

    def test_digest_checked_before_parsing(self) -> None:
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)
            (path / "X-T4.json").write_bytes(b"corrupt")
            with self.assertRaisesRegex(ValueError, "SHA-256 mismatch"):
                lc.load("X-T4.json", path)

    def test_byte_planes_and_signed_differences(self) -> None:
        # Positive impulse +129, negative impulse -1, then +2 wrapping to 1.
        planes = np.zeros((2, 3, 17, 29, 29), dtype=np.uint8)
        planes[:, 0, 0, 0, 0] = [1, 2]
        planes[1, 1, 0, 0, 0] = 1
        planes[1, 1, 1, 2, 3] = 4
        encoded = base64.b64encode(zlib.compress(planes.tobytes())).decode()
        grid = lc.unpack(encoded)
        np.testing.assert_array_equal(grid[0, 0, 0], [129, 65535, 0])
        np.testing.assert_array_equal(grid[1, 2, 2], [129, 65535, 0])
        np.testing.assert_array_equal(grid[-1, -1, -1], [129, 1, 0])

    def test_interpolation_at_edges_and_between_nodes(self) -> None:
        grid = np.moveaxis(np.indices((2, 3, 4)), 0, -1)
        rgb = lc.interpolate(grid, np.array([[0.5, 1.25, 2.75], [-1, 2, 5]]))
        np.testing.assert_allclose(rgb, [[0.5, 1.25, 2.75], [0, 2, 3]])

    def test_unsupported_colors_do_not_contribute(self) -> None:
        valid = np.zeros((5, 5, 5), dtype=bool)
        valid[1:-1, 1:-1, 1:-1] = True
        delta = np.full((*valid.shape, 3), np.nan)
        delta[valid] = [0.1, 0.02, 0.0]
        out = lc.extend(delta, valid)
        self.assertTrue(np.isfinite(out).all())
        np.testing.assert_array_equal(out[valid], delta[valid])
        self.assertTrue(0 < out[0, 2, 2, 0] <= 0.1)
        np.testing.assert_array_equal(out[0, 0, 0], [0, 0, 0])
        np.testing.assert_array_equal(out[-1, -1, -1], [0, 0, 0])


class ShippedGridTests(unittest.TestCase):
    def setUp(self) -> None:
        data = np.fromfile(lc.OUTPUT, dtype="<i2")
        self.grids = data.reshape(7, 17, 17, 17, 3) / 32767

    def test_look_and_channel_order(self) -> None:
        expected = {
            "astia": [0.116345, 0.551630, 0.829438],
            "velvia": [0.214630, 0.538782, 0.826819],
            "pro-neg-hi": [0.302519, 0.540399, 0.743029],
            "pro-neg-std": [0.300752, 0.550517, 0.723928],
            "eterna": [0.310226, 0.552896, 0.692376],
            "classic-neg": [0.326122, 0.603325, 0.790907],
            "eterna-bleach-bypass": [0.431443, 0.574727, 0.645974],
        }
        self.assertEqual(lc.LOOKS, tuple(expected))
        rgb = np.array([[0.22, 0.55, 0.77]])
        for name, grid in zip(lc.LOOKS, self.grids):
            with self.subTest(look=name):
                actual = rgb + lc.interpolate(grid, rgb * 16)
                np.testing.assert_allclose(actual[0], expected[name], atol=1e-6)

    def test_neutral_endpoints_and_increasing_gray_ramp(self) -> None:
        rgb = np.linspace(0, 1, 1025)[:, None] * np.ones(3)
        for name, grid in zip(lc.LOOKS, self.grids):
            with self.subTest(look=name):
                ramp = rgb + lc.interpolate(grid, rgb * 16)
                np.testing.assert_array_equal(ramp[[0, -1]], rgb[[0, -1]])
                self.assertTrue(np.all(np.diff(ramp, axis=0) > 0))


if __name__ == "__main__":
    unittest.main()
