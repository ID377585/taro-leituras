import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.96.0'

// Webhook da Kratelis em modo TESTE: assinatura Stripe obrigatória.
const ACCOUNT = 'acct_1UNtlEFU4BSKWwYf'

const hex = (bytes: ArrayBuffer) =>
  [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('')

async function validStripeSignature(body: string, header: string, secret: string) {
  const pairs = header.split(',').map(s => s.trim().split('='))
  const timestamp = pairs.find(p => p[0] === 't')?.[1]
  const signatures = pairs.filter(p => p[0] === 'v1').map(p => p[1])
  if (!timestamp || !/^\d+$/.test(timestamp) || signatures.length === 0) return false
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const digest = hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(timestamp + '.' + body)))
  // Comparação em tempo constante, para não vazar prefixos do HMAC.
  return signatures.some(s => {
    if (!/^[a-f0-9]{64}$/i.test(s)) return false
    let delta = 0
    for (let i = 0; i < 64; i++) delta |= digest.charCodeAt(i) ^ s.toLowerCase().charCodeAt(i)
    return delta === 0
  })
}

Deno.serve(async req => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  const secret = Deno.env.get('STRIPE_KRATELIS_WEBHOOK_TEST_SECRET') || ''
  if (!secret.startsWith('whsec_')) return new Response('Not configured', { status: 503 })
  const body = await req.text()
  if (body.length > 1000000) return new Response('Payload too large', { status: 413 })
  const header = req.headers.get('Stripe-Signature') || ''
  if (!await validStripeSignature(body, header, secret)) return new Response('Invalid signature', { status: 400 })

  let event
  try { event = JSON.parse(body) } catch { return new Response('Invalid payload', { status: 400 }) }
  if (event.livemode !== false || (event.account && event.account !== ACCOUNT)) {
    return new Response('Wrong Stripe environment or account', { status: 403 })
  }
  if (!['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event.type))
    return new Response('Ignored', { status: 200 })
  const session = event.data?.object
  if (!session || session.payment_status !== 'paid' || session.metadata?.account !== ACCOUNT ||
    !session.metadata?.booking_id || session.currency !== 'brl')
    return new Response('Ignored', { status: 200 })

  const url = Deno.env.get('SUPABASE_URL') || ''
  const role = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
  if (!url || !role) return new Response('Configuration missing', { status: 503 })
  const db = createClient(url, role, { auth: { persistSession: false } })
  const { data: booking, error } = await db.from('consultation_bookings')
    .select('id,amount_cents,stripe_checkout_session_id,payment_status')
    .eq('id', session.metadata.booking_id).single()
  if (error || !booking) return new Response('Unknown booking', { status: 404 })
  if (booking.stripe_checkout_session_id !== session.id ||
      Number(session.amount_total) !== booking.amount_cents)
    return new Response('Amount or session mismatch', { status: 409 })
  if (booking.payment_status === 'paid') return new Response('Already processed', { status: 200 })
  const { error: updateError } = await db.from('consultation_bookings')
    .update({ payment_status: 'paid' })
    .eq('id', booking.id)
    .eq('stripe_checkout_session_id', session.id)
  if (updateError) return new Response('Retry later', { status: 500 })
  return new Response('OK', { status: 200 })
})
