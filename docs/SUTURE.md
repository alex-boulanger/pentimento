# Suture · tape-strip study

For a finite rectangular mask, use [Extension in Studio](GUIDE.md#extension). Studio can extend selected stroke ends onto paint. Set overlap to zero for the strict containment used in the standalone study. The browser study below uses a strip that spans the sheet.

## Suture in Studio

**All edges** compares incoming gestures around the entire rectangle. It gives priority to marks with similar colour, compatible tangents and a reciprocal match. Each matched pair produces a small family of curves, leaving space around nearby families. Use **Show anchors** to check the selected endpoints. The earlier **Local tangents** and **Whole sheet** modes remain available for opposite-edge comparisons.

## Transcription in Studio

After **Use mask**, select Transcription from the five proposals. This experiment asks what the wash might look like inside the opening, including when a wash has no matching end. Two rings of samples 1.5 and 9 mm outside the rectangle provide tonal evidence. Gradients in a surrounding 24 mm band estimate the common wash direction. The engine interpolates a smooth field using two Gaussian scales aligned with that direction. Only visible pixels contribute. The field guides the pen and is never exported.

Each tonal band attempts three nearby contours. Short or crowded paths are discarded, and the same clearance and drawing budgets apply as in Suture. The field measures tonal strength, so colours of similar strength can merge. A single dominant direction can also miss crossing gestures. Use the two Suture methods to compare against direct edge matching.

## Standalone comparison

Run `pnpm suture` from the repository root after installing the project's dependencies. It opens a local browser page at the Vite server's `/suture/` path. This is a standalone experiment alongside Studio. It uses no model or remote image service.

## First comparison

The synthetic study simulates removing a 25 mm diagonal strip from a painting. Look at the narrow blue stroke near the centre, where it meets the upper bank. There are two possible continuations on the other side.

- **Local tangents** projects the incoming directions and greedily chooses the nearest compatible arrival in order.
- **Whole sheet** considers the sequence of arrivals together. It weighs direction, width, colour and the dominant axis of pigment on the visible sheet. Either side can skip a mark.

Switch off **Guides** to judge the drawing. Compare with **Original** to see what the experiment concealed. **Pen only** isolates the generated curves. Both methods share the same anchors and curve construction. Identical results are possible when the connection is unambiguous.

## Try a painting

1. Remove the tape. Open a PNG or JPEG with the paper aligned to the image edges in portrait orientation. The experiment takes the largest centred A4 crop and assumes it represents exactly 210 × 297 mm. It does not correct perspective.
2. Select **Original** and enable **Guides**. Drag either sheet to position the strip, then adjust the angle, perpendicular position and width. Align both solid edges with the exposed paper. The strip spans the sheet. Dashed edges show the allowed pen centres after clearance.
3. Check the circles on the two banks. Lower **Pigment threshold** to pick up faint marks or raise it to ignore paper texture. Higher **Continuity** makes skipping a match more costly. **Tension** scales the curve handles. Zero gives straight joins. **Lines per flank** and **Bundle width** control parallel strokes on broad washes. Thin marks receive one centreline.
4. Choose **Enlarge** to inspect one variant. Each drawing has separate SVG and G-code downloads. Only the pen strokes are exported. The guides and the opaque preview strip never erase paint or print white onto the physical sheet.

The defaults are a 0.2 mm pen, 0.5 mm registration allowance, 1 mm sheet margin, 8 m ink ceiling and 150 strokes. With those defaults the pen centre stays at least 0.6 mm from the strip edges. Measure the actual alignment error on scrap paper before choosing an allowance. Check the [LY DrawBot profile and calibration](GUIDE.md#ly-drawbot) before using G-code. No physical plot has been verified for this experiment.

## What this version tests

Can two measured wash edges produce a convincing bridge? The engine samples native pixels outside the strip at eleven distances from 0.5 to 5.5 mm on each bank. It fits incoming directions to stable flanks, pairs marks in order and samples cubic curves across the gap. It shortens handles if the curves would cross. It drops a family if it cannot fit the available space or budget. Final coordinates are checked after machine rounding. Convexity of the strip and page makes endpoint checks sufficient for every straight segment.

A continuous sheet-wide strip, paired arrivals and fixed settings keep this first comparison reproducible. Very narrow strips may yield no bridges because strokes below 5 mm are excluded. Unmatched marks remain open. Irregular masks, one-sided continuation, saved takes and the real-painting evaluation are still pending. See the [experiment plan](PRD-PERCEPTION-EXTENSION.md).
