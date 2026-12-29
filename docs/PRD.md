# Pentimento

The companion [Perception and Extension PRD](PRD-PERCEPTION-EXTENSION.md) develops the mask and computer vision ideas into a series of proposed plotting experiments.

> A physical and computational art studio exploring the relationship
> between human gestures, algorithmic interpretation and artificial
> intelligence.

## 1. Vision

Pentimento is an experimental creative coding application designed to
augment physical abstract artworks through computer vision, generative
algorithms and pen plotting.

The artist creates an original composition using physical media such
as watercolor, acrylic ink or paint. The artwork is digitized, analyzed
and interpreted by procedural algorithms. The resulting vector paths
are physically drawn onto the original artwork using a pen plotter.

The creative process can be directed by the artist, delegated to a
multimodal AI, or shared between both.

The project explores authorship, augmentation, interpretation,
imperfection and the relationship between organic and computational
gestures.

## 2. Artistic principles

- Physical matter is the primary source of generative data.
- The original artwork remains the central subject.
- Algorithmic intervention should preserve meaningful negative space.
- A composition may require no intervention.
- Every generated composition must be reproducible.
- Physical constraints are part of the creative process.
- The machine's interpretation can become part of the exhibited work.

### Default creative constraints

- One original artwork.
- One generative algorithm per composition.
- Multiple spatial modulation sources.
- Multiple optional geometric transformations.
- One physical pen.
- An optional drawing distance budget.

These constraints are artistic defaults and should remain configurable.

## 3. Workflow

1. Create a physical abstract artwork.
2. Scan or photograph the artwork.
3. Import and calibrate the image.
4. Extract analytical maps using computer vision.
5. Define intervention areas.
6. Select a generative algorithm.
7. Configure parameters and spatial modulations.
8. Preview the resulting composition.
9. Export optimized vector paths.
10. Plot directly onto the original artwork.
11. Optionally rescan and repeat the process.

## 4. Technical architecture

Local-first desktop-oriented web application.

### Frontend

- React
- TypeScript
- Vite
- Tailwind CSS v4
- Zustand
- Zod
- Canvas 2D
- Web Workers
- Comlink

### Computer vision backend

- Python
- FastAPI
- OpenCV
- NumPy
- SciPy
- scikit-image
- uv

### Vector processing

- Custom TypeScript geometry engine
- SVG export
- vpype for optional path optimization

### Infrastructure

- pnpm workspaces
- Local filesystem persistence
- JSON project definitions
- No database required
- No authentication required
- Optional multimodal AI integration
- Optional Tauri packaging in a later version

## 5. Architecture boundaries

### Python — Analysis engine

Responsible for image processing and analytical data extraction.

- Image decoding
- Image calibration
- Color space conversion
- Feature extraction
- Segmentation
- Scalar field generation
- Vector field generation
- Analysis map caching

### TypeScript — Generative engine

Responsible for creative decisions and vector generation.

- Geometry primitives
- Deterministic random generation
- Field sampling
- Spatial selection
- Parameter modulation
- Procedural generation
- Geometric transformations
- Composition management
- Vector export
- Plotter constraints

### React — Studio

Responsible for user interaction.

- Project management
- Image visualization
- Parameter editing
- Composition preview
- Mask editing
- History
- AI interaction
- Export configuration

The generative engine must remain independent from React, browser APIs
and the rendering implementation.

## 6. Coordinate system

All generative geometry operates in millimeters.

Default paper format:

- Width: 210 mm
- Height: 297 mm
- Origin: top-left
- X axis: right
- Y axis: down

Image resolution and physical dimensions are independent.

Analytical fields expose a sampling interface using physical
coordinates. Pixel conversion and interpolation happen internally.

Generated geometry must remain consistent across preview and export
resolutions.

## 7. Image import and calibration

Supported formats:

- PNG
- JPEG
- TIFF

Features:

- Crop
- Rotation
- Physical paper dimensions
- Perspective correction
- White balance adjustment
- Paper background estimation
- Registration markers
- Manual corner alignment
- Configurable drawing margins

The original source image must remain immutable.

### Registration

Provide a calibration workflow to align generated paths with the
original sheet when mounted on the plotter.

Support:

- Four reference points
- Affine or perspective transformations
- Manual alignment offsets
- Calibration test plots
- Reusable plotter profiles

Local paper deformation remains a physical limitation.

## 8. Computer vision

The analysis engine produces reusable analytical maps.

### Scalar fields

