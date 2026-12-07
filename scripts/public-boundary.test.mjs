import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const publicFiles = [
  'index.html',
  'src/components/PublicBrand.tsx',
  'src/pages/PublicLandingPage.tsx',
  'src/pages/BookingPage.tsx',
  'src/pages/ClientPortalPage.tsx',
  'src/pages/LoginPage.tsx',
]
const publicText = publicFiles.map(file => readFileSync(file,'utf8')).join('\n')

test('public experience has no personal Patrick Fernandez branding', () => {
  assert.doesNotMatch(publicText, /Patrick\s+Fernandez|Tarólogo\s+Fernandez/i)
})

test('public experience does not advertise private NFC hardware', () => {
  assert.doesNotMatch(publicText, /\bNFC\b|PN532|ESP32|tag(?:s)?\s+NFC|etiqueta(?:s)?\s+NFC|estojo(?:s)?\s+NFC|kit(?:s)?\s+NFC/i)
})

test('professional NFC route stays behind Protected layout', () => {
  const app = readFileSync('src/App.tsx','utf8')
  assert.match(app, /<Route element=\{<Protected><Layout \/><\/Protected>\}>/)
  assert.match(app, /<Route path="\/nfc" element=\{<NfcAdminPage \/>\} \/>/)
})
