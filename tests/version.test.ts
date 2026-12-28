import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const read = (path: string) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('every manifest carries the version in VERSION', () => {
  const version = read('VERSION').trim()
  expect(JSON.parse(read('package.json')).version).toBe(version)
  expect(JSON.parse(read('apps/studio/package.json')).version).toBe(version)
  expect(read('apps/studio/src-tauri/Cargo.toml')).toMatch(new RegExp(`^version = "${version}"$`, 'm'))
  expect(read('apps/vision/pyproject.toml')).toMatch(new RegExp(`^version = "${version}"$`, 'm'))
})
