import { clamp, N, smooth } from './raster'

export const defaultMix = { Macro: 85, Medium: 65, Micro: 20 }
export type AnalogMix = typeof defaultMix

// Separate pigment by physical scale on the 543 × 768 A4 raster. Keep
// signed detail so the light and dark sides of a deposit move differently.
export function analogBands(maps: Uint8Array) {
  if (maps.length !== 17 * N) throw Error('Incomplete perception data.')
  const tone = Float32Array.from(maps.subarray(16 * N), (v) => v / 255)
  const broad = smooth(tone.slice(), 26)
  const middle = smooth(tone.slice(), 6)
  const fine = smooth(tone, 1)
  const Medium = middle.map((v, i) => 1.25 * (v - broad[i]) + (0.18 * maps[5 * N + i]) / 255)
  const Micro = fine.map((v, i) => 1.5 * (v - middle[i]) + (0.12 * maps[i]) / 255)
  return { Macro: broad, Medium, Micro }
}

export function mixAnalog(bands: ReturnType<typeof analogBands>, mix: AnalogMix) {
  const { Macro, Medium, Micro } = mix
  if (![Macro, Medium, Micro].every((v) => v >= 0 && v <= 100)) throw Error('Invalid analog mix.')
  const field = bands.Macro.map((v, i) =>
    clamp((Macro * v + Medium * bands.Medium[i] + Micro * bands.Micro[i]) / 100, 0, 1),
  )
  // Smooth the rate separately to avoid switching phase at every grain.
  const activity = smooth(
    field.map((v, i) =>
      clamp(
        0.65 * v +
          (0.95 * Math.abs(bands.Medium[i]) * Medium) / 100 +
          (0.8 * Math.abs(bands.Micro[i]) * Micro) / 100,
        0,
        1,
      ),
    ),
    4,
  )
  return { field, activity }
}
