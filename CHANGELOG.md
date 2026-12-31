# Changelog

Notable changes to Pentimento. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/). The current version is in [`VERSION`](VERSION).

## Unreleased

### Added

- Watercolor analysis adds six inspectable fields and Diffusion draws the estimated spread of pigment across the painting.

- Extension adds Caustics and Chromatic Moiré. Adaptive density redistributes strokes by pigment intensity across all eight drawing methods.

- Extension remembers offsets for each drawing variant. Smart overlap ranks competing strokes by pigment, edge alignment and crossing direction.

- Analog noise mixes broad pigment, transitions and fine detail for Adaptive waves, chromatic Interference, Relief Height and Displacement.

- Displacement deforms five geometries with the selected colour field. Refraction offers coupled Waves with adjustable amplitude, wavelength and carry alongside the original independent Rays. Draw this grid transfers a Colour lab study to the plot workflow.
- Relief adds signed height, horizontal shift, smoothing and offset. Height, Current and Gravity are deformation modes within Relief.
- Extension accepts independent masks for a blank reserve and an area of existing paint. Turn both off to draw across the original scan without LaMa.
- Colour lab previews OKLab and palette-derived fields on a deformable grid over the reconstruction.
- Vortex, Orbit and Relief’s Current mode use the reconstructed wash to deform the drawing. An optional preview shows the wash underneath the ink. All five Extension generators support spacing and uncapped masked plot export.
- Optional overlap follows strokes onto paint and highlights the extensions in preview.
- Perception studies of reconstructed paintings across three physical scales.
- Local LaMa reconstruction for masked drawings, with a first-use download dialog and offline model cache.
- Plot route optimization, travel overlay, landscape machine preview and time estimates.
- LY DrawBot G-code export for UGS and an A4 calibration drawing.

### Changed

- Extension now goes straight from Mask to Draw to Plot. Relief opens first.
- Pen width, margin and drawing budget moved from Plot to Refine.

## [0.1.0] - 2026-12-28

First version.

### Added

- Desktop app (Tauri) with the vision worker bundled as a sidecar.
- Four steps: Scan, Proposals, Refine, Plot.
- Eight generators, reproducible from a take number.
- The machine's reading on the sheet, and Hand, Compare, Both and Machine views.
- Undo and redo, a drawing simulation, and SVG export named after generator and take.
- The scan's dominant pigment as the interface colour.
