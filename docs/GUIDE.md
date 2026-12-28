# Guide

## The four steps

**Scan.** Drop a PNG, JPEG or TIFF anywhere in the window. Pentimento takes the largest centred A4 portrait crop; the original file is never changed. Adjust **Crop** if the framing is off. **Reading** shows what the machine measures: Light (smoothed brightness), Edges (gradient strength) and Direction (hue gives the edge direction). **Smoothing σ** is in pixels at 768 px and scales with resolution. The rulers are in millimetres; the dashed line is the drawing area inside the margin.

**Proposals.** Each generator draws one proposal with a random take. **Keep** protects a proposal; **Redraw** gives it a new take; **Redraw all** redraws everything not kept. **Original** shows the scan alone. Previews use draft resolution (768 px).

**Refine.** Opens at production resolution (3072 px). Change it under **Resolution** for this visit only. Views: **Hand** (scan only), **Compare** (drag the line), **Both** and **Machine**. Hold Space to see the scan alone. **Take** replays a drawing; **Randomize** draws a new one. Undo and redo with ⌘Z and ⇧⌘Z. The strip on the left switches proposals and keeps your edits.

**Plot.** **Pen** sets the pen width, the margin and, for some generators, the drawing budget. **Plot** lists ink length, pen-up travel in the current order, pen lifts and points. **Simulate** draws the paths in plotting order. **Export SVG** saves the pen geometry only, named after the generator and take.

A drawing is reproducible from the same scan, crop, smoothing, resolution, settings, take and generator version.

## Field

Counterweight, Tension, Moiré, Loom and Membranes respond to an intervention field. Choose **Field** above the sheet to see it: white is where the pen is most likely to draw, black is protected. The field guides placement and thinning, so some lines can still cross paint.

- **Tonal bias:** −1 prefers dark pigment, 0 is neutral, +1 prefers pale washes. Default +0.85.
- **Pigment protection:** keeps the pen off dense paint, whatever the bias. Default 0.85.
- **Negative space reach:** how far the field fades into bare paper. Default 32 mm.
- Turn the field off to see the generator's original response on the same take.

## Drawing budget

Counterweight, Membranes and Moiré limit pen-down distance (default 8,000 mm). Travel and pen lifts are not counted.

- **Counterweight and Membranes** remove inner layers evenly when over budget. If one outline per group is still too long, the outlines shrink around their centres. Closed shapes stay closed.
- **Moiré** widens both screens together to stay under budget, with at most 288 strokes. It draws up to four zones, fewer if there is little room between washes.

## Generators

| Generator | How it answers the painting |
| --- | --- |
| Counterweight | Groups of circles, arcs, triangles or segments balance the weight of the dark pigment. |
| Tension | Straight fans cross the light passages between washes. **Overlap reduction** keeps strands apart; **Edge adherence** slides their ends to nearby edges. |
| Sedimentation | Broken strata follow the distance from pigment and merge between washes. |
| Moiré | Two curved screens follow pale edges. **Screen offset** and **Spacing difference** shape the bands. |
| Loom | Warp and weft run through light spaces and skip threads over dense washes. |
| Resonance | Echoes expand from the largest wash outlines. **Overlap reduction** breaks outer echoes where they meet others. |
| Membranes | Layered elastic loops swell into light areas and yield to dense pigment. |
| Streamlines | Short strokes follow gradients above **Gradient threshold**. |

A very pale or even scan can give no lines. All generators except Streamlines need visible pigment regions.
