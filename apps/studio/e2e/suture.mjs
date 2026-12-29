import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
})
try {
  const page = await browser.newPage({ viewport: { width: 1350, height: 910 } })
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(server.resolvedUrls.local[0] + 'suture/')
  const button = name => page.getByRole('button', { name, exact: true })
  const slider = name => page.getByRole('slider', { name, exact: true })
  const sheets = page.locator('.paper')
  await sheets.first().waitFor()
  assert.equal(await sheets.count(), 2)
  const shapes = () => sheets.evaluateAll(nodes => nodes.map(n =>
    [...n.querySelectorAll('polyline')].map(line => line.getAttribute('points'))))
  const [local, global] = await shapes()
  assert.ok(local.length && global.length)
  assert.notDeepEqual(local, global)

  await button('Original').click()
  assert.deepEqual(await shapes(), [[],[]])
  await button('Overlay').click()
  await page.getByLabel('Guides').uncheck()
  assert.deepEqual(await shapes(), [local,global])
  await button('Enlarge').last().click()
  assert.equal(await sheets.count(), 1)
  await button('Compare').click()
  const box = await sheets.first().boundingBox()
  await page.mouse.click(box.x + box.width/2, box.y + box.height*0.6)
  assert.ok(Number(await slider('Position').inputValue()) > 20)
  await slider('Width').fill('2')
  await slider('Registration allowance').fill('2')
  assert.ok(await button('SVG').first().isDisabled())
  await button('Reset').click()
  assert.deepEqual(await shapes(), [local,global])

  for (const [label,ext] of [['SVG','svg'],['G-code','gcode']]) {
    const download = page.waitForEvent('download')
    await button(label).last().click()
    const file = await download
    assert.equal(file.suggestedFilename(), 'suture-global.'+ext)
    const chunks = []
    for await (const chunk of await file.createReadStream()) chunks.push(chunk)
    const text = Buffer.concat(chunks).toString()
    if (ext === 'svg') assert.equal(text.match(/<polyline/g).length, global.length)
    else assert.equal(text.match(/M3 S1000/g).length, global.length)
  }
  const png = await page.locator('canvas').first().evaluate(c => c.toDataURL().split(',')[1])
  await page.locator('input[type=file]').setInputFiles({
    name: 'study.png', mimeType: 'image/png', buffer: Buffer.from(png,'base64'),
  })
  await button('Use study').waitFor()
  assert.deepEqual(await shapes(), [local,global])
  await page.setViewportSize({width:390,height:844})
  assert.equal(await page.evaluate(() => document.body.scrollWidth),390)
  assert.deepEqual(errors, [])
  console.log('Suture comparison and exports passed')
} finally {
  await browser.close()
  await server.close()
}
