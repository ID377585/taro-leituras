import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const sql = readFileSync('supabase/migrations/20261207102000_harden_client_room_consent.sql','utf8')

test('client room lookup and recording consent no longer run as security definer',()=>{
  const room = sql.split('create or replace function public.get_client_booking_room')[1]?.split('-- Consent update')[0] || ''
  const consent = sql.split('create or replace function public.set_recording_consent')[1] || ''
  assert.match(room,/security invoker/i)
  assert.doesNotMatch(room,/security definer/i)
  assert.match(consent,/security invoker/i)
  assert.doesNotMatch(consent,/security definer/i)
})

test('room access token is owner-protected and immutable to client edits',()=>{
  assert.match(sql,/room_access_token text/)
  assert.match(sql,/new\.room_access_token is distinct from old\.room_access_token/)
  assert.match(sql,/client_user_id=auth\.uid\(\)/)
  assert.match(sql,/room_access_token=room_token/)
})

test('anon cannot execute owner room or consent RPCs',()=>{
  assert.match(sql,/revoke all on function public\.get_client_booking_room\(uuid\) from public,anon,authenticated/)
  assert.match(sql,/grant execute on function public\.get_client_booking_room\(uuid\) to authenticated/)
  assert.match(sql,/revoke all on function public\.set_recording_consent\(uuid,boolean\) from public,anon,authenticated/)
})
