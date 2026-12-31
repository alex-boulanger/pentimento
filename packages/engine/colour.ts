import { displace } from './chromatic'
import { N, clamp, smooth } from './raster'

// Convert encoded sRGB to OKLab, with lightness in [0,1] and neutral a=b=0.
const linear = Float64Array.from({ length: 256 }, (_, i) => {
  const v = i / 255
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
})
export function oklab(red: number, green: number, blue: number) {
  const r = linear[red],
    g = linear[green],
    b = linear[blue]
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

// Sample a regular subset of painted pixels for robust endpoints. Keep
// numerical noise on blank and nearly monochrome sheets below full scale.
function extent(values: Float32Array, paint: Float32Array) {
  const subset: number[] = []
  for (let i = 0; i < N; i += 7) if (paint[i]) subset.push(values[i])
  subset.sort((a, b) => a - b)
  const at = (p: number) => subset[Math.floor(subset.length * p)] ?? 0
  return [at(0.02), at(0.98)]
}

export function colourFields(rgba: Uint8ClampedArray, scale: number) {
  if (rgba.length !== 4 * N || ![0, 1, 2].includes(scale)) throw Error('Invalid colour study')
  const paint = new Float32Array(N)
  const light = new Float32Array(N),
    a = new Float32Array(N),
    b = new Float32Array(N)
  for (let i = 0; i < N; i++) {
    const [l, u, v] = oklab(rgba[4 * i], rgba[4 * i + 1], rgba[4 * i + 2])
    if (l > 0.99 && Math.hypot(u, v) < 0.006) continue
    paint[i] = 1
    light[i] = l
    a[i] = u
    b[i] = v
  }
  const r = [3, 9, 21][scale]
  // Divide by coverage at each scale to avoid injecting a colour edge at paper.
  function blur(radius: number) {
    const coverage = smooth(paint.slice(), radius)
    return [light, a, b].map((channel) => {
      const f = smooth(channel.slice(), radius)
      for (let i = 0; i < N; i++) f[i] /= Math.max(coverage[i], 0.00001)
      return f
    })
  }
  const [l, u, v] = blur(r)
  const [ll, uu, vv] = blur(r * 3)
  const chroma = new Float32Array(N),
    distance = new Float32Array(N),
    contrast = new Float32Array(N),
    structure = new Float32Array(N)
  let count = 0,
    x = 0,
    y = 0
  for (let i = 0; i < N; i++) {
    if (paint[i]) {
      count++
      x += u[i]
      y += v[i]
    }
    chroma[i] = Math.hypot(u[i], v[i])
    distance[i] = Math.hypot(l[i] - ll[i], u[i] - uu[i], v[i] - vv[i])
    contrast[i] = Math.abs(l[i] - ll[i])
    structure[i] = (paint[i] ? Math.hypot(light[i] - l[i], a[i] - u[i], b[i] - v[i]) : 0) + distance[i]
  }
  x /= Math.max(1, count)
  y /= Math.max(1, count)
  // The eigensystem of the centred chromatic covariance is a rotation.
  // Keep the first axis pointing toward positive a to fix its arbitrary sign.
  let xx = 0,
    xy = 0,
    yy = 0
  for (let i = 0; i < N; i++)
    if (paint[i]) {
      const dx = u[i] - x,
        dy = v[i] - y
      xx += dx * dx
      xy += dx * dy
      yy += dy * dy
    }
  const theta = Math.atan2(2 * xy, xx - yy) / 2,
    c = Math.cos(theta),
    s = Math.sin(theta)
  const pc1 = new Float32Array(N),
    pc2 = new Float32Array(N)
  for (let i = 0; i < N; i++) {
    pc1[i] = (u[i] - x) * c + (v[i] - y) * s
    pc2[i] = -(u[i] - x) * s + (v[i] - y) * c
  }
  const total = xx + yy
  const explained = total > count * 1e-8 ? 0.5 + (0.5 * Math.hypot(xx - yy, 2 * xy)) / total : 0
  const coverage = smooth(paint.slice(), r)
  function normalized(f: Float32Array, floor: number, signed = false) {
    const [lo, hi] = extent(f, paint)
    const range = signed ? Math.max(floor, -lo, hi) : Math.max(floor, hi - lo)
    for (let i = 0; i < N; i++)
      f[i] = coverage[i] * clamp((f[i] - (signed ? 0 : lo)) / range, signed ? -1 : 0, 1)
    return f
  }
  // Give both components of a vector the same gain to preserve hue angles.
  function pair(f: Float32Array, g: Float32Array) {
    const lengths = f.map((val, i) => Math.hypot(val, g[i]))
    const max = Math.max(0.006, extent(lengths, paint)[1])
    const channel = (source: Float32Array) =>
      source.map((val, i) => (coverage[i] * val) / Math.max(max, lengths[i]))
    return [channel(f), channel(g)] as const
  }
  const fixed = pair(u, v),
    palette = pair(pc1, pc2)
  return {
    explained,
    fixed,
    palette,
    channels: {
      Lightness: normalized(l, 0.025),
      Chroma: normalized(chroma, 0.006),
      'Axis a': normalized(u, 0.006, true),
      'Axis b': normalized(v, 0.006, true),
      'Palette 1': normalized(pc1, 0.006, true),
      'Palette 2': normalized(pc2, 0.006, true),
      'Colour distance': normalized(distance, 0.004),
      'Local contrast': normalized(contrast, 0.004),
      Structure: normalized(structure, 0.008),
    },
  }
}
export type ColourStudy = ReturnType<typeof colourFields>
export type ColourLayer = keyof ColourStudy['channels'] | 'Colour vectors' | 'Palette vectors'
export function components(study: ColourStudy, layer: ColourLayer) {
  if (layer === 'Colour vectors') return study.fixed
  if (layer === 'Palette vectors') return study.palette
  return [study.channels[layer]] as const
}

export function colourGrid(study: ColourStudy, layer: ColourLayer, amount: number, pitch: number) {
  if (!Number.isFinite(pitch) || pitch < 1 || !Number.isFinite(amount)) throw Error('Invalid grid')
  return displace(components(study, layer), 'Grid', amount, pitch, 0)
}
