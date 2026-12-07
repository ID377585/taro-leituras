import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.96.0'

// Checkout desabilitado por padrão. Exclusivamente Stripe Kratelis em modo TESTE.
const ACCOUNT = 'acct_1UNtlEFU4BSKWwYf'
const ORIGIN = 'https://taro-leituras.vercel.app'
const cors = (origin: string | null) => ({
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': origin === ORIGIN ? ORIGIN : 'null',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Vary': 'Origin',
})
const respond = (data: unknown, status: number, origin: string | null) =>
  new Response(JSON.stringify(data), { status, headers: cors(origin) })

Deno.serve(async req => {
  const origin = req.headers.get('Origin')
  if (req.method === 'OPTIONS') return new Response(null, { status: origin === ORIGIN ? 204 : 403, headers: cors(origin) })
  if (req.method !== 'POST' || origin !== ORIGIN) return respond({ error: 'Origem negada' }, 403, origin)
  const key = Deno.env.get('STRIPE_KRATELIS_TEST_SECRET_KEY') || ''
  if (Deno.env.get('TARO_STRIPE_TEST_CHECKOUT_ENABLED') !== 'true' || !key.startsWith('sk_test_')) {
    return respond({ error: 'Pagamentos ainda em homologação' }, 503, origin)
  }
  const url = Deno.env.get('SUPABASE_URL') || ''
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
  if (!url || !service) return respond({ error: 'Configuração incompleta' }, 503, origin)

  const jwt = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '').trim()
  if (!jwt) return respond({ error: 'Login obrigatório' }, 401, origin)
  const db = createClient(url, service, { auth: { persistSession: false } })
  const { data: identity, error: identityError } = await db.auth.getUser(jwt)
  if (identityError || !identity.user) return respond({ error: 'Sessão inválida' }, 401, origin)
  let bookingId: string
  try {
    const body = await req.json()
    bookingId = String(body.booking_id || '')
    if (!/^[0-9a-f-]{36}$/i.test(bookingId)) throw new Error('invalid')
  } catch {
    return respond({ error: 'Reserva inválida' }, 400, origin)
  }
  const { data: booking } = await db.from('consultation_bookings')
    .select('id,client_user_id,client_email,status,payment_status,consultation_slots(price_cents,currency,starts_at)')
    .eq('id', bookingId).single()
  if (!booking || booking.client_user_id !== identity.user.id) return respond({ error: 'Reserva não encontrada' }, 404, origin)
  if (booking.status !== 'confirmed' || booking.payment_status === 'paid') return respond({ error: 'Reserva não elegível' }, 409, origin)
  const slot = Array.isArray(booking.consultation_slots) ? booking.consultation_slots[0] : booking.consultation_slots
  if (!slot || slot.price_cents <= 0 || slot.currency !== 'brl' || new Date(slot.starts_at) <= new Date()) {
    return respond({ error: 'Valor ou horário inválido' }, 409, origin)
  }
  const accountResp = await fetch('https://api.stripe.com/v1/account', {
    headers: { Authorization: 'Bearer ' + key },
  })
  if (!accountResp.ok || (await accountResp.json()).id !== ACCOUNT) {
    return respond({ error: 'A chave não pertence à Kratelis' }, 503, origin)
  }
  const params = new URLSearchParams({
    mode: 'payment',
    customer_email: booking.client_email,
    client_reference_id: booking.id,
    'line_items[0][price_data][currency]': 'brl',
    'line_items[0][price_data][unit_amount]': String(slot.price_cents),
    'line_items[0][price_data][product_data][name]': 'Consulta de Tarô online — Patrick Fernandez',
    'line_items[0][quantity]': '1',
    'metadata[booking_id]': booking.id,
    'metadata[account]': ACCOUNT,
    success_url: ORIGIN + '/consulente?pagamento=retorno',
    cancel_url: ORIGIN + '/consulente?pagamento=cancelado',
  })
  const stripe = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + key,
      'Content-Type': 'application/x-www-form-urlencoded',
      'Idempotency-Key': 'taro-consulta-teste-' + booking.id,
    },
    body: params,
  })
  if (!stripe.ok) return respond({ error: 'Falha ao abrir checkout' }, 502, origin)
  const checkout = await stripe.json()
  const { error } = await db.from('consultation_bookings').update({
    stripe_checkout_session_id: checkout.id, payment_status: 'pending', amount_cents: slot.price_cents,
  }).eq('id', booking.id).eq('client_user_id', identity.user.id)
  if (error) return respond({ error: 'Falha ao registrar tentativa' }, 500, origin)
  return respond({ url: checkout.url, mode: 'test' }, 200, origin)
})
