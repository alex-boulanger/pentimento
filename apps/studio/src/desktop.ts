// The bridge to the Tauri shell: the Python vision worker and the native save dialog.
import { invoke } from "@tauri-apps/api/core";
import type { Composition, PlotSettings } from "@pentimento/composition";
import { svg, type PlotJob } from "@pentimento/engine";
import type { Settings } from "./Scan";
import type { Artwork } from "./useProposals";

export { isTauri } from "@tauri-apps/api/core";

export async function analyze(
  file: File,
  resolution: number,
  settings: Settings,
  signal: AbortSignal,
): Promise<Artwork> {
  if (file.size > 64 * 1024 ** 2) throw new Error("Scan exceeds 64 MiB.");
  const bytes = await file.arrayBuffer();
  signal.throwIfAborted();
  const buffer = await invoke<ArrayBuffer>("analyze", bytes, {
    headers: { "x-settings": JSON.stringify({ resolution, ...settings }) },
  });
  signal.throwIfAborted();
  const height = resolution;
  const width = Math.round((height * 210) / 297);
  if (buffer.byteLength < width * height * 13 + 420 * 594 * 8)
    throw new Error("Invalid analysis data.");
  const offset = width * height * 4;
  return {
    image: new ImageData(
      new Uint8ClampedArray(buffer, 0, offset),
      width,
      height,
    ),
    tangent: new Float32Array(buffer, offset, width * height * 2),
    luminance: new Uint8Array(buffer, offset * 3, width * height),
    features: new Float32Array(buffer.slice(width * height * 13)),
  };
}

/** Opens the save dialog. Resolves with an error message, or undefined. */
export async function savePlot(
  job: PlotJob,
  config: Composition,
  format: "svg" | "gcode",
) {
  return saveDrawing(
    job,
    config,
    format,
    `pentimento-${config.generator.type}-${config.take}`,
  );
}

export async function saveDrawing(
  job: PlotJob,
  config: PlotSettings,
  format: "svg" | "gcode",
  name: string,
) {
  try {
    await invoke("save_plot", {
      format,
      content:
        format === "gcode"
          ? job.gcode
          : svg(job.paths, config.paper, config.pen.width),
      name,
    });
  } catch (error) {
    return "Could not save " + format + ". " + String(error);
  }
}
