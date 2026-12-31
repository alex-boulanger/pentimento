# Guide

## Choose a generation type

Click **Drop a scan** to choose a mode before opening a file. If you drag a file into Studio, choose the mode for that file in the same dialog.

## Extension

Choose **Extension** to use the painting as a field for pen strokes. Check the centred portrait A4 crop against the physical sheet before plotting. Both masks are optional.

| Reconstruct blank area | Draw on paint | Where the pen draws |
| --- | --- | --- |
| On | Off | Inside the teal reserve, using LaMa’s reconstruction. This is the default. |
| Off | On | Inside the orange rectangle, using the original scan. |
| On | On | Across both areas. Only the teal reserve is reconstructed. Overlapping areas are drawn once. |
| Off | Off | Across the whole sheet within the paper margin, using the original scan. |

1. Enable the areas you want. When both are on, choose **Edit reserve** or **Edit paint**. Drag the selected rectangle to move, its corners to resize, and the round handle to rotate. **Reset** centres the active rectangle. To find an enclosed reserve, select **Detect white area** and click inside it.
2. The dashed inset includes registration allowance and pen radius. Both selections use the same allowance. Turn both masks off for **Use whole sheet**.
3. Continue to **Draw**. One drawing is generated from the entire painting and clipped to the selected areas. Try **Relief**, **Diffusion**, **Vortex**, **Orbit**, **Displacement**, **Refraction**, **Caustics** and **Chromatic Moiré**. **Reconstruction** is available when LaMa filled a reserve. Paint-only and whole-sheet jobs skip LaMa and its download.
4. Review the plot and export SVG or G-code. Use **Edit mask** to change the selection. Moving the orange rectangle keeps the cached reconstruction for the same scan and reserve.

### Local reconstruction

