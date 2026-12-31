/** The dominant pigment in the scan, so the hand is marked in its own colour. */
export function pigment(image: ImageData) {
  const { data } = image
  const bins = Array.from({ length: 12 }, () => ({ r: 0, g: 0, b: 0, w: 0 }))
  for (let i = 0; i < data.length; i += 4 * 17) {
    const r = data[i],
      g = data[i + 1],
      b = data[i + 2]
    const max = Math.max(r, g, b),
      min = Math.min(r, g, b)
    if (!max || max === min) continue
    const w = ((max - min) / max) ** 2
    const h =
      max === r ? (g - b) / (max - min) : max === g ? 2 + (b - r) / (max - min) : 4 + (r - g) / (max - min)
    const bin = bins[Math.floor(((h + 6) % 6) * 2) % 12]
    bin.r += r * w
    bin.g += g * w
    bin.b += b * w
    bin.w += w
  }
  const top = bins.reduce((a, b) => (b.w > a.w ? b : a))
  const channels = top.w < 1 ? [168, 159, 140] : [top.r, top.g, top.b].map((v) => Math.round(v / top.w))
  const rgb = (values: number[]) => 'rgb(' + values.join(' ') + ')'
  // Keep the original swatch. Scale the dominant hue to full brightness,
  // then lift dark channels enough for black labels even on deep blues.
  const peak = Math.max(...channels)
  const span = peak - Math.min(...channels)
  const gain = Math.min((255 / peak) * 0.65, 105 / span)
  const tint = channels.map((v) => Math.round(255 - (peak - v) * gain))
  return { colour: rgb(channels), accent: rgb(tint), ink: '#000' }
}