| Field             | Description                     |
| ----------------- | ------------------------------- |
| luminance         | Perceived brightness            |
| darkness          | Estimated pigment density       |
| saturation        | Color intensity                 |
| hue               | Circular color information      |
| edges             | Edge intensity                  |
| gradientMagnitude | Local intensity variation       |
| distance          | Distance from selected features |
| texture           | Local variance                  |
| entropy           | Local information density       |
| coherence         | Local directional consistency   |

### Vector fields

| Field       | Description                             |
| ----------- | --------------------------------------- |
| gradient    | Direction of intensity change           |
| tangent     | Direction perpendicular to the gradient |
| orientation | Dominant local orientation              |
| attraction  | Direction toward selected features      |
| repulsion   | Direction away from selected features   |

### Additional analysis

- Color clustering
- Connected components
- Skeletonization
- Contour extraction
- Region statistics
- Structure tensor analysis
- Multi-scale Gaussian filtering

Each analysis operation must expose configurable parameters.

Analysis maps should be computed lazily and cached using the source
image hash, analysis parameters and implementation version.

## 9. Resolution and performance

Default analysis resolutions, expressed as longest image dimension:

- Draft: 768 px
- Interactive: 1536 px
- Production: 3072 px
- Original: native resolution

Resolution must be configurable independently for each analysis.

Use binary buffers for communication between Python and TypeScript.

- Float32Array for continuous fields
- Uint8Array for binary masks
- Interleaved Float32Array for vector fields
- Explicit metadata for dimensions and channel layout

Avoid JSON serialization of large numerical arrays.

Run expensive procedural computations inside Web Workers.

Support cancellation of obsolete computations during parameter changes.

Full-quality export must use the selected production analysis settings.

## 10. Generative engine

The engine is composed of independent, reusable operators.

Four main operator families:

1. Selectors
2. Generators
3. Modulators
4. Modifiers

Execution pipeline:

Source image
→ Analytical fields
→ Spatial selectors
→ Modulated generator
→ Geometric modifiers
→ Physical constraints
→ Vector paths

### Core types

    interface Point {
      x: number
      y: number
    }

    type Path = Point[]

    interface ScalarField {
      sample(x: number, y: number): number
    }

    interface VectorField {
      sample(x: number, y: number): Point
    }

    interface DrawingContext {
      width: number
      height: number
      seed: number
      random: () => number
      mask: ScalarField
      scalarFields: Record<string, ScalarField>
      vectorFields: Record<string, VectorField>
    }

    interface Generator<T> {
      id: string
      name: string
      description: string
      schema: z.ZodType<T>
      generate(
        context: DrawingContext,
        params: T
      ): Path[]
    }

Every operator must expose:

- Unique identifier
- Version
- Description
- Parameter schema
- Default parameters
- Parameter boundaries
- Required analysis fields
- Deterministic execution

## 11. Selectors

Selectors define where the algorithm is allowed to intervene.

Selectors produce normalized scalar masks between 0 and 1.

### Available selectors

- Full page
- Brightness range
- Saturation range
- Color range
- Negative space
- Edge proximity
- Texture range
- Distance range
- Connected region
- Rectangle
- Ellipse
- Polygon
- Freehand brush

### Boolean operations

- Union
- Intersection
- Subtraction
- Inversion

### Mask transformations

- Blur
- Feather
- Expand
- Erode
- Threshold

Masks can influence generation probability, local parameters or final
path clipping.

## 12. Generators

Each generator produces a coherent graphical vocabulary.

A composition uses one active generator by default.

### Initial generators

#### Streamlines

Generate continuous trajectories following a vector field extracted
from the artwork.

Parameters:

- Vector field
- Integration method
- Step size
- Seed distribution
- Minimum spacing
- Maximum length
- Maximum curvature
- Direction
- Collision detection
- Termination threshold

#### Contour lines

Extract isolines from a scalar field using marching squares.

Parameters:

- Source field
- Number of levels
- Level distribution
- Minimum contour length
- Smoothing
- Offset
- Simplification tolerance

#### Hatching

Generate parallel or locally oriented lines.

Parameters:

- Angle
- Spacing
- Length
- Curvature
- Orientation field
- Density
- Interruption probability

#### Stippling

Generate spatially distributed points according to image features.

Parameters:

- Density
- Minimum distance
- Distribution
- Point radius
- Relaxation iterations

### Future generators

- Space colonization
- Differential growth
- Circle packing
- Reaction diffusion
- Voronoi
- Delaunay triangulation
- Skeleton tracing
- Recursive subdivision
- Wave interference
- Particle advection
- Strange attractors
- L-system growth
- Cellular automata

## 13. Modulation system

