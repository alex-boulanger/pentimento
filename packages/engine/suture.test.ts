import { expect, test } from 'vitest'
import { inferWash, transcribe, defaultSuture, detectReserve, reserveStrip, stripFrame, suture, sutureSettings, svg, type Strip } from './index'

const blue = [25,75,150], rust = [185,40,16], paper = [255,255,255]
function scan(strip: Strip, colour: (u: number,v: number) => number[]) {
  const width = 630, height = 891
  const data = new Uint8ClampedArray(width*height*4)
  const frame = stripFrame(strip)
  const angle = strip.angle*Math.PI/180
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    const x = (i+0.5)/3, y = (j+0.5)/3
    const u = (x-105)*Math.cos(angle) + (y-148.5)*Math.sin(angle)
    const rgb = colour(u,frame.across(x,y))
    const n = 4*(j*width+i)
    data[n] = rgb[0]; data[n+1] = rgb[1]; data[n+2] = rgb[2]; data[n+3] = 255
  }
  return { width, height, data }
}

for (const angle of [0, -22, 90]) {
  test('retains continuous flanks inside the inset at '+angle+' degrees', () => {
    const opts = { ...defaultSuture, angle, offset: 7, density: 1 }
    const frame = stripFrame(opts)
    const input = scan(opts, (u,v) => Math.abs(u-0.3*v) < 12 && Math.abs(v)>12.5 ? blue : paper)
    const result = suture(input,opts)
    expect(result.counts).toEqual([1,1])
    for (const {job,matched} of [result.local,result.global]) {
      expect(matched).toBe(1)
      expect(job!.paths).toHaveLength(2)
      const exported = svg(job!.paths,sutureSettings.paper,0.2)
      for (const p of job!.paths) {
        const depths = p.map(({x,y}) => frame.across(x,y))
        expect(Math.max(...depths)).toBeCloseTo(11.9,2)
        expect(Math.min(...depths)).toBeCloseTo(-11.9,2)
        expect(depths.every(v => Math.abs(v)<=11.9)).toBe(true)
        for (const {x,y} of p) {
          expect(exported).toContain(x.toFixed(3)+','+y.toFixed(3))
          expect(job!.gcode).toContain('X'+y.toFixed(3)+' Y'+x.toFixed(3))
        }
      }
    }
  })
}

test('replacing every concealed pixel leaves both drawings unchanged', () => {
  const source = (u: number,v: number) => Math.abs(u)<16 ? blue : paper
  const clean = suture(scan(defaultSuture,source))
  expect(clean.global.job).toBeDefined()
  const changed = scan(defaultSuture,(u,v) => Math.abs(v)<=12.5 ? (u*v>0 ? rust : paper) : source(u,v))
  expect(suture(changed)).toEqual(clean)
})

test('global matching skips an unrelated near arrival and follows colour across the strip', () => {
  const opts = { ...defaultSuture, angle: 0 }
  const input = scan(opts,(u,v) => {
    if (v < 0) return Math.abs(u)<3 ? blue : paper
    return Math.abs(u)<3 ? rust : Math.abs(u-12)<3 ? blue : paper
  })
  const {local,global} = suture(input,opts)
  expect(local.matched).toBe(1)
  expect(global.matched).toBe(1)
  expect(Math.max(...local.job!.paths.flat().map(p => p.x))).toBeLessThan(110)
  expect(Math.max(...global.job!.paths.flat().map(p => p.x))).toBeGreaterThan(116)
})

test('blank, one-sided, parallel cuts and insufficient clearance never add marks', () => {
  for (const input of [
    scan(defaultSuture,() => paper),
    scan(defaultSuture,(u,v) => v<0 && Math.abs(u)<10 ? blue : paper),
    scan(defaultSuture,(_,v) => Math.abs(Math.abs(v)-13)<0.8 ? blue : paper),
  ]) {
    const result = suture(input)
    expect(result.local.job).toBeUndefined()
    expect(result.global.job).toBeUndefined()
  }
  const data = scan(defaultSuture,u => Math.abs(u)<10 ? blue : paper)
  expect(suture(data,{ ...defaultSuture, width: 2, allowance: 1 }).global.job).toBeUndefined()
  expect(() => suture(data,{ ...defaultSuture, allowance: -1 })).toThrow()
})

