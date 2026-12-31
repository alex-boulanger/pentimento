import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({
  configFile: fileURLToPath(new URL('vite.config.mjs', import.meta.url)),
  logLevel: 'error',
})
await server.listen()
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
})
try {
  await run()
} finally {
  await browser.close()
  await server.close()
}
async function run() {
  const page = await browser.newPage({ viewport: { width: 1360, height: 950 } })
  page.setDefaultTimeout(60000)
  const errors = []
  page.on('pageerror', (e) => {
    console.error(e.message)
    errors.push(e.message)
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const field = (name) => page.getByRole('slider', { name, exact: true })
  const screenshot = async (name) => {
    if (process.env.PREVIEW_DIR)
      await page.screenshot({ path: process.env.PREVIEW_DIR + '/' + name + '.png' })
  }
  await page.goto(server.resolvedUrls.local[0])
  if (process.env.EXTENSION_SCANS) {
    const centres = [
      [0.5, 0.66],
      [0.386, 0.474],
      [0.5, 0.784],
      [0.5, 0.5],
      [0.5, 0.5],
      [0.607, 0.368],
    ]
    for (const [i, [x, y]] of centres.entries()) {
      if (i) await button('Edit mask').click()
      await page.getByText(i ? 'Replace scan' : 'Drop a scan').click()
      const picker = page.waitForEvent('filechooser')
      await page.getByRole('button', { name: /^Extension/ }).click()
      await (await picker).setFiles(process.env.EXTENSION_SCANS + '/0' + (i + 1) + '.png')
      await button('Detect white area').click()
      const box = await page.locator('.mask-editor').boundingBox()
      await page.mouse.click(box.x + box.width * x, box.y + box.height * y)
      assert.notEqual(await field('Length').inputValue(), '140')
      await button('Use mask').click()
      await button('Relief').waitFor()
      assert.equal(await button('Relief').getAttribute('aria-pressed'), 'true')
      assert.equal(await button('Classical').count(), 0)
      await button('Analysis').click()
      const read = async (label) => {
        const canvas = page.locator('canvas[aria-label="' + label + ' study"]')
        await canvas.waitFor()
        await page.waitForFunction((node) => node.width === 543, await canvas.elementHandle())
        await page.evaluate(
          () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
        )
        return canvas.evaluate((node) => node.toDataURL())
      }
      const edges = await read('Edges')
      await screenshot('edges-0' + (i + 1))
      await button('Fine').click()
      await page.waitForFunction(
        (before) => document.querySelector('.perception-plane canvas').toDataURL() !== before,
        edges,
      )
      await screenshot('fine-0' + (i + 1))
      await button('Broad').click()
      await screenshot('broad-0' + (i + 1))
      await button('Medium').click()
      for (const layer of ['Persistent', 'Colour', 'Lightness', 'Ridges', 'Direction', 'Intensity']) {
        await button(layer).click()
        assert.ok(edges !== (await read(layer)))
        await screenshot(layer.toLowerCase() + '-0' + (i + 1))
      }
      await button('Edges').click()
      await page.getByRole('group', { name: 'Display' }).getByRole('button', { name: 'Mask' }).click()
      assert.ok(
        await page.locator('.perception-plane').evaluate((el) => el.style.clipPath.startsWith('polygon')),
      )
      await screenshot('mask-0' + (i + 1))
      await button('Overlay').click()
      await field('Sensitivity').press('PageUp')
      await screenshot('overlay-0' + (i + 1))
      await button('Original').click()
      await page.locator('.perception-plane').waitFor({ state: 'detached' })
      await button('Reconstruction').click()
      await page.locator('canvas[aria-label="Reconstructed painting"]').waitFor()
      await screenshot('reconstruction-0' + (i + 1))
      await button('Reset').click()
      await page.waitForFunction(
        (before) => document.querySelector('.perception-plane canvas').toDataURL() === before,
        edges,
      )
      await button('Colour lab').click()
      const grid = page.getByLabel('Deformed grid')
      await grid.waitFor()
      await screenshot('vectors-0' + (i + 1))
      const first = await grid.innerHTML()
      await button('Palette vectors').click()
      assert.notEqual(await grid.innerHTML(), first)
      await screenshot('palette-0' + (i + 1))
      await button('Field').click()
      for (const name of [
        'Lightness',
        'Chroma',
        'Axis a',
        'Axis b',
        'Palette 1',
        'Palette 2',
        'Colour distance',
        'Local contrast',
        'Structure',
        'Colour vectors',
        'Palette vectors',
      ]) {
        await button(name).click()
        await page.locator('canvas[aria-label="' + name + ' field"]').waitFor()
        await screenshot(name.toLowerCase().replace(' ', '-') + '-0' + (i + 1))
      }
      await button('Grid').click()
      await grid.waitFor()
      await page.getByLabel('Inside mask only').check()
      await screenshot('grid-0' + (i + 1))
      await button('Draw this grid').click()
      const pen = page.locator('svg[aria-label="Pen drawing"]')
      const selectField = page.getByRole('combobox', { name: 'Colour field' })
      const geometry = page.getByRole('combobox', { name: 'Geometry' })
      await pen.waitFor()
      assert.equal(await geometry.inputValue(), 'Grid')
      assert.equal(await selectField.inputValue(), 'Palette vectors')
      assert.equal(await field('Spacing').inputValue(), '5')
      await screenshot('lab-grid-0' + (i + 1))
      await selectField.selectOption('Colour vectors')
      await pen.waitFor()
      await button('Analysis').click()
      await button('Readings').click()
      await button('Drawing').click()
      for (const method of [
        'Relief',
        'Diffusion',
        'Vortex',
        'Orbit',
        'Displacement',
        'Caustics',
        'Chromatic Moiré',
        'Refraction',
      ]) {
        await button(method).click()
        const status = page.locator('.dock [role="status"]')
        await page.waitForFunction(
          () => !document.querySelector('.dock [role="status"]').textContent.includes('Drawing…'),
        )
        const info = await status.textContent()
        console.log(i + 1, method, info)
        assert.match(info, /^\d+ strokes ·/)
        await page.locator('svg[aria-label="Pen drawing"]').waitFor()
        await screenshot(method + '-0' + (i + 1))
        await button('Sheet').click()
        await screenshot(method + '-sheet-0' + (i + 1))
        const underlay = page.getByLabel('Show reconstruction under ink')
        await underlay.check()
        await page.locator('canvas[aria-label="Reconstructed painting"]').waitFor()
        await screenshot(method + '-wash-0' + (i + 1))
        await underlay.uncheck()
        await button('View mask').click()
        if (i === 0 && method === 'Relief') {
          for (const label of ['Height', 'Horizontal shift', 'Smoothing']) {
            const slider = field(label)
            const previous = await slider.inputValue()
            await slider.press(label === 'Height' ? 'Home' : 'End')
            await page.locator('svg[aria-label="Pen drawing"]').waitFor()
            assert.notEqual(await slider.inputValue(), previous)
            await slider.fill(previous)
            await page.locator('svg[aria-label="Pen drawing"]').waitFor()
          }
        }
        if (i === 0 && method === 'Relief') {
          for (const variant of ['Current', 'Gravity', 'Height']) {
            await button(variant).click()
            await page.locator('svg[aria-label="Pen drawing"]').waitFor()
          }
        }
        if (method === 'Diffusion') {
          await button('Inspect watercolor').click()
          for (const layer of [
            'Pigment',
            'Diffusion',
            'Boundaries',
            'Deposits',
            'Direction',
            'Chromatic variation',
          ]) {
            await button(layer).click()
            await page.getByLabel(layer + ' watercolor', { exact: true }).waitFor()
            await screenshot('water-' + layer + '-0' + (i + 1))
          }
          await button('Overlay').click()
          await page.getByRole('group', { name: 'Display' }).getByRole('button', { name: 'Mask' }).click()
          assert.ok(
            await page.locator('.perception-plane').evaluate((el) => el.style.clipPath.startsWith('polygon')),
          )
          await button('Draw diffusion').click()
          await pen.waitFor()
          await field('Spread').fill('95')
          await pen.waitFor()
          await screenshot('spread-0' + (i + 1))
          await field('Spread').fill('55')
          await pen.waitFor()
        }
        if (method === 'Displacement') {
          for (const shape of ['Parallel', 'Circles', 'Radial', 'Spiral', 'Grid']) {
            await geometry.selectOption(shape)
            await pen.waitFor()
            await screenshot(shape + '-0' + (i + 1))
          }
          if (i === 0) {
            await geometry.selectOption('Spiral')
            await field('Spacing').press('ArrowLeft')
            await selectField.selectOption('Chroma')
            await pen.waitFor()
            assert.equal(await geometry.inputValue(), 'Spiral')
            assert.equal(await field('Spacing').inputValue(), '4.9')
            await selectField.selectOption('Colour vectors')
            await pen.waitFor()
          }
        }
        assert.equal(await field('Adaptive density').inputValue(), '0')
        if (method === 'Caustics' || method === 'Chromatic Moiré') {
          await field('Adaptive density').fill('85')
          await pen.waitFor()
          await screenshot(method + '-dense-0' + (i + 1))
          if (!i) {
            if (method === 'Caustics') {
              await field('Lens radius').fill('9')
            } else {
              await button('OKLab').click()
              await field('Crossing angle').fill('16')
            }
            await pen.waitFor()
          }
        }
        if (method === 'Refraction') {
          assert.equal(await button('Adaptive').getAttribute('aria-pressed'), 'true')
          await button('Inspect mix').click()
          await page.getByLabel('Analog noise study').waitFor()
          await screenshot('mix-0' + (i + 1))
          if (!i) {
            for (const layer of ['Macro', 'Medium', 'Micro', 'Mix']) await button(layer).click()
            await field('Micro').fill('45')
          }
          await button('Draw adaptive waves').click()
          await pen.waitFor()
          if (!i) {
            assert.equal(await field('Micro').inputValue(), '45')
            await button('Reset mix').click()
            await pen.waitFor()
          }
          for (const variant of ['Interference', 'Waves']) {
            await button(variant).click()
            await pen.waitFor()
            await screenshot(variant + '-0' + (i + 1))
            await button('Sheet').click()
            await screenshot(variant + '-sheet-0' + (i + 1))
            await button('View mask').click()
          }
          await button('Rays').click()
          await pen.waitFor()
          await screenshot('rays-0' + (i + 1))
          await button('Waves').click()
          await field('Wavelength').fill('65')
          await pen.waitFor()
          await screenshot('long-0' + (i + 1))
          await field('Wavelength').fill('42')
          await field('Carry').press('End')
          await pen.waitFor()
          await screenshot('full-carry-0' + (i + 1))
          await field('Carry').fill('50')
          await button('Adaptive').click()
          await pen.waitFor()
        }
        if (!i) {
          assert.equal(await field('Offset').inputValue(), '0')
          await field('Offset').fill('2')
          await pen.waitFor()
          await screenshot('shift-' + method)
        }
        if (method === 'Orbit' || !i || method === 'Refraction') {
          assert.equal(await field('Smart overlap').inputValue(), '0')
          await field('Smart overlap').press('End')
          await page.locator('svg[aria-label="Pen drawing"]').waitFor()
          await screenshot('overlap-' + method + '-0' + (i + 1))
          await page.getByLabel(/Highlight ends/).uncheck()
          if (method !== 'Refraction') await field('Smart overlap').press('Home')
          await page.locator('svg[aria-label="Pen drawing"]').waitFor()
        }
        if (i === 0) {
          assert.equal(await field('Ink budget').count(), 0)
          assert.equal(await page.getByRole('group', { name: 'Viewing distance' }).count(), 0)
          await button('Plot mask').click()
          for (const format of ['SVG', 'G-code']) {
            await button('Export ' + format).click()
            const save = await page.evaluate(() => window.pentimento.saved.at(-1))
            assert.equal(
              save.name,
              'pentimento-lama-' + (method === 'Chromatic Moiré' ? 'chromatic-moire' : method.toLowerCase()),
            )
            assert.match(save.content, format === 'SVG' ? /<polyline/ : /M3 S1000/)
          }
          await button('Back').click()
        }
      }
      if (i === 0) {
        await button('Waves').click()
        assert.equal(await field('Offset').inputValue(), '0')
        await button('Adaptive').click()
        assert.equal(await field('Offset').inputValue(), '2')
        await button('Edit mask').click()
        await page.getByLabel('Draw on paint').check()
        await screenshot('two-areas')
        await button('Use both masks').click()
        await page.locator('svg[aria-label="Pen drawing"]').waitFor()
        await screenshot('two-plots')
        await button('Analysis').click()
        await button('Colour lab').click()
        await page.getByLabel('Deformed grid').waitFor()
        await page.getByLabel('Inside mask only').check()
        await screenshot('two-grids')
        await button('Edit mask').click()
        await page.getByLabel('Reconstruct blank area').uncheck()
        await button('Use mask').click()
        await page.locator('svg[aria-label="Pen drawing"]').waitFor()
        await screenshot('paint-only')
        await button('Edit mask').click()
        await page.getByLabel('Draw on paint').uncheck()
        await button('Use whole sheet').click()
        await page.locator('svg[aria-label="Pen drawing"]').waitFor()
        await screenshot('whole-scan')
      }
      console.log('Extension', i + 1, 'passed')
    }
    assert.deepEqual(errors, [])
    return
  }
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 840
    canvas.height = 1188
    const ctx = canvas.getContext('2d')
    ctx.scale(4, 4)
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, 210, 297)
    ctx.fillStyle = '#f6e2df'
    ctx.fillRect(5, 5, 200, 287)
    ctx.translate(127, 110)
    ctx.rotate((-67 * Math.PI) / 180)
    ctx.fillStyle = '#9e4034'
    ctx.fillRect(-18, -110, 36, 220)
    ctx.fillStyle = 'white'
    ctx.fillRect(-74, -41, 148, 82)
    return canvas.toDataURL().split(',')[1]
  })
  const scan = { name: 'reserve.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') }
  await page.getByText('Drop a scan').click()
  await page.getByRole('dialog').waitFor()
  await page.getByText('AI', { exact: true }).waitFor()
  await screenshot('choose')
  await page.keyboard.press('Escape')
  await page.getByText('Drop a scan').click()
  const picker = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: /^Extension/ }).click()
  await (await picker).setFiles(process.env.SUTURE_SCAN || scan)
  await button('Use mask')
    .waitFor()
    .catch(async (e) => {
      console.log(await page.locator('body').innerText())
      throw e
    })
  assert.equal(await field('X').inputValue(), '105')
  assert.equal(await field('Y').inputValue(), '148.5')
  await screenshot('centred')
  const box = await page.locator('.mask-editor').boundingBox()
  async function drag(selector, x, y) {
    const b = await page.locator(selector).boundingBox()
    const cx = b.x + b.width / 2,
      cy = b.y + b.height / 2
    await page.mouse.move(cx, cy)
    await page.mouse.down()
    await page.mouse.move(cx + x, cy + y, { steps: 4 })
    await page.mouse.up()
  }
  await drag('[data-action=move]', 20, -20)
  assert.ok(+(await field('X').inputValue()) > 105)
  await drag('[data-action="0"]', -12, 12)
  assert.notEqual(+(await field('Length').inputValue()), 140)
  await drag('[data-action=rotate]', 30, 5)
  assert.notEqual(+(await field('Angle').inputValue()), -90)
  await button('Reset').click()
  await button('Detect white area').click()
  await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.37)
  assert.ok(Math.abs(+(await field('Length').inputValue()) - 148) < 1)
  assert.ok(Math.abs(+(await field('Width').inputValue()) - 82) < 1)
  await screenshot('selected')
  if (process.env.LAMA_FIRST_USE) {
    await button('Use mask').click()
    await button('Download LaMa').waitFor()
    await screenshot('lama-first-use')
    await button('Cancel').click()
    await button('Use mask').click()
    await button('Download LaMa').click()
    await page.getByLabel('Model download').waitFor()
    await screenshot('lama-downloading')
    await button('Cancel').click()
    await button('Use mask').waitFor()
    assert.ok(Math.abs(+(await field('Length').inputValue()) - 148) < 1)
  } else {
    // Keep the default smoke test offline. The six scans exercise real inference.
    let runs = 0,
      checks = 0
    await page.route('**/__vision', async (route) => {
      const { lama } = JSON.parse(route.request().headers()['x-settings'])
      if (lama === 'check') checks++
      if (lama === 'check') return route.fulfill({ json: { phase: 'ready', total: 0 } })
      if (lama === 'run') {
        runs++
        return route.fulfill({ body: Buffer.alloc(543 * 768 * 4, 160) })
      }
      await route.continue()
    })
    const restore = page.getByLabel('Reconstruct blank area')
    const ink = page.getByLabel('Draw on paint')
    await restore.uncheck()
    await button('Use whole sheet').click()
    await button('Plot sheet').click()
    await button('Export G-code').click()
    assert.equal(await page.evaluate(() => window.pentimento.saved.at(-1).name), 'pentimento-scan-relief')
    await button('Back').click()
    await button('Edit mask').click()
    await ink.check()
    await drag('[data-action=move]', 5, 10)
    const paintX = await field('X').inputValue()
    await button('Use mask').click()
    await page.locator('svg[aria-label="Pen drawing"]').waitFor()
    await screenshot('paint-only')
    assert.equal(await button('Reconstruction').count(), 0)
    assert.equal(await field('Smart overlap').count(), 0)
    assert.equal(checks, 0)
    assert.equal(runs, 0)
    await button('Edit mask').click()
    await restore.check()
    await button('Edit paint').click()
    assert.equal(await field('X').inputValue(), paintX)
    await screenshot('both')
    await button('Use both masks').click()
    await page.locator('svg[aria-label="Pen drawing"]').waitFor()
    await screenshot('both-drawing')
    await button('Plot both masks').click()
    await button('Export SVG').click()
    await button('Back').click()
    await button('Edit mask').click()
    await ink.uncheck()
    await button('Use mask').click()
    await button('Relief').waitFor()
    await button('Reconstruction').click()
    await page.locator('canvas[aria-label="Reconstructed painting"]').waitFor()
    await button('Edit mask').click()
    await button('Use mask').click()
    await button('Relief').waitFor()
    assert.equal(runs, 1)
    await button('Edit mask').click()
    await field('Length').press('ArrowLeft')
    await button('Use mask').click()
    await button('Relief').waitFor()
    assert.equal(runs, 2)
    assert.equal(await field('Ink budget').count(), 0)
    assert.equal(await page.getByRole('group', { name: 'Viewing distance' }).count(), 0)
    const generators = page.getByRole('group', { name: 'Generator', exact: true })
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await generators.getByRole('button').count(), 8)
    assert.ok(
      await generators.getByRole('button').evaluateAll((buttons) =>
        buttons.every((b) => b.scrollWidth <= b.clientWidth),
      ),
    )
    await button('Relief').focus()
    await page.keyboard.press('Enter')
    assert.equal(await button('Relief').getAttribute('aria-pressed'), 'true')
    assert.equal(await field('Offset').inputValue(), '0')
    await field('Offset').press('ArrowLeft')
    assert.equal(await field('Offset').inputValue(), '-0.1')
    await page.locator('svg[aria-label="Pen drawing"]').waitFor()
    await button('Plot mask').click()
    await button('Export G-code').click()
    const saved = await page.evaluate(() => window.pentimento.saved.at(-1))
    assert.equal(saved.name, 'pentimento-lama-relief')
    assert.match(saved.content, /M3 S1000/)
  }
  assert.deepEqual(errors, [])
  console.log('Extension flow passed')
}
