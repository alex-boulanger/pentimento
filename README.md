# Pentimento

**Lines drawn by a machine, onto a painting made by hand.**

Pentimento is a desktop studio for pen plotters. You paint a sheet, scan it, and import the scan. Pentimento reads the washes and proposes line drawings that answer them. You choose one, adjust it, and export an SVG for the plotter to draw back onto the same sheet.

| Proposals | Refine |
| --- | --- |
| ![Eight line drawings proposed over the same watercolour scan](docs/proposals.png) | ![One proposal open for refining, with its settings](docs/refine.png) |

## What's in it

- **Eight generators:** Counterweight, Tension, Sedimentation, Moiré, Loom, Resonance, Membranes and Streamlines.
- **The machine's reading** of your painting: light, edges, direction and where it may draw.
- **Hand, Compare, Both and Machine** views of the same sheet.
- **Takes:** the same scan, settings and take number always give the same drawing.
- **Pen settings:** pen width, margin, drawing budget and maximum strokes for all eight generators. The default limits are 8 m of ink and 150 strokes.
- **Plot check:** ink length, pen lifts and a drawing simulation.
- **SVG export** in millimetres on A4 portrait.

## What you need

- macOS. Pentimento is developed on a Mac; other systems are untested.
- A scan or photo of your sheet: PNG, JPEG or TIFF, up to 64 MiB and 50 megapixels. It is cropped to A4 portrait.
- A pen plotter that takes SVG.

## Run it

Pentimento is an early version: there is no download yet, and nothing is saved between sessions.

You need Node.js 24, pnpm 11, Rust and [uv](https://docs.astral.sh/uv/). From the repository root:

```sh
pnpm install
uv sync --directory apps/vision
pnpm dev
```

The studio opens in its own window. To build the app, run `pnpm build`.

Before plotting on a painting, test alignment and 100% scale on a spare sheet. Registration, path optimisation and plotter control are not in this version.

## More

- **[Guide](docs/GUIDE.md):** the four steps, the field and the drawing budget
- **[Changelog](CHANGELOG.md):** what's new
- **[Developing Pentimento](docs/DEVELOPING.md):** building, testing and how it works inside
- **[PRD](docs/PRD.md):** the original plan

## Licence

MIT. See [LICENSE](LICENSE). Familjen Grotesk is under the SIL Open Font License.