test('thins whole families when the stroke limit is reached', () => {
  const opts = { ...defaultSuture, angle: 0 }
  const input = scan(opts,u => Math.abs(u)<80 && Math.cos(u/4)>0 ? blue : paper)
  const job = suture(input,opts,{ ...sutureSettings, maxStrokes: 10 }).global.job!
  expect(job.paths.length).toBe(8)
  expect(job.ink).toBeLessThanOrEqual(8000)
})

test('finite reserves contain every rounded stroke on both axes and ignore distant matches', () => {
  const mask = { x: 125, y: 120, width: 26, length: 64, angle: -67 }
  const opts = { ...defaultSuture, ...reserveStrip(mask) }
  const f = stripFrame(opts)
  const input = scan(opts, u => Math.abs(u-opts.shift!)<12 || Math.abs(u-opts.shift!-50)<8 ? blue : paper)
  const result = suture(input,opts)
  expect(result.counts).toEqual([1,1])
  for (const {job} of [result.local,result.global]) {
    expect(job?.paths.length).toBeGreaterThan(0)
    for (const p of job!.paths.flat()) expect(f.contains(p.x,p.y,0.6)).toBe(true)
  }
  const outside = f.point(34,0)
  expect(f.contains(outside.x,outside.y)).toBe(false)
})

test('click selection ignores the white sheet border and fits a rotated rectangle', () => {
  const mask = { x: 127, y: 110, length: 148, width: 82, angle: -67 }
  const strip = reserveStrip(mask)
  const f = stripFrame(strip)
  const image = scan(strip,(u,v) => {
    const {x,y} = f.point(u-strip.shift!,v)
    return x<4 || y<4 || x>206 || y>293 || f.contains(x,y) ? paper : rust
  })
  expect(detectReserve(image,{x:1,y:1})).toBeUndefined()
  expect(detectReserve(image,{x:25,y:25})).toBeUndefined()
  const selected = detectReserve(image,mask)!
  for (const key of ['x','y','width','length','angle'] as const)
    expect(Math.abs(selected[key]-mask[key])).toBeLessThan(0.2)
})

test('Transcription continues a pale gradient through the centre without reading the reserve', () => {
  const mask = { x: 105, y: 148.5, angle: -67, length: 140, width: 80 }
  const strip = reserveStrip(mask), frame = stripFrame(strip)
  const input = (hidden: number[]) => scan(strip,(u,v) => {
    if (Math.abs(u)<=70 && Math.abs(v)<=40) return hidden
    const tone = 22+17*Math.sin(u/16)
    return [255,255-tone,255-tone*0.8]
  })
  const wash = inferWash(input(paper),mask,0.5,1)
  const job = transcribe(wash)!
  expect(job.paths.length).toBeGreaterThan(6)
  expect(job.paths.some(line => line.some(p => Math.hypot(p.x-105,p.y-148.5)<15))).toBe(true)
  expect(job.paths.flat().every(p => frame.contains(p.x,p.y,0.6))).toBe(true)
  expect(transcribe(inferWash(input(blue),mask,0.5,1))?.gcode).toEqual(job.gcode)
  expect(transcribe(wash,{bands:10,spacing:3})!.paths.length).toBeLessThan(job.paths.length)
  const limited = transcribe(inferWash(input(paper),mask,0.5,1,
    {...sutureSettings,maxDrawingLength:180,maxStrokes:2}))!
  expect(limited.ink).toBeLessThanOrEqual(180)
  expect(limited.paths.length).toBeLessThanOrEqual(2)
})

test('Transcription leaves featureless surroundings and masks without clearance empty', () => {
  const mask = { x: 105, y: 148.5, angle: 0, length: 80, width: 40 }
  const image = scan(reserveStrip(mask),() => rust)
  expect(transcribe(inferWash(image,mask,0.5,1))).toBeUndefined()
  expect(transcribe(inferWash(image,mask,20,1))).toBeUndefined()
})
