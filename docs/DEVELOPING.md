# Developing Pentimento

| Document | What it's for |
| --- | --- |
| [Guide](GUIDE.md) | how the studio behaves |
| [PRD](PRD.md) | the original plan |
| [Changelog](../CHANGELOG.md) | what changed |

## Commands

Requires Node.js 24, pnpm 11, Rust and uv with Python 3.11 or newer.

```sh
pnpm install && uv sync --directory apps/vision
pnpm dev        # open the studio window (Tauri, Vite on port 1420)
pnpm build      # type-check, bundle the vision worker with PyInstaller, build the app
pnpm test       # Vitest (engine, versions) and pytest (vision)
pnpm suture     # standalone tape-strip comparison in the browser
pnpm test:extension # mask editing, reconstruction caching and navigation
pnpm test:suture # import, compare, edit and export in headless Chrome
pnpm test:e2e   # Scan → Proposals → Refine → Plot in Chrome against the real vision worker
```

`pnpm test:e2e` looks for Chrome in `/Applications`. Set `CHROME_BIN` to use another Chrome or Chromium. It serves the studio on port 1421 with the Tauri bridge replaced by `apps/studio/e2e/tauri.ts`.

The built app lands in `apps/studio/src-tauri/target/release/bundle/`.

## Layout

| Path | What it does |
| --- | --- |
| `apps/studio/src` | React studio: one file per step (`Scan`, `Proposals`, `Refine`, `Plot`), `Sheet` for the canvas, `desktop.ts` for the Tauri bridge |
| `apps/studio/src-tauri` | Tauri shell: starts the vision worker and saves SVG and G-code files |
| `apps/vision` | Python and OpenCV: crop, analysis maps and pigment regions |
| `packages/composition` | composition schema (Zod), generator registry and their controls |
| `packages/engine` | generators and geometry, in millimetres, independent of React |
| `packages/renderer` | canvas drawing and analysis map rendering |

## How the pieces talk

The studio calls the Tauri command `analyze` with the scan bytes and an `x-settings` header (resolution, crop, smoothing). Rust keeps one vision worker running: `uv run python main.py` in development, the bundled `pentimento-vision` sidecar in a build. It writes one JSON settings line, then the scan bytes, to the worker's stdin. The worker answers with a little-endian int32 length, then the payload. A negative length means the payload is a UTF-8 error message.

The payload, for a sheet `w × h` pixels:

1. RGBA8 preview, `w × h × 4` bytes
2. tangent field, interleaved float32 pairs, `w × h × 8` bytes
3. smoothed luminance, `w × h` bytes
4. pigment features in float32: darkness and distance-to-paint (mm) grids, 420 × 594 each (0.5 mm cells), then up to 24 contours, each a vertex count followed by x/y pairs in mm

Generators run in up to two web workers (`trace.worker.ts`); analysis maps render in `map.worker.ts`. The studio keeps one analysis per resolution for the current crop and smoothing. Scan and Proposals use 768 px; Refine and Plot use 3072 px unless changed.

Routes are `/`, `/proposals`, `/refine/:generator` and `/plot/:generator`. The scan lives in memory, so reloading returns to `/`.

### Perception study

The default Extension test simulates LaMa offline. The six-scan test below runs the real model and checks analysis scales, the rotated mask display and plot export.

Watercolor runs on demand in `watercolor.worker.ts`. It reads the 543 × 768 RGBA composite directly and keeps six float32 planes separate from the byte-based Perception readings. A weighted combination of sheet and expanded selection percentiles sets one calibration across the sheet. Direction is an axial angle measured in half turns. In `diffusion.ts`, eight neighbour fluxes on a 0.75 mm grid conserve mass and favour travel along edges. First arrival is measured against a progressively lighter threshold. A slope limit reduces stacking before marching squares extracts the fronts. Spread is an artistic time control. The dry scan cannot recover actual wetting times.

The Colour lab runs in `colour.worker.ts` on demand using the same reconstructed RGBA sheet as the vision worker. `packages/engine/colour.ts` converts sRGB to OKLab, excludes near-white neutral paper and filters the remaining colour at two scales. PCA uses the centred a/b covariance without lightness. Scalar fields use the 2nd and 98th percentiles with a noise floor. Signed fields retain zero, and paired channels share a gain to preserve vector direction. The selected fields and grid controls reuse the current scale’s result. Draw this grid transfers those controls to Displacement. The lab and Drawing share the same grid geometry in `packages/engine/chromatic.ts`. Drawing passes only the selected one or two colour planes to `study.worker.ts`. Studio defaults to Adaptive under Refraction. `analog.ts` separates pigment at three tent filter radii (26, 6 and 1 pixels), adds measured edge strength to the two detail bands and mixes signed contributions before clamping. The same field can replace Relief Height’s intensity or drive Displacement. A smoothed activity map controls wave amplitude and phase advance. Interference propagates the two signed OKLab palette axes at a wavelength ratio of 1 to 0.74 and sums them before limiting displacement. The original Waves mode skips this modulation. It advances a complex amplitude in 0.5 mm steps on a 1 mm transverse grid. Colour gradients drive oscillations and a complex Laplacian couples neighbouring samples. Pen spacing determines where the result is sampled. This is a drawing model inspired by diffraction. A zero or omitted wavelength selects the original Rays mode, which approximates bending by sampling the transverse gradient every 0.5 mm. Vector fields project onto (0.8, 0.6). Slope decays exponentially with distance unless Carry is Full. Both methods use the same clipping and export pipeline as Relief.

