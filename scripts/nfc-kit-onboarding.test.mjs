import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const kit=readFileSync('src/pages/KitsAdminPage.tsx','utf8')
const nfc=readFileSync('src/pages/NfcAdminPage.tsx','utf8')
const config=readFileSync('firmware/include/device_config.example.h','utf8')
const app=readFileSync('src/App.tsx','utf8')

test('admin provisions kit before shipment',()=>{
  assert.match(kit,/Criar kit e credenciais/)
  assert.match(kit,/Código de ativação/)
  assert.match(kit,/Verificar/)
  assert.match(kit,/Marcar como enviado/)
  assert.match(kit,/Transferir kit/)
})
test('professional activation and wifi onboarding stay protected',()=>{
  assert.match(nfc,/Ativar meu kit/)
  assert.match(nfc,/segure o botão BOOT/)
  assert.match(nfc,/192\.168\.4\.1/)
  assert.match(nfc,/memoriza até 5 redes/)
  assert.match(app,/path="\/nfc"/)
})
test('device config has no user wifi or account password',()=>{
  assert.match(config,/DEVICE_SETUP_PIN/)
  assert.match(config,/NFC_READER_TOKEN/)
  assert.doesNotMatch(config,/WIFI_PASSWORD/)
  assert.doesNotMatch(config,/WIFI_SSID/)
})