The modulation system is a central creative feature.

Any compatible numerical parameter can be driven by analytical data
extracted from the original artwork.

A single generator can exhibit radically different behaviors across
the same physical sheet.

### Modulation sources

- Luminance
- Darkness
- Saturation
- Hue
- Edge intensity
- Distance
- Texture
- Gradient magnitude
- Local orientation
- Spatial coordinates
- Manual masks
- Seeded procedural noise

### Modulation destinations

- Line spacing
- Line length
- Line orientation
- Curvature
- Density
- Displacement
- Fragmentation
- Rotation
- Scale
- Generation probability

### Modulation controls

- Input range
- Output range
- Amount
- Offset
- Inversion
- Clamping
- Smoothing
- Response curve

### Response curves

- Linear
- Exponential
- Logarithmic
- Smoothstep
- Quantized
- Custom curve

Multiple modulation sources may target the same parameter.

The engine must distinguish global parameters from spatially
sampled parameters.

## 14. Modifiers

Modifiers transform generated vector paths.

Modifiers are executed sequentially and can be individually disabled
or reordered.

### Geometry

- Translate
- Rotate
- Scale
- Mirror
- Repeat
- Offset
- Resample
- Simplify
- Smooth

### Distortion

- Displace
- Warp
- Jitter
- Twist
- Bend

### Destruction

- Fragment
- Interrupt
- Remove
- Decimate
- Quantize

### Spatial operations

- Clip
- Mask
- Trim
- Remove overlaps
- Enforce minimum spacing

Physical boundaries and mandatory masks must be checked again after
all transformations.

## 15. Composition format

JSON is the canonical representation of a composition.

It is shared between the interface, the generative engine, project
persistence and AI integration.

Example:

    {
      "version": "0.1",
      "title": "Residual Currents",
      "seed": 4281,
      "paper": {
        "width": 210,
        "height": 297,
        "margin": 10
      },
      "pen": {
        "color": "#151515",
        "width": 0.2
      },
      "constraints": {
        "maxDrawingLength": 50000,
        "minimumPathLength": 1,
        "minimumSpacing": 0.4
      },
      "selector": {
        "type": "brightnessRange",
        "min": 0.15,
        "max": 0.85,
        "feather": 2
      },
      "generator": {
        "type": "streamlines",
        "params": {
          "field": "tangent",
          "step": 0.25,
          "spacing": 1,
          "maxLength": 40
        }
      },
      "modulations": [
        {
          "source": "luminance",
          "target": "spacing",
          "input": [0, 1],
          "output": [0.4, 3],
          "curve": "exponential"
        },
        {
          "source": "saturation",
          "target": "maxLength",
          "input": [0, 1],
          "output": [5, 50],
          "curve": "linear"
        }
      ],
      "modifiers": [
        {
          "type": "smooth",
          "enabled": true,
          "iterations": 2
        }
      ]
    }

All distances are expressed in millimeters.

All compositions must be validated using Zod before execution.

## 16. Studio interface

Minimal desktop interface inspired by creative coding environments,
modular synthesizers and digital audio workstations.

The artwork should occupy most of the available screen space.

### Left panel

- Project
- Source image
- Analysis maps
- Masks
- Composition presets
- History

### Central canvas

- Pan and zoom
- Original artwork
- Analytical map visualization
- Mask visualization
- Generated geometry
- Composite preview
- Before/after comparison
- Physical pen width simulation
- Plotting order simulation

### Right panel

- Active generator
- Parameters
- Modulation assignments
- Seed
- Physical constraints
- AI commentary

### Bottom panel

Horizontal operator chain inspired by audio effect racks.

Selector → Generator → Modifiers → Output

### Status bar

- Number of paths
- Number of vertices
- Drawing distance
- Travel distance
- Pen lifts
- Estimated plotting duration
- Computation time

## 17. Interaction modes

### Analyze

Explore the computational interpretation of the original artwork.

- Inspect fields
- Adjust analysis parameters
- Create masks
- Inspect local values

### Compose

Manually construct a procedural response.

- Select a generator
- Adjust parameters
- Assign modulations
- Configure modifiers
- Explore variations
- Save snapshots

### Delegate

Allow a multimodal AI to propose an intervention.

- Define artistic instructions
- Define physical constraints
- Select available tools
- Generate a composition
- Review the result
- Accept, reject or modify the proposal

### Plot

Prepare the physical execution.

- Validate geometry
- Check boundaries
- Optimize paths
- Review physical statistics
- Export SVG

## 18. AI integration

AI integration is optional.

The application must remain fully operational without an AI provider.

