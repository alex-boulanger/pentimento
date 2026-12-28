# Pentimento

A local studio for exploring generative pen interventions on physical artwork. This first experiment follows [Phase 1 of the PRD](PRD.md).

## Run locally

Use Node.js 24, pnpm 11 and uv with Python 3.11 or newer. From the repository root run

```sh
pnpm install
uv sync --directory apps/vision
pnpm dev
```

Open the URL Vite prints (usually http://localhost:5173). Vite proxies /api to the local FastAPI service on port 8000. Both processes stop with Ctrl+C.

## Studio navigation

Studio uses `/` for Import, `/explore` for the gallery and `/refine/:generator` for individual proposals. Use the arrows in Refine to switch generators or browser Back and Forward to retrace your steps. From Import, **Resume current scan** reopens the gallery with your takes and edits.

The scan lives in memory. Reloading or opening a link in a new tab returns to Import. When serving the production build, route Studio paths to `index.html` and keep `/api` routed to FastAPI.

## Try a scan

1. Drop a PNG, JPEG or TIFF anywhere in the studio or click to browse (up to 64 MiB and 50 megapixels). The service takes the largest centered portrait A4 crop before analysis, leaving the original untouched. Check the framing in Scan view before plotting.
2. Open A4 crop to adjust scale and position. Position only moves along axes with spare pixels. Changes to crop, resolution or Gaussian smoothing resend the original to the local service and retrace the paths. No files are saved by the service.
3. Explore shows eight draft interpretations. Choose **Show original** to compare them with the scan. Each preview starts with a random Take. Use ↻ to randomize one take or **New variations** to randomize all unpinned takes. Pins protect against rerolls. Changes to the source crop or smoothing still affect every proposal.
4. Open a proposal to refine its take, influence, density, scale, variation and generator controls. **Explore** keeps your edits. Reproducing a result requires the same scan, framing, resolution, smoothing, take, settings and generator version. Opening a preview keeps its Take when switching to Production. Use **Randomize** for a fresh seed or enter a Take number to replay it. Reimporting creates new takes. Crop and analysis settings affect the drawing without changing the seed.
5. Scroll to zoom, drag to pan and double-click to fit. These controls and scan opacity affect only the preview. Composite starts at 60% scan opacity. Hold “Hold for original” to compare with the current crop at full opacity.
6. Inspect Luminance for smoothed brightness, Gradient for edge strength and Tangent for direction. Tangent hue rotates clockwise from red for rightward vectors. Brighter colors mean stronger gradients. Smoothing is expressed in pixels at the 768 px reference resolution and scales with analysis height.
7. Switch between Scan, Composite and Paths. For Streamlines, lower the gradient threshold for subtle marks. Seed spacing also sets the collision grid size and does not guarantee a minimum distance between lines.
8. Opening a proposal automatically switches to Production (3072 px). You can change resolution while refining. Returning to Explore restores Draft (768 px). Export always uses the current preview paths. Under Output, set the centerline margin (1–50 mm, default 1 mm) and pen width (0.01–1 mm, default 0.2 mm) for this composition. The SVG contains only pen geometry.

Test alignment and 100% scale on a spare sheet before plotting. Registration correction, project saving, path optimization and plotter control are outside this bootstrap. Reloading clears the session.

## Spatial response

Counterweight, Tension, Moiré, Loom and Membranes favor pale washes and nearby gaps by default. In Refine, select **Intervention** to inspect the field. White indicates where the pen is most likely to draw. Black indicates protected areas. The field guides line placement and thinning, so some strokes can still cross dark pigment.

- **Tonal bias** ranges from −1 (prefer dark pigment) through 0 (neutral) to +1 (prefer pale washes). The default is +0.85.
- **Pigment protection** reduces drawing over dense paint independently of bias. The default is 0.85. Reduce it to explore darker tones.
- **Negative space reach** controls the fade into bare paper. It defaults to 32 mm from detected paint.
- Turn off **Use intervention field** to compare the original generator on the same scan and take.

## Plotting budget

Counterweight and Membranes start with five groups of ten lines. Adjust group count and lines per group independently. The default 8,000 mm budget limits pen-down distance only. The studio shows the actual distance under Output. Pen lifts and travel also contribute to plotting time.

If a drawing exceeds the budget, the engine removes intermediate layers evenly across the groups. When one outline per group still exceeds the limit, it scales those outlines around their centers. Closed shapes stay closed. Spatial response guides placement without clipping these forms.

Moiré uses the same drawing budget. It widens both screens’ spacing together to keep pen-down distance under budget and limit the drawing to 288 strokes. Choose up to four zones. Fewer zones may appear if there is little room between washes.

## Generators

| Generator | How it uses the watercolor |
| --- | --- |
| Counterweight | Groups of circles, arcs, triangles or segments balance the dark pigment’s center of mass. |
| Tension | Straight fans favor light passages between washes, breaking where paint is dense. Overlap reduction (default 0.7) discourages crowded connections and keeps strands in order. Set it to 0 for the original routing and twist. Edge adherence slides both ends of each strand along its axis to nearby pigment boundaries. Set it to 0 for flat ends or 1 for full alignment. Ends without a nearby crossing stay in place. |
| Sedimentation | Broken strata follow distance from pigment, merging between nearby washes. |
| Moiré | Two curved screens follow pale wash boundaries. Screen offset and spacing difference control optical bands. Displacement bends the second screen in response to pigment. |
| Loom | Warp and weft alternate in light spaces with missing threads over dense washes. |
| Resonance | Expanding echoes follow the largest wash contours. Overlap reduction (default 0.65) gives inner echoes priority and breaks outer echoes where they run into existing lines. Zero keeps all echoes. |
| Membranes | Layered elastic loops expand into light areas and compress near dense pigment. |
| Streamlines | Short strokes trace gradients above an adjustable threshold. |

A very pale or uniform image may yield no marks. The seven region-based generators require detectable pigment regions. Gallery previews always use draft resolution. Higher resolutions can change the geometry, so inspect the selected resolution in Refine.

## Development

- `pnpm build` checks TypeScript and builds the studio. The production bundle needs a server forwarding /api to vision.
- `pnpm test` runs Vitest and the Python API tests. For Python alone use `uv run --directory apps/vision pytest`.
- With the studio running, use `STUDIO_URL=http://localhost:5173 CHROME_BIN="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" node tests/explore.mjs` to test the gallery. Adjust the URL and Chromium executable to match your machine.
- `apps/vision` computes grayscale luminance and Sobel gradients. The response contains a row-major RGBA8 preview followed by interleaved little-endian float32 tangent pairs and an 8-bit smoothed luminance plane. X-Width, X-Height and X-Layout describe all three planes. With `features=true`, the response appends little-endian float32 pigment density and distance (mm) grids, each 420 × 594, then external contours until the end of the buffer. Each contour starts with a vertex count followed by x/y pairs in mm.
- `apps/studio` uses up to two generator workers and reuses analysis by resolution for the current crop and smoothing. `packages/composition` validates settings, `packages/engine` samples fields and generates geometry in millimeters, and `packages/renderer` draws the preview.
