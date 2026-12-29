# Changelog

Notable changes to Pentimento. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/). The current version is in [`VERSION`](VERSION).

## Unreleased

### Added

- Plot route optimization, travel overlay, landscape machine preview and time estimates.
- LY DrawBot G-code export for UGS and an A4 calibration drawing.

### Changed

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
