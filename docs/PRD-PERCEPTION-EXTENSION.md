# Pentimento · Perception and Extension

**Status** — [Five Extension proposals](GUIDE.md#extension-methods) available for review. Studio adds Imprint, Hatching and Undercurrent alongside Transcription and Suture. The initial inside-only rule below now applies at zero overlap. Studio defaults to 2 mm of permitted overlap on selected stroke ends. Physical validation and the remaining studies are pending.

**Companion to** — [Original PRD](PRD.md) · [Current studio and plot workflow](GUIDE.md)

## 1. The piece we want to make

Lay a strip of tape across an A4 sheet. Paint a broad wash across the tape, then a smaller, darker gesture elsewhere on the sheet. Remove the tape and scan the dry painting. The wash stops twice at crisp white edges. **What should a pen do in the space between them?**

One possible answer is two long curves that carry the edges of the wash across the gap. Another is a family of lines that tightens where the pigment darkens. A third borrows the turn of that smaller gesture on the far side of the sheet. In each case the paper should still show through.

The first milestone is one physical piece where the eye can follow a gesture from paint to pen and back to paint. The artist should recognize both the gesture of the painting and a decision made by the machine. Leaving the paper untouched is a valid choice.

### Three families

| Family | What drives the drawing | Where the pen draws |
| --- | --- | --- |
| Intervention · existing | The eight current generators interpret pigment, edges and space | Across the sheet under the current generator controls |
| Perception · proposed | Relationships between marks, repeated shapes and imagined depth | Across the sheet, respecting margins and pigment protection |
| Extension · proposed | The rhythm of the entire painting and the specific marks interrupted by a reserve | Exclusively inside the area selected by the artist |

A **reserve** is the part of the same sheet kept free of paint by tape or masking fluid. The first experiment uses a straight strip with paint on both sides. A rotated rectangle can represent it even when the tape runs diagonally. Irregular islands, multiple simultaneous reserves, a blank outer edge and additional sheets are outside the first experiment.

AI, when used, works behind the drawing. It can suggest which two marks belong together. The plotted work contains only the resulting pen gestures. Labels, detection boxes and confidence overlays stay out of the art.

## 2. How the artist works

1. **Scan.** Remove the tape before scanning. Set the A4 crop and check its orientation. Choose Extension and drag a rectangle over the exposed paper. Rotate it, move it and adjust its long edges independently. Show width and angle, with zoom for checking the boundary. The artist confirms the region explicitly. White paper elsewhere remains untouched.
2. **Proposals.** Display the same scan and reserve for every available Extension treatment. Include the untouched scan. Keep the current take, redraw and compare actions. In Perception, offer whole-sheet proposals without requiring a selection. The existing eight proposals remain available in Intervention.
3. **Refine.** Keep the region fixed while changing a take. Offer an optional view of candidate entry points, matched pairs and borrowed source marks. The artist can see why a line is there without putting the explanation on the sheet. Support undo and redo for region edits. Changing the crop invalidates the region and its proposals until the artist reconfirms placement.
4. **Plot.** Show the allowed area and the actual inset used for the pen. Inspect pen travel separately. Export only the final pen paths through the existing portrait SVG and landscape LY DrawBot workflow. Never export the mask, scan, diagnostic marks or a frame around the reserve.

A reserve belongs to the scan and crop. Each kept proposal retains its region and analysis settings. Editing another proposal cannot silently move a kept drawing. If the region is too narrow or lacks usable marks, explain why the result is empty and keep the original visible.

### Three readings of one strip

These schematic studies show the same painted ends. The vertical bars mark the tape edges in the preview. Only the space between them can receive ink.

```text
      Suture                   Memory                 Transcription
  ░▒▓│╲          │         ░▒▓│╲   ╭─╮    │         ░▒▓│╲          │
  ▒▓▓│ ╲_________│▒░       ▒▓▓│ ╰──╯ ╰────│▒░       ▒▓▓│ ╲_________│▒░
  ▒▓▓│           │▓▒       ▒▓▓│           │▓▒       ▒▓▓│  ╲________│▓▒
  ░▒▓│╲          │▓▒       ░▒▓│╲      ╭───│▓▒       ░▒▓│   ╲_______│▓▒
     │ ╲_________│▒░          │ ╰─────╯   │▒░          │    ╲______│▒░

  Carry two edges.        Borrow a distant turn.    Translate tonal weight.
```

For Affinity, imagine a small crescent at the top left and a broad crescent at the bottom right. A pair of curves leaves the first along its tangent, opens through the white centre and arrives parallel to the second. Changing the distant crescent should change the drawing even if the first stays untouched.

## 3. Generator catalogue

The four studies below establish the first comparisons. The remaining concepts are alternatives to explore after reviewing physical drawings. Effort is relative to the current engine. **Low** uses existing measurements, **medium** adds a geometry or analysis step, and **high** includes an unproven correspondence or model dependency.

### Extension

| Generator | Example and construction | Artist controls | Plot risk and effort |
| --- | --- | --- | --- |
| **Suture** | Two cut edges of a blue wash become smooth bridges. Pair boundary arrivals by position, colour, width and direction, then fit cubic curves. | Tension, continuity, bundle width, density, variation | False pairings across unrelated stains. Medium, needs boundary anchors. |
| **Memory** | A hook from a distant bloom reappears halfway through a bridge. Retrieve related patches and adapt their contour bends to the local endpoints. | Similarity, borrowing distance, repetition, abstraction, variation | Literal repetition or implausible bends. High, needs retrieval and contour transfer. |
| **Transcription** | A dark wash becomes close lines that spread apart toward its pale end. Interpolate tone across the strip and trace long curves through it. | Density contrast, spacing, curvature, negative space | Dense knots and short stubs. Medium, needs smooth tone interpolation. |
| Echo | A repeating scallop on one bank continues with a diminishing beat. Estimate intervals between peaks and repeat a simplified motif. | Period, decay, repetitions | Mechanical wallpaper or invented rhythm where no repetition exists. Medium, needs recurring marks. |
| Interpolation | A round wash stretches into a narrow slash. Sample opposite profiles by arc length and draw a few intermediate sections. | Section count, twist, easing | Folded contours if the profiles differ too much. High, needs compatible shapes. |
| Erosion | Two edges reach toward each other and fade into untouched paper. End progressively fewer aligned strokes at increasing distances from each bank. | Reach, fade, centre gap | Tiny marks near the fade. Low, uses Suture anchors once available. |
| Counterpoint | A quiet diagonal cadence cuts across a painting dominated by horizontal bands. Derive a contrasting angle and spacing from the whole sheet. | Angle offset, cadence, silence | Generic hatching if global direction is weak. Low, uses pigment axis and spacing. |

### Perception

| Generator | Example and construction | Artist controls | Plot risk and effort |
| --- | --- | --- | --- |
| **Affinity** | Distant crescents share a few arcs. Rank related regions and route curves through pale passages between contour tangents. | Similarity, connection count, curvature, influence | A web of arbitrary links. High, shares Memory's retrieval study. |
| Relief | A bloom reads as a ridge. Draw selected contours of a locally inferred relative depth map. | Elevation interval, smoothing, relief strength | False relief or little variation on abstract paint. Medium, test an optional depth model against luminance. |
| Anatomy | A branching stain reveals a sparse internal skeleton. Thin its pigment mask and prune short branches before fitting curves. | Branch length, pruning, curvature | Noisy twigs and repeated junctions. Medium, needs skeleton extraction. |
| Kinship | A family of bean-shaped stains acquires related outlines. Cluster normalized contours, then vary a representative curve around each member. | Family size, resemblance, variation | Tracing every stain or duplicating outlines. Medium, needs contour matching. |
| Gravity | A few long lines bend toward a visually dominant patch. Deflect a sparse line family using a smoothed saliency map. | Pull, reach, line count | Singularities and crossings near peaks. Medium, compare pigment mass with learned saliency. |
| Metamorphosis | A triangle slowly rounds into a pool across the page. Match landmarks and interpolate outlines along a chosen axis. | Steps, rotation, spacing | Self-intersections and excessive ink. High, needs stable shape correspondence. |

## 4. First four experiments

### Suture · establish the geometric reference

Use the long sides of the strip as opposing banks. Work in a local coordinate system along and across the tape, with all dimensions in millimetres. Inspect pigment immediately outside each bank. Find intervals where washes meet the tape and recover the two flanks of each interval. For thin marks, retain a single centreline.

The straight cut made by tape is a strong edge in the scan. **Exclude the cut itself from direction estimates.** Fit a tangent to each incoming flank over the last 2–6 mm of visible paint. Record its position, inward direction, colour, local width and confidence. Reject parallel cut edges and unstable tangents. Do not treat the short ends of the rectangle as extra banks.

Compare two variants on the same anchors.

- **Local reference.** Project the tangents across the strip and pair the nearest compatible arrivals. Keep the order along the tape and allow unmatched marks.
- **Whole-sheet reference.** Add colour, width, contour curvature and the painting's dominant directions to the pairing cost. Use an order-preserving minimum-cost match with a skip option on either side. Reject crossing bridges or implausible pairings instead of forcing equal counts.

Fit cubic Bézier bridges with handles along the measured tangents. Start at one third of the span and shorten handles until the curve stays inside the usable strip. A confident unmatched arrival may taper into a short family of decreasing lengths if there is enough room. Otherwise omit it. Start with one stroke per flank. Add parallel lines only where the width and pen spacing support them.

The decisive comparison is whether a viewer can follow the **right** painted gesture through the gap. Connecting every arrival can make the drawing worse.

### Transcription · turn tone into spacing

Sample the tone profiles along both banks at the same physical scale. Use Suture pairings to align corresponding intervals. Interpolate tone across the reserve, smooth it along the bridge direction and use the whole painting's tonal range to set contrast. A pale area should remain pale even if it is the darkest part of this particular strip.

Place a small family of continuous curves between the flanks, with closer spacing in darker passages. Increase spacing or remove whole curves before clipping them into fragments. Leave a gap where neither side supplies evidence. Compare this with an equally spaced family at a similar ink length to isolate the contribution of tone.

### Memory · borrow a gesture from elsewhere

Use Suture's endpoints and tangents for every comparison. Hold the take and ink budget fixed so retrieval is the variable.

1. Sample visible painted patches at 8, 16 and 32 mm scales. Discard patches intersecting the reserve, near-blank patches and overlapping copies of the query. Query with the visible mark approaching each bank.
2. Establish a classical ranking using colour distributions, oriented edge histograms, contour curvature and spacing. Compare it with cosine similarity between normalized MobileCLIP image embeddings of the same crops. Keep the candidate set, geometric compatibility checks and stroke renderer identical.
3. Extract a usable contour from a high-ranking source. Resample by arc length. Measure its signed deviation from its own endpoint chord and the spacing of peaks. Apply that deviation in the bridge's local normal direction with an envelope that goes to zero with zero slope at both ends, such as `16t²(1−t)²`.
4. Reduce amplitude if the result violates containment, spacing or curvature limits. Use the plain Suture bridge if no transfer survives. Record the source patch and fallback reason in the comparison output.

A match in colour alone is insufficient. Inspect whether the **shape** of the retrieved mark contributes something legible. Test a distant-source change while holding both banks fixed. If the drawing never changes, the global context is doing no useful work.

### Affinity · make a relationship visible

Reuse the patch descriptors independently of the strip. Group overlapping candidates into painted regions. Exclude adjacent pieces of the same wash. Rank pairs by resemblance and spatial separation. Start with at most three pairs and one connection per region.

For each pair, choose facing contour points. Compare several tangent-aligned arcs by how much protected pigment they cross and how much they overlap existing connections. Select a sparse route or omit the pair. Compare against proximity-only pairing with the same renderer. The artist should be able to point at both ends and say what the two gestures have in common.

## 5. Architecture decision · use geometry for joins and vision for relationships

**Proposed decision.** Start with a standalone comparison tool. Reuse Pentimento's local Python vision worker for measurements and its TypeScript engine for seeded vector construction, validation and plotting. Add optional pretrained inference only for the comparison that needs it. Keep a complete geometric path through the product when models are unavailable.

Two earlier projects inform this choice. These are local research references, with no runtime dependency on either checkout.

- **Beyond the Frame** (`../ml-plotter/.docs/boundary-experiment.md`) recorded 100% continuous joins over 12 pixels with geometric tangents on 36 controlled measurements. That narrow test says little about what to draw in the middle of a wash. The field experiments struggled with connectivity, and quilting often repeated local texture. Keep the boundary tests and hidden-pixel checks. Defer custom training, raster inpainting and texture synthesis.
- **Overexposed** separates observations from rendering and caches expensive analysis. Its `packs/hud/nodes/analyze/semantic.py` already uses MobileCLIP for whole-frame tagging. Comparing crops of abstract paintings is a new hypothesis. Its `packs/teleopsia/nodes/depth.py` is a possible starting point for Relief. Treat any inferred depth as an artistic interpretation.

### Data flow

| Concept | Minimum information and ownership |
| --- | --- |
| Generation region | Studio records a rotated rectangle in cropped A4 millimetres, the crop identity and the registration allowance. |
| Boundary anchor | Vision measures position, bank, inward tangent, width, colour and confidence from visible paint. |
| Artwork patch | Vision records visible bounds, scale, descriptors and a reference to the source contours. Learned features are optional. |
| Correspondence | The engine records candidate IDs, scores, accepted matches and reasons for rejection or fallback. |
| Analysis cache | Key observations by scan content, crop, smoothing, resolution, region, preprocessing and model version. Reuse them across takes and downstream slider edits. |

For Extension, exclude the reserve before any resampling, smoothing, normalization or feature extraction that could leak hidden pixels. Keep the unmodified scan for display. Pass compact observations to the generator alongside the composition. Record the take, generator version, settings, retrieval method and selected source IDs with each experimental result. Replaying fixed observations and settings must reproduce the paths.

Keep scans local. Run model experiments separately from the desktop bundle. Before integration, verify model availability, redistribution terms, memory use, cold and cached inference times on the target Mac. If weights are missing, offer the classical method and identify it clearly. Exclude fallbacks from counts of successful AI transfers and report them separately.

## 6. Physical acceptance criteria

- Intersect the selected reserve with the page's drawing area. Inset the reserve by half the pen width plus an adjustable registration allowance. Start with a proposed 0.5 mm allowance on scrap paper and adjust after measuring alignment. Show the resulting clearance. Measure visual continuity against this inset, not the physical tape edge.
- Keep measured anchors at the paint boundary for matching. Trim generated curves to the inset. If it disappears, return an empty drawing. Never draw the perimeter as a side effect of clipping.
- Check every pen-down segment after curve sampling, simplification, routing and coordinate rounding. For the convex strip, both endpoints inside imply the segment stays inside. Require full segment containment for future concave masks and holes. Reject invalid exports. Pen-up travel may cross the surrounding painting.
- Retain the current defaults of 8,000 mm and 150 strokes as ceilings. Remove fragments under 5 mm and thin whole families before sacrificing their continuity. Empty output is preferable to a forced connection.
- Test diagonal and narrow strips, unmatched arrivals, a fully blank scan, the tape edge alone, close parallel marks and a strip touching a page margin. Replace hidden pixels with noise and require unchanged observations and paths. Verify SVG and G-code describe the same allowed ink after accounting for the machine transform.

## 7. Evaluation and release decisions

Build a set of at least 12 original paintings spanning pale washes, dense ink, overlapping shapes and repeated gestures. On complete scans, simulate horizontal, vertical and diagonal strips at 10, 25 and 50 mm widths. This gives 108 cases for 12 paintings. Use the concealed original only for later inspection. Include real taped examples separately because pigment can pool at tape edges.

For each case, compare local tangents, whole-sheet geometry, classical retrieval and AI retrieval with the same take and limits. Compare Transcription and Affinity with their own controls from section 4. Save the original, overlay, pen-only view, diagnostic view, vector output and measurements together.

| Question | Evidence |
| --- | --- |
| Does the pen continue the intended gesture? | Annotate expected pairs before viewing results. Report correct pairs, false joins, missed arrivals, tangent error and continuous length from the inset. Count a bridge only if it reaches the opposite bank. |
| Is the result economical? | Report ink, lifts, short fragments, pen-up distance and estimated time. Separate removed geometry from routing savings. |
| Does the wider painting matter? | Hold the banks fixed and change a distant motif. Show which source and curve changed. Compare with local-only output. |
| Does AI earn its place? | Randomize unlabeled overlays at equal scale. Let the artist choose either version, a tie or untouched paper. Record the reason, fallback rate, latency and peak memory. |

**Decision rule.** Containment failures block integration. Review every source, including empty results. For the first AI decision, use one preselected 25 mm case per painting, balancing orientations. Advance AI retrieval only if the artist prefers it over classical retrieval on a majority of all paintings, including ties and abstentions in the denominator, without more false joins. This is a proposed studio decision threshold, not a statistical claim. Otherwise keep classical retrieval and document the failure cases.

## 8. Experimental roadmap

| Phase | Deliverable | Decision before moving on |
| --- | --- | --- |
| 0 | Scan set, region coordinates, annotated pairs and comparison sheet | Are there enough genuinely interrupted gestures to judge? |
| 1 | Standalone Suture overlay and a scrap-paper plot | Can a viewer follow the intended wash across the gap without stray ink? |
| 2 | Transcription and uniform-spacing comparison | Does varying density preserve the weight and open space of the painting? |
| 3 | Memory with classical and learned retrieval | Which source choices improve the drawing under the review rule? |
| 4 | Whole-sheet Affinity and proximity comparison | Do the connections reveal recognizable relationships? |
| 5 | Integrate successful studies into Scan, Proposals, Refine and Plot | Verify reproducibility, export containment and one convincing physical piece. |
| 6 | Irregular reserves and additional catalogue studies | Proceed only after physical review and concave-mask tests. |

End each phase with inspectable vectors, paired images and a short decision record stating what to keep, revise or stop. The first experiment can begin with one painting, a 25 mm diagonal strip and two Suture variants. No model installation or Studio changes are needed to design that comparison.
