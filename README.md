# Pentimento

**Lines drawn by a machine, onto a painting made by hand.**

Pentimento is a desktop studio for pen plotters. You paint a sheet, scan it, and import the scan. Pentimento reads the washes and proposes line drawings that answer them. You choose one, adjust it, and export an SVG or LY DrawBot G-code to draw back onto the same sheet.

| Proposals | Refine |
| --- | --- |
| ![Eight line drawings proposed over the same watercolour scan](docs/proposals.png) | ![One proposal open for refining, with its settings](docs/refine.png) |

## What's in it

- **Eight generators:** Counterweight, Tension, Sedimentation, Moiré, Loom, Resonance, Membranes and Streamlines.
- **The machine's reading** of your painting: light, edges, direction and where it may draw.
- **Hand, Compare, Both and Machine** views of the same sheet.
- **Takes:** the same scan, settings and take number always give the same drawing.
- **Pen settings:** pen width, margin, drawing budget and maximum strokes for all eight generators. The default limits are 8 m of ink and 150 strokes.
- **Plot check:** route optimization, pen-up travel, lifts, estimated time and machine simulation.
- **Export** portrait A4 SVG or landscape A4 G-code for the [LY DrawBot setup](docs/GUIDE.md#ly-drawbot).

## What you need

- macOS. Pentimento is developed on a Mac; other systems are untested.
- A scan or photo of your sheet: PNG, JPEG or TIFF, up to 64 MiB and 50 megapixels. It is cropped to A4 portrait.
- A plotter workflow that takes SVG, or the configured LY DrawBot with a G-code sender such as UGS.

## Run it

Pentimento is an early version distributed as source. Projects last for one session. Extension’s [LaMa reconstruction](docs/GUIDE.md#local-reconstruction) downloads a 208 MB model on first use and caches it for offline use.

You need Node.js 24, pnpm 11, Rust and [uv](https://docs.astral.sh/uv/). From the repository root:

```sh
pnpm install
uv sync --directory apps/vision
pnpm dev
```

The studio opens in its own window. To build the app, run `pnpm build`.

Check [alignment and scale on scrap paper](docs/GUIDE.md#ly-drawbot) before plotting on a painting. Pentimento exports files. The sender handles the plotter connection.

## Extension

In Studio, choose **Drop a scan → Extension** to draw on an existing wash, fill a blank reserve with local LaMa reconstruction, or combine both. Disable both masks to plot the whole scan. Compare Relief, Diffusion, Vortex, Orbit, Displacement, Refraction, Caustics and Chromatic Moiré. Preview optional overlap onto paint before exporting the masked drawing. See the [mask controls](docs/GUIDE.md#extension).

Run `pnpm suture` to open a standalone [tape-strip comparison](docs/SUTURE.md). Try the synthetic study or open a local scan to compare two ways of continuing a painted gesture across a reserved strip.

## More

- **[Guide](docs/GUIDE.md):** the four steps, the field and the drawing budget
- **[Changelog](CHANGELOG.md):** what's new
- **[Developing Pentimento](docs/DEVELOPING.md):** building, testing and how it works inside
- **[PRD](docs/PRD.md):** the original plan
- **[Perception and Extension](docs/PRD-PERCEPTION-EXTENSION.md)** explores new generators for interpreting a painting and continuing it through a strip of reserved paper.

## Licence

MIT. See [LICENSE](LICENSE). Familjen Grotesk is under the SIL Open Font License.