The `perception` flag on the vision command accepts a 543 × 768 RGBA composite. It returns 17 unsigned byte planes. Each of three Gaussian scales contains combined CIELAB gradient strength, lightness gradient, chromatic gradient, dark ridge response and tangent angle modulo π. The last two planes contain edge persistence and relative darkness. The inspector changes contrast and clips the view locally. The Drawing tab sends these planes to `study.worker.ts` for Relief, Vortex and Orbit. Current, Vortex and Orbit share a displacement field derived from the intensity plane. Two coverage-normalized filters separate local variation from broad washes. The 5th and 95th percentiles of painted samples set the contrast range with a floor for nearly flat scans. Vortex follows the rotated gradient with a small inward pull. Orbit extracts contours of distance from the page centre displaced by the wash. In Relief, Height projects local tone differences onto parallel sections. Current blends the measured tangent with the wash field. Gravity advects grid points along a smoothed pigment gradient. In `optics.ts`, Caustics projects lines through the two-dimensional gradient of the smoothed Analog noise mix. Chromatic Moiré displaces two equal-pitch screens independently with the two selected signed colour components. Adaptive density integrates local pigment differences along each axis and warps the finished paths before offset. It defaults to zero. The worker clips full-sheet curves to the union of the active registration insets before optimizing travel. With no masks, it uses the full drawing within the pen margin. Only the reserve enters LaMa’s cache key. Disabling it skips all model calls. Overlap samples visible pigment, persistent edges and tangent alignment along the original sheet paths. The six-scan test exercises all eight drawings, both preview areas, overlap highlighting and masked exports.

### Local LaMa inference

The same worker accepts a `lama` action in `x-settings`. The control actions `check`, `download`, `status` and `cancel` return JSON. The `run` action takes the original scan and a rectangular mask in page millimetres. It returns 543 × 768 RGBA bytes for the reconstruction layer. Use only pixels inside the opening.

`apps/vision/lama.py` pins the Hugging Face revision, byte count and SHA-256 for [Carve/LaMa-ONNX](https://huggingface.co/Carve/LaMa-ONNX). The download goes to a temporary file beside the final blob under `HF_HUB_CACHE/models--Carve--LaMa-ONNX/blobs`. The hub defaults to `$HF_HOME/hub`, usually `~/.cache/huggingface/hub`. The app bundles ONNX Runtime. Model weights stay outside the app bundle.

For the first-use and cancellation test, run `HF_HOME=$(mktemp -d) LAMA_FIRST_USE=1 pnpm test:extension` with `HF_HUB_CACHE` unset. This starts a real download. With the verified model cached, run `EXTENSION_SCANS=/path/to/scans pnpm test:extension` on the six numbered scans. Set `PREVIEW_DIR` to an existing directory to save comparisons.

## Design

Dark, sparse, one typeface (Familjen Grotesk, in `apps/studio/src/fonts` with its licence) plus the system monospace for figures. The only colour in the interface is the dominant pigment of the scan (`pigment.ts`), set as `--hand`. Analysis maps are shown as they are, never stylised.

## Versions

`VERSION` holds the version. `package.json`, `apps/studio/package.json`, `apps/studio/src-tauri/Cargo.toml` and `apps/vision/pyproject.toml` must match it; `tests/version.test.ts` checks this. Record changes in [CHANGELOG.md](../CHANGELOG.md) under **Unreleased**, then move them under the new version when it ships.

## Plot export verification

The engine builds one plot job for both exports and playback. The desktop app has no vpype runtime dependency. The calibration test compares native output with the standard LY DrawBot fixture generated using vpype 1.15.0 and vpype-gcode 0.13.0. With the sibling pen-plotter checkout and its environment installed, verify the reference from the repository root.

```sh
../pen-plotter/.venv/bin/vpype -c ../pen-plotter/calibration/ly_drawbot.toml \
  read docs/calibration/a4.svg pagerotate -o landscape gwrite - | diff -u docs/calibration/a4.gcode -
```
