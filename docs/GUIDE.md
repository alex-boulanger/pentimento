# Guide

## The four steps

**Scan.** Drop a PNG, JPEG or TIFF anywhere in the window. Pentimento takes the largest centred A4 portrait crop; the original file is never changed. Adjust **Crop** if the framing is off. **Reading** shows what the machine measures: Light (smoothed brightness), Edges (gradient strength) and Direction (hue gives the edge direction). **Smoothing σ** is in pixels at 768 px and scales with resolution. The rulers are in millimetres; the dashed line is the drawing area inside the margin.

**Proposals.** Each generator draws one proposal with a random take. **Keep** protects a proposal; **Redraw** gives it a new take; **Redraw all** redraws everything not kept. **Original** shows the scan alone. Previews use draft resolution (768 px).

**Refine.** Opens at production resolution (3072 px). Change it under **Resolution** for this visit only. Views: **Hand** (scan only), **Compare** (drag the line), **Both** and **Machine**. Hold Space to see the scan alone. **Take** replays a drawing; **Randomize** draws a new one. **Pen** sets pen width, margin, drawing budget and maximum strokes for every generator. Undo and redo with ⌘Z and ⇧⌘Z. The strip on the left switches proposals and keeps your edits.

**Plot.** Check the final route in **Pen**, **On the scan** or **Machine** view. **Export SVG** saves portrait A4 geometry in millimetres. **Export G-code** saves a landscape A4 file for the [LY DrawBot](#ly-drawbot). Both use the same path order and coordinates rounded to 0.001 mm.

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

## Plot preview

**Optimize paths** starts on. It joins unambiguous exact endpoints, adjusts where closed loops start, and tries shorter routes. Resonance retains its wash sequence. Turn optimization off to use the paths as they leave the generator. Travel includes the trip from the work origin to the first mark and the final return.

**Show pen-up travel** adds dashed orange lines to the preview only. **Simulate** runs at 20× speed. A hollow marker shows travel with the pen up and a filled marker shows the pen down. Drag the progress control to inspect the route. Estimated time includes programmed speeds and servo pauses. Acceleration, controller buffering and sender delays can add time.

## LY DrawBot

The G-code profile is specific to the LY DrawBot used for this project. Check that the selected device uses the same servo commands. The profile uses `M3 S0` for pen up with a 0.2 s wait and `M3 S1000` for pen down with a 0.1 s wait. It retains the original profile's repeated lifts and waits between strokes. Drawing runs at 1,500 mm/min and travel at 3,000 mm/min.

1. Inspect **Machine** view. Rotate the portrait artwork a quarter turn counterclockwise, so its original top-left corner is now at the bottom left. The plotter area is 297 × 210 mm. There is no automatic scaling, centring or offset.
2. In Universal Gcode Sender (UGS), verify the active work origin at the bottom left, the available travel and the pen lift before running a file. The file assumes absolute millimetres and an established work origin. It leaves homing and origin setup to the operator.
3. Preview the [calibration G-code](calibration/a4.gcode) in UGS and test on scrap A4 with the matching setup. Look for an arrow pointing right near the lower left, corner marks inset 15 mm, and a 20 mm square centred on the sheet. The [portrait SVG](calibration/a4.svg) shows the original orientation.
4. After confirming alignment, open the exported `.gcode` in UGS and check its preview before starting the plot. The final move returns to work zero with the pen raised. Pentimento never sends USB commands.
