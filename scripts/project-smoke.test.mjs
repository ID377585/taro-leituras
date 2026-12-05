import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..')

test('web app entry points are present', () => {
  for (const file of ['package.json', 'index.html', 'src/main.tsx', 'src/App.tsx']) {
    assert.equal(existsSync(join(root, file)), true, `missing ${file}`)
  }
})

test('client source never contains a service-role credential', () => {
  const files = []
  const visit = (dir) => {
    for (const entry of readdirSync(dir)) {
      const file = join(dir, entry)
      if (statSync(file).isDirectory()) visit(file)
      else if (/\.(?:ts|tsx|js|jsx)$/.test(entry)) files.push(file)
    }
  }
  visit(join(root, 'src'))
  const source = files.map(file => readFileSync(file, 'utf8')).join('\n')
  assert.doesNotMatch(source, /service_role|SUPABASE_SERVICE_ROLE_KEY/i)
})

test('the card source type is explicit and does not silently accept arbitrary values', () => {
  const types = readFileSync(join(root, 'src/types.ts'), 'utf8')
  assert.match(types, /source:\s*'camera'\s*\|\s*'manual'\s*\|\s*'template'/)
})
