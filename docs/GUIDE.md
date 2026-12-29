# Guide

## Choose a generation type

Click **Drop a scan** to choose a mode before opening a file. If you drag a file into Studio, choose the mode for that file in the same dialog.

## Extension

Use **Extension** for a rectangular area left blank on the painting. Check the centred portrait A4 crop against the physical sheet before plotting.

1. Drag the centred rectangle onto the blank paper. Drag a corner to resize it and the handle above it to rotate. **Reset** restores the centred 80 × 140 mm rectangle. For an enclosed white rectangle, try **Detect white area** and click inside it.
2. Set the registration allowance. The dashed inset includes this allowance and the pen radius. Select **Use mask**.
3. Compare the five proposals in **Detail** or **Sheet**. **Original** hides the pen work. **Keep** protects a take from **Redraw all**. Selecting a card opens **Refine**. Return to **All proposals** to compare your changes. Moving or resizing the mask starts a fresh set of takes.
4. **Overlap** defaults to 2 mm. Up to eight supported stroke ends can cross onto paint. Adjust each proposal from 0 to 8 mm. Zero keeps all pen centres inside the registration inset. The limit includes the pen radius in the digital drawing. Check physical registration on scrap paper first.
5. Use **Variation** (default 12%) to adjust fine pen movement. **Take** changes that detail while keeping the main gestures, endpoints and spacing decisions fixed. At 0% all takes produce the same geometry. Choose **Plot** and inspect **On the scan** before exporting SVG or G-code. Both exports contain the final pen strokes, including any overlap.

### Extension methods

| Proposal | What to look for |
| --- | --- |
| Imprint | Clusters of broken strokes responding to brush size and local texture. Adjust presence, fragmentation and texture. |
| Hatching | Shorter, closely spaced passages in dense paint. Adjust density, contrast and the influence of local directions. |
| Undercurrent | Longer gestures that follow changes in local direction. Flow controls how many curves compete for space, curvature adjusts their bends and persistence sets how far they travel. |
| Transcription | Grouped contours of the estimated wash. Adjust tonal bands, reach and spacing. |
| Suture | **All edges** pairs marks by direction and colour around the rectangle. Strokes travel in small groups between the selected anchors. Inspect **Show anchors**. The earlier **Local tangents** and **Whole sheet** modes match two opposite edges. |

### Inspect a drawing

Studio estimates paper colour and grain outside the reserve. It blends the visible sheet’s tonal range with the range in a 12 mm band around the mask. Only analysis uses this stretch. Near-uniform paper stays quiet.

Open a proposal and choose **Reading** above the sheet. Toggle **Show ink** to isolate a layer, or hold Space outside the controls for the original scan. Zoom and pan stay fixed. Diagnostic layers never enter SVG or G-code.

- **Light**, **Edges** and **Direction** show the original scan analysis, including the tape edges. The engine estimates what belongs inside the opening using visible paint outside the mask.
- **Boundary** shows sampled colours and local directions. Longer ticks mean stronger directional evidence. **Pigment** and **Texture** shade the predicted fields inside the mask. Darker means stronger. **Flow** shows local stroke directions. These fields guide the three brush methods and overlap selection.
- **Placement** shows where Imprint, Hatching or Undercurrent favours starting marks. Orange dots show accepted entries. **Gestures** shows the main curves before the generator breaks them into groups. **Confidence** shows how strongly nearby directions agree. Change **Take** to see how the pen follows the same structure.
- **Wash** shows Transcription's own tonal interpolation. Suture has **Show anchors** for its matched-edge analysis.
- **Overlap** highlights extended stroke ends in orange. Set overlap to zero to compare.

## Intervention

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
