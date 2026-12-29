# Guide

## The four steps

**Scan.** Drop a PNG, JPEG or TIFF anywhere in the window. Pentimento takes the largest centred A4 portrait crop; the original file is never changed. Adjust **Crop** if the framing is off. **Reading** shows what the machine measures: Light (smoothed brightness), Edges (gradient strength) and Direction (hue gives the edge direction). **Smoothing σ** is in pixels at 768 px and scales with resolution. The rulers are in millimetres; the dashed line is the drawing area inside the margin.

**Proposals.** Each generator draws one proposal with a random take. **Keep** protects a proposal; **Redraw** gives it a new take; **Redraw all** redraws everything not kept. **Original** shows the scan alone. Previews use draft resolution (768 px).

**Refine.** Opens at production resolution (3072 px). Change it under **Resolution** for this visit only. Views: **Hand** (scan only), **Compare** (drag the line), **Both** and **Machine**. Hold Space to see the scan alone. **Take** replays a drawing; **Randomize** draws a new one. **Pen** sets pen width, margin, drawing budget and maximum strokes for every generator. Undo and redo with ⌘Z and ⇧⌘Z. The strip on the left switches proposals and keeps your edits.

**Plot.** Lists ink length, pen-up travel in the current order, pen lifts and points. **Simulate** draws the paths in plotting order. **Export SVG** saves the pen geometry only, named after the generator and take.

A drawing is reproducible from the same scan, crop, smoothing, resolution, settings, take and generator version.

## Field

Counterweight, Tension, Moiré, Loom and Membranes respond to an intervention field. Choose **Field** above the sheet to see it: white is where the pen is most likely to draw, black is protected. The field guides placement and thinning, so some lines can still cross paint.

- **Tonal bias:** −1 prefers dark pigment, 0 is neutral, +1 prefers pale washes. Default +0.85.
- **Pigment protection:** keeps the pen off dense paint, whatever the bias. Default 0.85.
- **Negative space reach:** how far the field fades into bare paper. Default 32 mm.
- Turn the field off to see the generator's original response on the same take.

## Drawing budget

Under **Refine → Pen**, set **Drawing budget (mm)** for pen-down distance and **Maximum strokes** for the number of separate paths. All eight generators default to 8,000 mm and 150 strokes. These settings are upper limits. Pen-up travel is measured separately in Plot.

For a faster plot, lower the stroke limit if the pen lifts frequently, or reduce the distance budget if the drawing has many long lines. The engine simplifies curves and chooses stroke directions to reduce travel. Intentional gaps stay open. Fragments shorter than 5 mm are removed. Streamlines uses a 10 mm minimum unless you set a shorter effective maximum.

## Generators

| Generator | How it answers the painting |
| --- | --- |
| Counterweight | Circles, arcs, triangles and segments take their size and orientation from individual washes. **Equilibrium** balances their placement against the pigment mass. |
| Tension | Straight fans cross the light passages between washes. **Overlap reduction** keeps strands apart; **Edge adherence** slides their ends to nearby edges. |
| Sedimentation | Broken strata follow the distance from pigment and merge between washes. |
| Moiré | Two curved screens follow pale edges. **Screen offset** and **Spacing difference** shape the bands. |
| Loom | Small patches of open weave follow wash contours. **Missing threads** removes groups of adjacent threads. |
| Resonance | Bands of three echoes expand from each wash. The pen finishes one wash before moving to the next. **Overlap reduction** breaks outer echoes where they meet others. |
| Membranes | Cells expand into open pockets. Neighbours share a single curved wall, with partial folds inside each cell. |
| Streamlines | Long gestures grow in both directions along edges above **Gradient threshold**. The threshold scales with analysis resolution. |

A very pale or even scan can give no lines. All generators except Streamlines need visible pigment regions.
