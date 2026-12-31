// Plane layout shared with apps/vision/perception.py.
export const W = 543,
  H = 768,
  N = W * H

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
export const sample = (field: Float32Array, x: number, y: number) => {
  const u = clamp((x * W) / 210 - 0.5, 0, W - 1.001),
    v = clamp((y * H) / 297 - 0.5, 0, H - 1.001)
  const k = Math.floor(v) * W + Math.floor(u),
    t = u % 1
  const row = (i: number) => field[i] * (1 - t) + field[i + 1] * t
  return row(k) * (1 - (v % 1)) + row(k + W) * (v % 1)
}

// Two separable box passes approximate a tent kernel at the requested paper scale.
export function smooth(field: Float32Array, r: number) {
  const temp = new Float32Array(N)
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < H; y++) {
      const i = y * W
      let total = 0
      for (let x = -r; x <= r; x++) total += field[i + Math.max(0, x)]
      for (let x = 0; x < W; x++) {
        temp[i + x] = total / (2 * r + 1)
        total += field[i + Math.min(W - 1, x + r + 1)] - field[i + Math.max(0, x - r)]
      }
    }
    for (let x = 0; x < W; x++) {
      let total = 0
      for (let y = -r; y <= r; y++) total += temp[x + W * Math.max(0, y)]
      for (let y = 0; y < H; y++) {
        field[x + W * y] = total / (2 * r + 1)
        total += temp[x + W * Math.min(H - 1, y + r + 1)] - temp[x + W * Math.max(0, y - r)]
      }
    }
  }
  return field
}
