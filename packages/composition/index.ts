import { z } from "zod";

function knob(
  label: string,
  value: number,
  min: number,
  max: number,
  step: number,
) {
  return { label, value, min, max, step };
}

export const common = {
  influence: knob("Influence", 0.7, 0, 1, 0.05),
  density: knob("Density", 1, 0.25, 2, 0.05),
  scale: knob("Scale", 1, 0.5, 2, 0.05),
  variation: knob("Variation", 0.5, 0, 1, 0.05),
};

export const spatial = {
  bias: knob("Tonal bias", 0.85, -1, 1, 0.05),
  protection: knob("Pigment protection", 0.85, 0, 1, 0.05),
  reach: knob("Negative space reach (mm)", 32, 1, 80, 1),
};
const spatialTypes = new Set([
  "counterweight",
  "tension",
  "moire",
  "loom",
  "membranes",
]);

function define<T extends string, K extends string>(
  type: T,
  name: string,
  description: string,
  controls: Record<K, ReturnType<typeof knob>>,
) {
  const shape = {} as Record<K, z.ZodNumber>;
  for (const key in controls) {
    const { min, max, step } = controls[key];
    const range = z.number().min(min).max(max);
    shape[key] = step === 1 ? range.int() : range;
  }
  const schema = z.object({ type: z.literal(type), params: z.object(shape) });
  const supportsSpatial = spatialTypes.has(type);
  return {
    type,
    name,
    description,
    supportsSpatial,
    version: "4.0",
    controls,
    schema,
  };
}

export const registry = {
  counterweight: define(
    "counterweight",
    "Counterweight",
    "Geometric forms align with wash edges and balance the pigment.",
    {
      count: knob("Groups", 3, 1, 12, 1),
      shape: knob("Shape", 0, 0, 3, 1),
      equilibrium: knob("Equilibrium", 0.85, 0, 1, 0.05),
      overlap: knob("Overlap", 0.35, 0, 1, 0.05),
      repetition: knob("Lines per group", 7, 1, 24, 1),
      displacement: knob("Displacement (mm)", 12, 0, 40, 0.5),
    },
  ),
  tension: define(
    "tension",
    "Tension",
    "Straight strands meet the edges of the washes at both ends.",
    {
      strands: knob("Strands per bundle", 17, 2, 40, 1),
      spread: knob("Fan width (mm)", 14, 1, 40, 1),
      separation: knob("Overlap reduction", 0.7, 0, 1, 0.05),
      adherence: knob("Edge adherence", 1, 0, 1, 0.05),
    },
  ),
  sedimentation: define(
    "sedimentation",
    "Sedimentation",
    "Partial strata accumulate outside painted edges and merge between washes.",
    {
      depth: knob("Band depth (mm)", 14, 4, 30, 1),
      gaps: knob("Breaks", 0.35, 0, 0.9, 0.05),
    },
  ),
  moire: define(
    "moire",
    "Moiré",
    "Paired line screens drift out of phase along the light edges of the washes.",
    {
      tilt: knob("Screen offset (°)", 3, 0.5, 12, 0.5),
      shift: knob("Displacement (mm)", 4, 0, 12, 0.25),
      drift: knob("Spacing difference (%)", 4, -12, 12, 0.5),
      zones: knob("Zones", 2, 1, 4, 1),
    },
  ),
  loom: define(
    "loom",
    "Loom",
    "Patches of open weave wrap around wash edges.",
    {
      bend: knob("Deflection (mm)", 5, 0, 15, 0.5),
      gaps: knob("Missing threads", 0.2, 0, 0.8, 0.05),
    },
  ),
  resonance: define(
    "resonance",
    "Resonance",
    "Bands of echoes follow each wash with open space between bands.",
    {
      spacing: knob("Echo spacing (mm)", 1.5, 0.4, 5, 0.1),
      separation: knob("Overlap reduction", 0.65, 0, 1, 0.05),
      distortion: knob("Distortion", 0.35, 0, 1, 0.05),
    },
  ),
  membranes: define(
    "membranes",
    "Membranes",
    "Cells share curved walls and fold into pockets around the paint.",
    {
      count: knob("Cells", 7, 1, 12, 1),
      repetition: knob("Layers per cell", 3, 1, 24, 1),
      elasticity: knob("Elasticity", 0.55, 0, 1, 0.05),
      pressure: knob("Internal pressure", 1, 0.5, 1.5, 0.05),
      attraction: knob("Attraction", 0.6, 0, 1, 0.05),
      repulsion: knob("Repulsion", 0.8, 0, 1, 0.05),
      smoothness: knob("Smoothness", 0.65, 0, 1, 0.05),
    },
  ),
  streamlines: define(
    "streamlines",
    "Streamlines",
    "Long gestures follow sustained changes in brightness.",
    {
      spacing: knob("Seed spacing (mm)", 5, 1, 12, 0.5),
      maxLength: knob("Max length (mm)", 65, 2, 100, 1),
      threshold: knob("Gradient threshold", 0.003, 0.001, 0.1, 0.001),
    },
  ),
};
export type Kind = keyof typeof registry;
export const kinds = Object.keys(registry) as Kind[];
export const plotSettings = z.object({
  paper: z.object({
    width: z.literal(210),
    height: z.literal(297),
    margin: z.number().min(1).max(50),
  }),
  pen: z.object({ width: z.number().positive().max(1) }),
  maxStrokes: z.number().int().min(10).max(500).default(150),
  maxDrawingLength: z.number().min(200).max(25000).default(8000),
});
export type PlotSettings = z.infer<typeof plotSettings>;

export const composition = plotSettings.extend({
  version: z.literal("0.1"),
  take: z.number().int().min(1).max(4294967295),
  spatialEnabled: z.boolean().default(true),
  ...(Object.fromEntries(
    Object.entries({ ...common, ...spatial }).map(([key, c]) => [
      key,
      z.number().min(c.min).max(c.max).default(c.value),
    ]),
  ) as Record<
    keyof typeof common | keyof typeof spatial,
    z.ZodDefault<z.ZodNumber>
  >),
  generator: z.discriminatedUnion("type", [
    registry.counterweight.schema,
    registry.tension.schema,
    registry.sedimentation.schema,
    registry.moire.schema,
    registry.loom.schema,
    registry.resonance.schema,
    registry.membranes.schema,
    registry.streamlines.schema,
  ]),
});
export type Composition = z.infer<typeof composition>;

export function proposal(type: Kind, take: number): Composition {
  const params = Object.fromEntries(
    Object.entries(registry[type].controls).map(([k, c]) => [k, c.value]),
  );
  return composition.parse({
    version: "0.1",
    paper: { width: 210, height: 297, margin: 1 },
    pen: { width: 0.2 },
    take,
    generator: { type, params },
  });
}