Extension uses LaMa on your Mac. Confirm the 208 MB model download from [Hugging Face](https://huggingface.co/Carve/LaMa-ONNX) on first use. The dialog shows progress and lets you cancel or retry. Studio verifies and caches the model for offline use. Cancelling leaves the mask in place. The scan stays on your Mac. Large openings can lose detail in the 512 × 512 model input.

### Explore Perception

In **Draw**, select **Analysis** to inspect the completed sheet. Choose **Drawing** to return to the pen preview.

1. Switch between **Original**, **Reconstruction** and **Analysis** while keeping the same zoom. Drag to pan and double-click to fit the sheet.
2. Start with **Edges** at **Medium** (1.5 mm). Try **Fine** (0.5 mm) for small deposits and **Broad** (4 mm) for large washes. **Persistent** combines evidence from all three scales.
3. Compare **Lightness** and **Colour** to separate brightness transitions from changes in hue or saturation. **Ridges** highlights the centres of dark deposits. In **Direction**, hue indicates the orientation along an edge. **Intensity** shows relative darkness across the sheet.
4. **Sheet** shows the map on white. **Mask** reveals it inside the opening on the original scan. **Overlay** places the map over the reconstruction. Increase **Sensitivity** to reveal faint marks. **Reset** returns to the medium edge map.

Each map adapts to the contrast of this sheet. Darkness is relative within a map. Paper margins, grain and small differences along the reconstructed seam can all register as edges. Compare against the reconstruction before interpreting a straight line as pigment.

### Colour lab

Open **Draw → Analysis → Colour lab** after reconstruction. With reconstruction disabled the lab uses the original scan. These previews leave the drawing and exports unchanged. Start with **On wash** and compare **Colour vectors** with **Palette vectors** on the same scan.

- **Colour vectors** moves points horizontally along OKLab’s green-to-red axis and vertically along its blue-to-yellow axis. **Palette vectors** centres the colours on the painting’s average and rotates those directions to follow its two main axes of colour variation. The percentage tells you how much variation the first axis captures.
- **Lightness** and **Chroma** separate brightness from colour intensity. **Axis a**, **Axis b**, **Palette 1** and **Palette 2** isolate each signed component.
- **Colour distance** compares the local wash to its surroundings in all three OKLab dimensions. **Local contrast** compares only lightness. If a boundary appears in the first and disappears in the second, colour is carrying that edge. **Structure** combines fine detail and broader changes.
- Use **Field** to inspect values. **Grid** shows the geometry alone. **On wash** places it on the reconstructed painting. Scalar fields move points vertically. Vector fields move points in two dimensions.
- Set **Displacement** to zero for a regular grid, then increase or invert it. **Grid spacing** sets the distance in millimetres before deformation. **Inside mask only** clips the preview to the reserve. **Scale** adjusts smoothing independently of the drawing controls.

Choose **Draw this grid** to transfer the field, smoothing scale, spacing and signed displacement to Drawing at 0°. Drawing applies the active masks, registration inset, overlap and pen margin before export. The lab preview can include lines that fall outside those limits.

### Watercolor

Open **Draw → Analysis → Watercolor** or choose **Inspect watercolor** inside Diffusion. Compare the full sheet, the active masks and an overlay on the painting. Hold Space to see the original scan.

- **Pigment** combines lightness, colour and local contrast. It reveals faint differences within a wash.
- **Diffusion** estimates where colour could spread more easily. It uses the softness of the transitions visible in the dry scan.
- **Boundaries** shows coherent wash edges. **Deposits** shows darker rims and pools.
- **Direction** uses hue for the tangent along each edge. Faint colours indicate lower confidence.
- **Chromatic variation** highlights colour transitions even where brightness barely changes.

The analysis uses the whole painted sheet and, when selected, the masks with 12 mm of surrounding paint. Moving a mask can change sensitivity. The simulation always runs across the painting before clipping. Straight white paper margins are excluded when a clear, abrupt wash boundary spans most of the sheet.

Choose **Draw diffusion** to plot the calculated fronts. Start with **Spread** at 55% and **Fronts** at 28. Increase Spread to let adjacent deposits merge. Reduce Fronts to leave more paper visible. Fronts counts sampled stages of the simulation. Each stage can produce several strokes or none.

### Analog noise

Open **Analysis → Analog noise** to inspect **Macro** (broad pigment), **Medium** (transitions) and **Micro** (fine deposits). Blue shows positive detail and orange shows negative detail. The sliders change **Mix**. Individual layers always show their original signal. Start at 85%, 65% and 20%. For a softer result, reduce Micro first.

Choose **Draw adaptive waves** to use the mix. In Drawing, **Inspect mix** returns to the analysis. Switch back with **Drawing** to preserve your selected method. **Use analog noise** also feeds the same mix into Relief Height or Displacement. The settings are shared for the current drawing session.

### Draw from Perception

The first calculation uses the completed painting across the full sheet. The original scan remains available throughout. All eight drawings use the same 0.2 mm pen.

| Experiment | Adjustment |
| --- | --- |
| Diffusion | Simulates pigment spreading from the reconstructed or scanned washes. The pen traces the advancing fronts. Pale uniform areas can stay empty. |
| Relief · Height | **Height** lifts dark folds up to a nominal 60 mm. Use negative values to invert the terrain. **Smoothing** softens fine ripples. **Horizontal shift** moves darker areas along the lines. |
| Relief · Current | **Bend** steers long lines along the painting’s edge directions. **Wash influence** blends from edge direction at zero to variations in pigment intensity at 100%. The same settings reproduce the same curves. |
| Relief · Gravity | **Pull** draws neighbouring lines toward darker pigment in two dimensions. A broader scale spreads the attraction over a larger area. |
| Vortex | **Swirl** turns the flow along changes in pigment. Flat washes leave the flow straight. **Angle** rotates the incoming flow. |
| Orbit | At zero **Distortion**, rings share the centre of the sheet. Increase distortion to push the rings outward in darker washes and inward in lighter ones. |
| Displacement | Pick **Parallel**, **Grid**, **Circles**, **Spiral** or **Radial**. Adjust displacement from −15 to 15 mm. Scalar fields lift lines, expand rings or push spokes sideways. Vectors move each point in two dimensions. Radial spacing is measured 90 mm from the centre. An open hub reduces ink buildup. |
| Caustics | The Analog noise mix acts as a lens. **Focus** bends the lines toward pigment changes in two dimensions. Negative values reverse the pull. A small **Lens radius** picks up narrow deposits. Increase it to follow larger folds. |
| Chromatic Moiré | Two sets of parallel lines cross and form interference bands. **Palette** uses the painting’s principal colour axes. **OKLab** uses fixed red–green and yellow–blue axes. **Warp** moves each set according to its own axis. Reduce **Crossing angle** for wider bands. Both sets export together for one pen. |
| Refraction · Adaptive | The mix drives the waves. **Adaptation** shortens the wavelength in dense or sharply changing washes and lengthens it in pale areas. At zero, the wavelength stays fixed and the mix still controls strength. |
| Refraction · Interference | Two signed colour axes from the painting’s palette generate separate waves. The second wavelength is 74% of the first. The waves reinforce or cancel each other locally. The mix controls their strength and local wavelength. |
| Refraction · Waves | Changes in the selected colour field launch ripples that spread to nearby lines. **Amplitude** controls the displacement and negative values invert it. **Wavelength** sets the distance between crests. Try 42 mm for tighter folds or 65 mm for broad movement. **Carry** sets the decay distance. Full lets waves keep travelling and interfering. |
| Refraction · Rays | Parallel lines bend independently as they cross changes in the colour field. Negative **Bending** reverses the response. **Carry** controls how quickly they return to their original heading after a change. Start at 50 mm or select **Full** to keep the new heading until another change. |

Displacement with analog noise off and the original Waves and Rays let you switch among the 11 fields without resetting the geometry. Try the same spacing and angle with **Colour vectors** and **Chroma**. Increase the smoothing scale to follow broad washes.

**Adaptive density** is available for every Extension drawing and starts off. Positive values bring lines together in locally dark washes. Negative values favour pale passages. The control redistributes the existing curves before offset and clipping. Each variant keeps its own value. **Draw this grid** resets density and offset for the grid to match the lab. At high settings, check dense crossings for ink buildup.

**Spacing** sets the nominal distance between lines. In Relief, **Angle** rotates the lines. At 0°, lines run horizontally and positive Relief offset moves them down. **Scale** is shared by Analysis, Current, Gravity, Vortex and Orbit. Choose **Fine** for local ripples or **Broad** for larger movements. Height has its own smoothing control. Extension displays the stroke count and ink length without capping either. It discards fragments shorter than 5 mm before rounding.

**Show reconstruction under ink** lets you compare the pen strokes with the estimated wash in either preview. Only the pen strokes are exported. **Sheet** previews the entire drawing. **Mask** clips the strokes to the active rectangles, allowing for registration and the pen radius. With both masks off, the whole-sheet drawing is the export.

**Offset** moves the drawing up to 10 mm in either direction before clipping. At 0° positive values move down the page. Rotate the angle to change the direction of the shift. Diffusion, Orbit and Circles always move vertically. The painting and masks stay fixed. Studio remembers a separate offset for each Relief mode, Displacement geometry, Refraction mode, Vortex, Orbit, Caustics and Chromatic Moiré during the drawing session. **Draw this grid** resets the grid offset to match the lab.

**Smart overlap** applies only to the reconstructed reserve and starts at zero. Raise it to allow selected strokes to continue up to 8 mm onto paint. These strokes cross the registration inset and follow the existing curve where the scan shows enough pigment or a matching edge. When strokes compete, Studio favours strong pigment, aligned edges and direct crossings. It shortens weaker extensions, keeps crossings at least 4 mm apart and skips extensions that converge on another one. **Highlight ends on paint** shows the extensions in orange. Hiding the highlight keeps the strokes in the export. Set Smart overlap back to zero to keep all ink inside the inset.

Choose **Plot mask**, **Plot both masks** or **Plot sheet** to review the estimated time, simulate the route and export SVG or G-code. Test the registration on scrap paper first.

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

## Intervention drawing budget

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
