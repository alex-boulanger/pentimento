import type { Point } from './geometry'

/** One oriented rectangle in A4 millimetres. Angle follows the long axis. */
export interface Reserve extends Point {
  length: number
  width: number
  angle: number
}

export function reserveAxes(angle: number) {
  const rad = angle * Math.PI / 180
  const c = Math.cos(rad), s = Math.sin(rad)
  return {
    project: (x: number, y: number) => ({ u: x*c+y*s, v: y*c-x*s }),
    rotate: (u: number, v: number) => ({ x: u*c-v*s, y: u*s+v*c }),
  }
}

// Flood only the connected near-white area containing the click. Reject
// sheet borders and non-rectangular washes rather than masking their bounds.
export function detectReserve(scan: Pick<ImageData,'width'|'height'|'data'>, seed: Point): Reserve | undefined {
  const { width, height, data } = scan
  const dx = 210/width, dy = 297/height
  const start = Math.floor(seed.y/dy)*width + Math.floor(seed.x/dx)
  if (seed.x < 0 || seed.x >= 210 || seed.y < 0 || seed.y >= 297) return
  const queue = new Int32Array(width*height)
  const visited = new Uint8Array(queue.length)
  let count = 0
  function visit(i: number) {
    if (visited[i]) return
    visited[i] = 1
    const n = i*4
    if (data[n] >= 249 && data[n+1] >= 249 && data[n+2] >= 249 && data[n+3] >= 245)
      queue[count++] = i
  }
  visit(start)
  let sx = 0, sy = 0, xx = 0, yy = 0, xy = 0

  for (let j = 0; j < count; j++) {
    const i = queue[j], col = i%width, row = Math.floor(i/width)
    if (!col || !row || col === width-1 || row === height-1) return
    visit(i-1); visit(i+1); visit(i-width); visit(i+width)
    const x = (col+0.5)*dx, y = (row+0.5)*dy
    sx += x; sy += y; xx += x*x; yy += y*y; xy += x*y

  }
  if (count*dx*dy < 25) return
  // Recover the long axis from the second moments. Uniform rectangles
  // have variance side²/12 along each axis.
  const a = xx/count-(sx/count)**2, b = yy/count-(sy/count)**2
  const cov = xy/count-sx*sy/(count*count)
  const gap = Math.hypot(a-b,2*cov)
  const length = Math.sqrt(6*(a+b+gap)), breadth = Math.sqrt(6*(a+b-gap))
  if (!(breadth > 2) || count*dx*dy < 0.96*length*breadth) return
  const angle = Math.atan2(2*cov,a-b)*90/Math.PI
  const x = sx/count, y = sy/count
  const {project} = reserveAxes(angle)
  for (let j = 0; j < count; j++) {
    const i = queue[j]
    const {u,v} = project((i%width+0.5)*dx-x,(Math.floor(i/width)+0.5)*dy-y)
    if (Math.abs(u)>length/2+1 || Math.abs(v)>breadth/2+1) return
  }
  return {x, y, length, width: breadth, angle}
}
