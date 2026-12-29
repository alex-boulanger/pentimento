import { defaultSuture, stripFrame } from '@pentimento/engine'

// An invented wash study. The small red interruption competes with a
// continuation of the narrow blue stroke on the opposite bank.
export function study() {
  const scale = 5, width = 210*scale, height = 297*scale
  const image = new ImageData(width, height)
  const frame = stripFrame(defaultSuture)
  const angle = defaultSuture.angle*Math.PI/180
  const blue = [26,88,102], sienna = [177,65,33], gold = [190,133,44]
  let seed = 12
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    const x = (i+0.5)/scale, y = (j+0.5)/scale
    const u = (x-105)*Math.cos(angle)+(y-148.5)*Math.sin(angle)
    const v = frame.across(x,y)
    seed = Math.imul(1664525, seed) + 1013904223 | 0
    const grain = seed / 2147483648
    const rgb = [248+grain*3,245+grain*3,236+grain*3]
    function wash(d: number, colour: number[], strength: number) {
      if (d > 1.15) return
      const edge = d + 0.015*Math.sin(x*1.6+y) + 0.01*Math.sin(3*y-x/2) + grain*0.012
      const wet = Math.max(0, Math.min(1, (1-edge)*16))
      const weight = strength * wet * (0.78+0.13*Math.sin(u/7+v/17)+0.06*grain+0.16*edge**4)
      for (let k=0;k<3;k++) rgb[k] += (colour[k]-rgb[k])*weight
    }
    wash(Math.hypot((u+55+9*Math.sin(v/27))/31,(v+8)/98),blue,0.87)
    wash(Math.hypot((u+65-12*Math.sin(v/33))/18,(v+29)/74),blue,0.68)
    wash(Math.hypot((u-47-10*Math.sin(v/34))/22,(v-17)/108),sienna,0.93)
    wash(Math.hypot((u-29+12*Math.sin(v/27))/19,(v-77)/45),gold,0.8)
    wash(Math.hypot((u-8)/31,(v+97)/29),gold,0.83)
    wash(Math.hypot((u+6-4*Math.tanh(v/4))/3.2,v/63),blue,1)
    wash(Math.hypot((u+10)/3,(v-22)/16),sienna,1)
    const n = 4*(j*width+i)
    image.data[n] = rgb[0]; image.data[n+1] = rgb[1]; image.data[n+2] = rgb[2]; image.data[n+3] = 255
  }
  return image
}

export async function readScan(file: File) {
  const image = await createImageBitmap(file)
  try {
    // Crop on integer pixel boundaries. Never interpolate before masking.
    const canvas = document.createElement('canvas')
    canvas.width = Math.min(image.width, Math.round(image.height*210/297))
    canvas.height = Math.min(image.height, Math.round(canvas.width*297/210))
    if (canvas.width*canvas.height > 50_000_000) throw Error('Use a scan below 50 megapixels.')
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, Math.floor((canvas.width-image.width)/2), Math.floor((canvas.height-image.height)/2))
    return ctx.getImageData(0,0,canvas.width,canvas.height)
  } finally { image.close() }
}
