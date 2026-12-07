import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('Public calendar RLS separates anon and signed-in roles', () => {
  const sql = readFileSync('supabase/migrations/20261207093000_calendar_public_slots_rls.sql','utf8')
  const anon = sql.split('create policy consultation_slots_read_anon')[1]?.split('create policy consultation_slots_read_authenticated')[0] || ''
  const signed = sql.split('create policy consultation_slots_read_authenticated')[1] || ''
  assert.match(anon,/to anon/)
  assert.match(anon,/is_active and is_bookable and starts_at >= now\(\)/)
  assert.doesNotMatch(anon,/is_admin\(/)
  assert.match(signed,/to authenticated/)
  assert.match(signed,/public\.is_admin\(/)
})
