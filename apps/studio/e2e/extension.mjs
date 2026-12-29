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
      await button('Refine Imprint').waitFor()
      await screenshot('proposals-0' + (i + 1))
      console.log(i + 1, await page.locator('article p').allTextContents())
      if (i === 2 || i === 5) {
        await button('Refine Imprint').click()
        for (const layer of [
          'Placement',
          'Pigment',
          'Texture',
          'Gestures',
          'Confidence',
          'Flow',
          'Overlap',
        ]) {
          await page.getByRole('combobox', { name: 'Reading' }).selectOption(layer)
          await page.getByLabel(layer + ' layer').waitFor()
          await screenshot(layer + '-0' + (i + 1))
        }
      }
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
  await button('Use mask').click()
  await button('Refine Imprint').waitFor()
  assert.equal(await page.locator('.extension-cards article').count(), 5)
  await button('Keep Imprint').click()
  await button('Redraw all').click()
  const take = (name) => button('Refine ' + name).getAttribute('data-take')
  assert.equal(await take('Imprint'), '1')
  assert.equal(await take('Hatching'), '2')
  await button('Original').click()
  await button('Sheet').click()
  await button('Detail').click()
  await button('Original').click()
  for (const name of ['Imprint', 'Hatching', 'Undercurrent']) {
    await button('Refine ' + name).click()
    if (name === 'Imprint') {
      async function exportCurrent() {
        await page.locator('.dock .primary').click()
        await button('Export SVG').click()
        const content = await page.evaluate(() => window.pentimento.saved.at(-1).content)
        await button('Back').click()
        return content
      }
      const baseline = await exportCurrent()
      const reading = page.getByRole('combobox', { name: 'Reading' })
      for (const layer of [
        'Light',
        'Edges',
        'Direction',
        'Boundary',
        'Placement',
        'Gestures',
        'Confidence',
        'Pigment',
        'Texture',
        'Flow',
        'Overlap',
      ]) {
        await reading.selectOption(layer)
        if (!['Light', 'Edges', 'Direction'].includes(layer))
          await page.getByLabel(layer + ' layer').waitFor()
        if (layer === 'Flow') await screenshot('extension-flow')
      }
      await page.getByLabel('Show ink').uncheck()
      await screenshot('extension-overlap')
      assert.equal(await exportCurrent(), baseline)
      await page.getByLabel('Show ink').check()
      await reading.selectOption('Artwork')
      await field('Variation').press('Home')
      const exact = await exportCurrent()
      await field('Take').press('ArrowRight')
      assert.equal(await exportCurrent(), exact)
      assert.notEqual(exact, baseline)
    }
    assert.equal(await field('Overlap (mm)').inputValue(), '2')
    await field('Overlap (mm)').press('Home')
    await page.locator('.dock .primary').click()
    await button('Export SVG').click()
    assert.equal(
      await page.evaluate(() => window.pentimento.saved.at(-1).name),
      'pentimento-' + name.toLowerCase(),
    )
    await button('Back').click()
    assert.equal(await field('Overlap (mm)').inputValue(), '0')
    await button('← All proposals').click()
  }
  await button('Refine Transcription').click()
  await page.getByRole('combobox', { name: 'Reading' }).selectOption('Wash')
  await page.getByLabel('Wash layer').waitFor()
  await screenshot('transcription')
  console.log(await page.locator('.dock-facts').innerText())
  await page.locator('.dock .primary').click()
  await button('Export G-code').click()
  assert.equal(await page.evaluate(() => window.pentimento.saved.at(-1).name), 'pentimento-transcription')
  await button('Back').click()
  await button('← All proposals').click()
  await button('Refine Suture').click()
  assert.equal(await button('All edges').getAttribute('aria-pressed'), 'true')
  await page.getByLabel('Show anchors').check()
  await screenshot('all-edges')
  await page.locator('.dock .primary').click()
  await button('Export G-code').click()
  assert.equal(await page.evaluate(() => window.pentimento.saved.at(-1).name), 'pentimento-suture-gestures')
  await button('Back').click()
  await button('Whole sheet').click()
  await screenshot('suture')
  await button('Along length').click()
  assert.equal(await button('Along length').getAttribute('aria-pressed'), 'true')
  await screenshot('along')
  await button('Across width').click()
  await page.locator('.dock .primary').click()
  await button('Export G-code').click()
  const saved = await page.evaluate(() => window.pentimento.saved.at(-1))
  assert.equal(saved.name, 'pentimento-suture-global')
  assert.match(saved.content, /M3 S1000/)
  await button('Back').click()
  await button('Edit mask').click()
  assert.ok(Math.abs(+(await field('Length').inputValue()) - 148) < 1)
  await page.evaluate(async (base64) => {
    const bytes = await (await fetch('data:image/png;base64,' + base64)).blob()
    const dataTransfer = new DataTransfer()
    dataTransfer.items.add(new File([bytes], 'dropped.png', { type: 'image/png' }))
    document.querySelector('.studio').dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true }))
  }, png)
  await page.getByRole('dialog').getByText('dropped.png').waitFor()
  await page.getByRole('button', { name: /^Intervention/ }).click()
  await page.locator('.scan-stage a.primary').waitFor()
  assert.deepEqual(errors, [])
  console.log('Desktop generation choice, mask editing, Suture and export passed')
}
