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
pnpm test:extension # desktop gallery, mask editing, refinement and export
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
