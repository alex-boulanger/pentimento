// End-to-end walk through Scan → Proposals → Refine → Plot against the real vision worker.
// Run from the repository root with `pnpm test:e2e`. Set CHROME_BIN to a Chrome or Chromium binary.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const chrome = process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
if (!existsSync(chrome)) throw new Error('Set CHROME_BIN to a Chrome or Chromium executable.')

const server = await createServer({ configFile: fileURLToPath(new URL('vite.config.mjs', import.meta.url)), logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ executablePath: chrome })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 980 } })
  page.setDefaultTimeout(20000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(server.resolvedUrls.local[0])

  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 630
    canvas.height = 891
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#fffdf8'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    for (const [x, y, radius, color] of [
      [230, 240, 190, '#2889aa'], [400, 350, 130, '#da6850'], [255, 640, 165, '#d2a44a'],
    ]) {
      const wash = ctx.createRadialGradient(x, y, 35, x, y, radius)
      wash.addColorStop(0, color)
      wash.addColorStop(1, color + '00')
      ctx.fillStyle = wash
      ctx.fillRect(0, 0, canvas.width, canvas.height)
    }
    return canvas.toDataURL().split(',')[1]
  })
  const scan = { name: 'study.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') }

  const button = name => page.getByRole('button', { name, exact: true })
  const link = name => page.getByRole('link', { name, exact: true })
  const stage = name => page.getByRole('navigation', { name: 'Studio' }).getByRole('link', { name, exact: true })
  const strip = name => page.getByRole('navigation', { name: 'Proposals' }).getByRole('link', { name: new RegExp('^' + name) })
  const dock = () => page.locator('.dock .primary')
  const route = async path => {
    await page.waitForURL(url => url.pathname === path)
    if (path.startsWith('/refine/')) await page.locator(`.refine[data-generator="${path.split('/').at(-1)}"]`).waitFor()
  }
  const ready = () => page.waitForFunction(() =>
    document.querySelectorAll('.thumbnail canvas').length === 8 && !document.querySelector('.thumbnail .pending'))
  const previews = () => page.locator('.thumbnail canvas').evaluateAll(nodes => nodes.map(c => c.toDataURL()))
  const takes = () => page.locator('.thumbnail').evaluateAll(nodes => nodes.map(n => n.dataset.take))
  const drawn = () => page.getByText(/^\d+ paths$/).waitFor()
  const drawing = async () => {
    await drawn()
    return page.locator('canvas[aria-label="Machine lines"]').evaluate(canvas => canvas.toDataURL())
  }
  const artwork = page.locator('canvas[aria-label="Artwork"]')
  const take = page.locator('#take')
  const resolution = page.getByLabel('Analysis resolution')
  const analyses = () => page.evaluate(() => window.pentimento.analyses)

  // Scan
  await page.locator('#scan').setInputFiles(scan)
  await route('/')
  await page.getByRole('button', { name: 'Light' }).waitFor()
  assert.equal(await page.locator('.measure').count(), 1)
  await dock().click()

  // Proposals
  await route('/proposals')
  await ready()
  const initialTakes = await takes()
  const first = await previews()
  assert.equal(new Set(first).size, 8)
  await button('Original').click()
  assert.equal(new Set(await previews()).size, 1)
  await button('Original').click()
  await button('Keep Counterweight').click()
  await button('Redraw all').click()
  await ready()
  const randomized = await takes()
  assert.equal(randomized[0], initialTakes[0])
  assert.ok(randomized.slice(1).every((v, i) => v !== initialTakes[i + 1]))
  const next = await previews()
  assert.equal(next[0], first[0])
  assert.ok(next.slice(1).every((s, i) => s !== first[i + 1]))
  await button('Redraw Sedimentation').click()
  await ready()
  assert.equal((await previews()).filter((s, i) => s !== next[i]).length, 1)

  // Refine opens at production resolution, on Both
  await link('Refine Counterweight').click()
  await route('/refine/counterweight')
  assert.equal(await resolution.inputValue(), '3072')
  await page.waitForFunction(() => document.querySelector('canvas[aria-label="Artwork"]')?.height === 3072)
  assert.ok((await analyses()).includes(3072))
  assert.equal(await button('Both').getAttribute('aria-pressed'), 'true')
  assert.equal(await artwork.evaluate(c => c.style.opacity), '0.7')

  // The intervention field responds to its controls and disappears when turned off
  await button('Field').click()
  await page.waitForFunction(() => document.querySelector('canvas[aria-label="Artwork"]')?.width === 420)
  const before = await artwork.evaluate(c => c.toDataURL())
  const bias = page.getByLabel('Tonal bias', { exact: true })
  await bias.fill('-1')
  await page.waitForFunction(old => document.querySelector('canvas[aria-label="Artwork"]').toDataURL() !== old, before)
  await bias.fill('0.85')
  const fieldSwitch = page.getByRole('checkbox', { name: 'On' })
  await fieldSwitch.uncheck()
  assert.equal(await button('Field').count(), 0)
  await fieldSwitch.check()
  await button('No map').click()

  // Gesture settings, then undo and redo
  await page.getByLabel('Shape', { exact: true }).selectOption('2')
  assert.equal(await take.inputValue(), initialTakes[0])
  await page.getByLabel('Equilibrium', { exact: true }).fill('0.45')
  const groups = page.getByLabel('Groups', { exact: true })
  await groups.fill('8')
  await drawn()
  await page.keyboard.press('Meta+z')
  assert.equal(await groups.inputValue(), '3')
  await page.keyboard.press('Meta+Shift+z')
  assert.equal(await groups.inputValue(), '8')

  // Pen settings, then plot and export
  const margin = page.getByLabel('Margin (mm)', { exact: true })
  const pen = page.getByLabel('Pen width (mm)', { exact: true })
  assert.equal(await margin.inputValue(), '1')
  assert.equal(await pen.inputValue(), '0.2')
  await margin.fill('18.5')
  await pen.fill('0.45')
  await page.getByRole('slider', { name: 'Drawing budget (mm)' }).fill('400')
  await drawn()
  await dock().click()
  await route('/plot/counterweight')
  await drawn()
  const optimize = page.getByRole('checkbox', { name: 'Optimize paths' })
  assert.ok(await optimize.isChecked())
  await optimize.uncheck()
  assert.equal(await page.getByText('Travel saved').locator('..').getByText('0.0%', { exact: true }).count(), 1)
  await optimize.check()
  await button('Machine').click()
  const bounds = await page.locator('.paper').boundingBox()
  assert.ok(Math.abs(bounds.width / bounds.height - 297 / 210) < 0.01)
  await page.getByLabel('Show pen-up travel').check()
  assert.equal(await page.locator('.plot-overlay line').count(), 9)
  await page.getByRole('slider', { name: 'Drawing progress' }).fill('250')
  await button('Resume').waitFor()
  await page.getByRole('slider', { name: 'Drawing progress' }).fill('1000')
  await button('Export G-code').click()
  const machine = await page.evaluate(() => window.pentimento.saved.at(-1))
  assert.equal(machine.format, 'gcode')
  assert.match(machine.content, /^G21\nG17\nG90\nM3 S0\n/)
  assert.ok(machine.content.endsWith('M3 S0\nG4 P0.2\nG1 X0 Y0 F3000\nM2\n'))
  await button('Export SVG').click()
  const saved = await page.evaluate(() => window.pentimento.saved.at(-1))
  assert.equal(saved.format, 'svg')
  assert.equal(saved.name, machine.name)
  assert.equal(saved.name, `pentimento-counterweight-${initialTakes[0]}`)
  assert.match(saved.content, /stroke-width="0\.45"/)
  const points = [...saved.content.matchAll(/points="([^"]+)"/g)]
  assert.equal(points.length, 8)
  const moves = machine.content.split('\n').filter(line => line.startsWith('G1 ')).slice(0, -1)
  assert.deepEqual(moves, points.flatMap(([, path]) => path.split(' ').map((pair, i) => {
    const [x, y] = pair.split(',')
    return `G1 X${y} Y${x} F${i ? 1500 : 3000}`
  })))
  let length = 0
  for (const [, path] of points) {
    const vertices = path.split(' ')
    assert.equal(vertices.length, 4)
    assert.equal(vertices[0], vertices.at(-1))
    let previous
    for (const pair of vertices) {
      const [x, y] = pair.split(',').map(Number)
      if (previous) length += Math.hypot(x - previous.x, y - previous.y)
      previous = { x, y }
      assert.ok(x >= 18.5 && x <= 191.5 && y >= 18.5 && y <= 278.5)
    }
  }
  assert.ok(length > 395 && length <= 400)

  // Edits survive leaving and coming back
  await stage('Proposals').click()
  await ready()
  assert.notEqual((await previews())[0], next[0])
  await link('Refine Counterweight').click()
  await route('/refine/counterweight')
  assert.equal(await page.getByLabel('Equilibrium', { exact: true }).inputValue(), '0.45')
  assert.equal(await margin.inputValue(), '18.5')
  assert.equal(await pen.inputValue(), '0.45')
  await dock().click()
  await route('/plot/counterweight')
  await link('Back').click()
  await route('/refine/counterweight')

  // The strip switches proposals; history retraces them
  await strip('Tension').click()
  await route('/refine/tension')
  assert.equal(await take.inputValue(), randomized[1])
  await page.goBack()
  await route('/refine/counterweight')
  await page.goForward()
  await route('/refine/tension')
  await strip('Counterweight').click()
  await route('/refine/counterweight')
  assert.equal(await take.inputValue(), initialTakes[0])

  // A manual resolution lasts for this visit only
  await resolution.selectOption('1536')
  await drawn()
  await stage('Proposals').click()
  await ready()
  assert.equal(await page.locator('.thumbnail canvas').first().evaluate(c => c.height), 768)
  await link('Refine Tension').click()
  await route('/refine/tension')
  assert.equal(await resolution.inputValue(), '3072')
  await drawn()
  assert.equal(await artwork.evaluate(c => c.height), 3072)

  // Tension controls change the drawing and restore it exactly
  await take.fill('432')
  const adherence = page.getByLabel('Edge adherence', { exact: true })
  assert.equal(await adherence.inputValue(), '1')
  const fitted = await drawing()
  const separation = page.getByRole('slider', { name: 'Overlap reduction' })
  assert.equal(await separation.inputValue(), '0.7')
  await separation.fill('0')
  assert.ok(await drawing() !== fitted)
  await separation.fill('0.7')
  assert.ok(await drawing() === fitted)
  await adherence.fill('0')
  assert.ok(await drawing() !== fitted)
  await adherence.fill('1')
  assert.ok(await drawing() === fitted)
  await button('Randomize').click()
  assert.notEqual(await take.inputValue(), '432')
  await take.fill(randomized[1])
  await stage('Proposals').click()
  await ready()
  assert.ok((await previews())[1] === next[1])

  // Resonance keeps a randomized take across views
  const resonanceTake = (await takes())[5]
  await link('Refine Resonance').click()
  await route('/refine/resonance')
  assert.equal(await take.inputValue(), resonanceTake)
  const reduced = await drawing()
  await separation.fill('0')
  await drawing()
  await separation.fill('0.65')
  assert.ok(await drawing() === reduced)
  await button('Randomize').click()
  const newTake = await take.inputValue()
  assert.notEqual(newTake, resonanceTake)
  assert.ok(await drawing() !== reduced)
  await stage('Proposals').click()
  await ready()
  assert.equal((await takes())[5], newTake)

  // Moiré stays within its drawing budget
  await link('Refine Moiré').click()
  await route('/refine/moire')
  await page.getByRole('slider', { name: 'Spacing difference (%)' }).fill('8')
  await drawn()
  await page.getByRole('slider', { name: 'Drawing budget (mm)' }).fill('3000')
  await drawn()
  await dock().click()
  await route('/plot/moire')
  await drawn()
  const mm = parseFloat(await page.locator('[aria-label="Drawing length"]').innerText())
  assert.ok(mm > 0 && mm <= 3000)

  // Sedimentation has no intervention field
  await stage('Proposals').click()
  await ready()
  await link('Refine Sedimentation').click()
  await route('/refine/sedimentation')
  assert.equal(await page.getByRole('checkbox', { name: 'On' }).count(), 0)
  assert.equal(await button('Field').count(), 0)

  const maximum = page.getByRole('slider', { name: 'Maximum strokes' })
  assert.equal(await maximum.inputValue(), '150')
  await maximum.fill('10')
  await drawn()
  assert.ok(parseInt(await page.getByText(/^\d+ paths$/).innerText()) <= 10)

  // A new scan starts new takes
  await page.locator('#scan').setInputFiles({ ...scan, name: 'renamed.png' })
  await route('/')
  await dock().waitFor()
  await dock().click()
  await route('/proposals')
  await ready()
  assert.ok((await takes()).every((v, i) => v !== initialTakes[i]))

  assert.deepEqual(errors, [])
  console.log('Studio end-to-end: ok')
} finally {
  await browser.close()
  await server.close()
}