The AI acts as a creative agent operating a predefined collection of
procedural tools.

### AI inputs

- Original artwork preview
- Selected analytical maps
- Available generators
- Available selectors
- Available modifiers
- Parameter schemas
- Physical pen specifications
- Drawing constraints
- Current composition
- Optional artist instructions

### AI outputs

Structured JSON containing:

- Proposed title
- Visual observations
- Artistic intention
- Selected intervention areas
- Composition definition
- Artistic commentary
- Optional decision to leave the artwork untouched

### Example artistic instruction

You are collaborating with a human artist.

Observe the original physical composition and decide how a machine
could intervene.

You have access to one generative algorithm, one black 0.2 mm pen
and a maximum drawing distance of 50 meters.

Preserve areas you consider visually important.

You may decide that no intervention is necessary.

Describe your artistic intention and the relationship between your
proposed intervention and the original gesture.

### Iterative evaluation

An optional feedback loop allows the AI to evaluate a rendered
preview of its own proposal.

1. Observe the source artwork.
2. Generate a composition.
3. Render the composition locally.
4. Evaluate the composite preview.
5. Propose a revision.
6. Submit the final composition for human approval.

The maximum number of iterations is configurable.

AI responses must never execute arbitrary code or directly control
the physical plotter.

## 19. Physical plotting

Target hardware:

- LY Drawbot A4

Initial output format:

- SVG with explicit physical dimensions
- Millimeter-based viewBox
- Polyline and path geometry
- No raster content
- No unsupported visual effects

### Path optimization

- Remove duplicate vertices
- Remove degenerate paths
- Simplify geometry
- Merge compatible paths
- Optimize drawing order
- Reduce pen lifts
- Reduce travel distance
- Preserve intentional drawing direction when required

Use vpype as an optional final processing stage.

Direct hardware communication is outside the initial scope.

## 20. Reproducibility

Every project must preserve:

- Original source image
- Source image hash
- Physical calibration
- Analysis parameters
- Generator configuration
- Operator versions
- Random seed
- Manual masks
- Pen specifications
- Composition history
- AI proposals and commentary
- Final exported geometry

All procedural randomness must use a deterministic seeded PRNG.

Preserve final SVG exports to guarantee access to historical results
even when algorithms evolve.

## 21. Project structure

    pentimento/
    ├── apps/
    │   ├── studio/
    │   └── vision/
    ├── packages/
    │   ├── engine/
    │   │   ├── geometry/
    │   │   ├── fields/
    │   │   ├── selectors/
    │   │   ├── generators/
    │   │   ├── modulators/
    │   │   └── modifiers/
    │   ├── composition/
    │   ├── renderer/
    │   └── ai/
    └── projects/
        └── study-001/
            ├── original.tiff
            ├── project.json
            ├── calibration.json
            ├── compositions/
            ├── masks/
            ├── cache/
            ├── ai/
            └── exports/

## 22. Development roadmap

### Phase 1 — First physical experiment

- Import an A4 watercolor scan
- Compute luminance and gradients
- Generate a tangent vector field
- Implement streamlines
- Preview generated paths
- Adjust basic parameters
- Export SVG
- Plot onto the original artwork

Success criterion:

Produce one physically convincing mixed-media artwork.

### Phase 2 — Spatial control

- Manual masks
- Analytical selectors
- Distance fields
- Parameter modulation
- Deterministic seeds
- Registration calibration

### Phase 3 — Generative toolkit

- Contour lines
- Hatching
- Stippling
- Geometric modifiers
- Composition serialization
- Presets and snapshots

### Phase 4 — Studio

- Complete interface
- Operator chain
- Undo and redo
- Project persistence
- Performance optimization
- Plotting statistics

### Phase 5 — Artificial collaborator

- Multimodal AI integration
- Structured composition generation
- Artistic commentary
- Iterative visual evaluation
- AI proposal history

### Phase 6 — Recursive authorship

- Multiple physical intervention cycles
- Rescanning
- Registration between iterations
- Comparison of successive states
- Documentation of human and machine interventions

## 23. Non-goals for the first version

- Full vector illustration software
- General-purpose image editing
- Node-based programming environment
- Real-time hardware control
- GPU compute engine
- Custom machine learning models
- Cloud infrastructure
- Collaborative editing
- User accounts
- Plugin marketplace

## 24. Guiding question

What happens when a human creates an imperfect physical gesture,
writes an algorithm to interpret it, delegates artistic decisions
to an artificial intelligence, and allows a machine to physically
alter the original gesture?

Who is augmenting whom?
