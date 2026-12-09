import { parsePlanPrice } from '../lib/planPrice'
import StripeCatalogStatus from '../components/StripeCatalogStatus'
import StripeFinanceHealth from '../components/StripeFinanceHealth'
import StripeSandboxPanel from '../components/StripeSandboxPanel'
import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import type { Plan, Profile, Subscription } from '../types'

const money = (cents: number) =>
  (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export default function PlansPage() {
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'admin'
  const [plans, setPlans] = useState<Plan[]>([])
  const [mySubs, setMySubs] = useState<Subscription[]>([])
  const [allSubs, setAllSubs] = useState<Subscription[]>([])
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [msg, setMsg] = useState('')
  const [stripeReady,setStripeReady]=useState(false)
  const [checkoutBusy,setCheckoutBusy]=useState(false)
  const [editPlan, setEditPlan] = useState<Plan | null>(null)
  const [catalogRevision,setCatalogRevision]=useState(0)
  const [saveBusy,setSaveBusy]=useState(false)
  const [saveError,setSaveError]=useState('')
  const [priceInput,setPriceInput]=useState('')
  const parsedPrice=parsePlanPrice(priceInput)

  const load = async () => {
    const { data: p } = await supabase.from('plans').select('*').order('sort')
    setPlans((p as Plan[]) ?? [])
    const { data: mine } = await supabase.from('subscriptions').select('*')
      .eq('profile_id', profile?.id ?? '').order('created_at', { ascending: false })
    setMySubs((mine as Subscription[]) ?? [])
    if (isAdmin) {
      const [{ data: subs }, { data: profs }] = await Promise.all([
        supabase.from('subscriptions').select('*').order('created_at', { ascending: false }),
        supabase.from('profiles').select('*'),
      ])
      setAllSubs((subs as Subscription[]) ?? [])
      setProfiles((profs as Profile[]) ?? [])
    }
  }
  useEffect(() => { if (profile?.id) void load() }, [profile?.id])
  useEffect(()=>{let active=true;setStripeReady(false);if(profile?.active&&profile.role==='tarologist')void supabase.functions.invoke('stripe-plan-payments',{body:{action:'status'}}).then(({data,error})=>{if(active)setStripeReady(!error&&data?.enabled===true)});return()=>{active=false}},[profile?.id,profile?.active,profile?.role])
  const checkout=async(plan:Plan)=>{if(!stripeReady||checkoutBusy||!profile?.active||profile.role!=='tarologist')return;setCheckoutBusy(true);setMsg('');try{const {data,error}=await supabase.functions.invoke('stripe-plan-payments',{body:{action:'checkout',plan_id:plan.id}});if(error||typeof data?.url!=='string')throw Error('checkout');const target=new URL(data.url);if(target.protocol!=='https:'||target.hostname!=='checkout.stripe.com'||target.username||target.password)throw Error('url');window.location.assign(target.href)}catch{setMsg('Não foi possível abrir o pagamento online. Confira se há uma assinatura pendente ou tente novamente.');void load()}finally{setCheckoutBusy(false)}}
  useEffect(()=>{const result=new URLSearchParams(window.location.search).get('checkout');if(result==='retorno')setMsg('Pagamento enviado. A liberação depende da confirmação pelo Stripe; atualize esta página para acompanhar.');else if(result==='cancelado')setMsg('Checkout interrompido. Você pode retomar o pagamento do mesmo plano.')},[])

  const planById = useMemo(() => new Map(plans.map(p => [p.id, p])), [plans])
  const profileById = useMemo(() => new Map(profiles.map(p => [p.id, p])), [profiles])
  const activeSub = mySubs.find(s => s.status === 'active' && (!s.current_period_end || new Date(s.current_period_end) > new Date()))
  const pendingSub = mySubs.find(s => s.status === 'pending')

  const subscribe = async (plan: Plan) => {
    setMsg('')
    const { error } = await supabase.from('subscriptions').insert({
      profile_id: profile!.id, plan_id: plan.id, status: 'pending',
    })
    if (error) { setMsg('Erro ao solicitar assinatura.'); return }
    setMsg(`Solicitação do plano ${plan.name} enviada! Faça o pagamento e aguarde a ativação pelo administrador.`)
    void load()
  }

  const approve = async (sub: Subscription) => {
    const plan = planById.get(sub.plan_id)
    const months = plan?.period_months ?? 1
    const end = new Date()
    end.setMonth(end.getMonth() + months)
    await supabase.from('subscriptions').update({
      status: 'active', started_at: new Date().toISOString(), current_period_end: end.toISOString(),
    }).eq('id', sub.id)
    void load()
  }

  const cancelSub = async (sub: Subscription) => {
    await supabase.from('subscriptions').update({ status: 'canceled' }).eq('id', sub.id)
    void load()
  }

  const savePlan = async () => {
    if (!editPlan || saveBusy) return
    const current=planById.get(editPlan.id)
    if(!current||parsedPrice===null){setSaveError('Informe um valor válido a partir de R$ 1,00, com até duas casas decimais e sem separador de milhares.');return}
    if(parsedPrice!==current.price_cents&&!window.confirm('Confirma alterar o plano '+current.name+' de '+money(current.price_cents)+' para '+money(parsedPrice)+' nos dois catálogos Stripe?'))return
    setSaveBusy(true);setSaveError('')
    try{
      const {data,error}=await supabase.functions.invoke('stripe-plan-catalog',{body:{action:'catalog_save',plan_id:editPlan.id,expected_amount:current.price_cents,price_cents:parsedPrice,description:editPlan.description,active:editPlan.active}})
      if(error||data?.saved!==true)throw Error('catalog')
      setEditPlan(null);setMsg('Plano salvo e catálogos Stripe sincronizados.');setCatalogRevision(v=>v+1)
      await load()
    }catch{setSaveError('Não foi possível sincronizar os dois catálogos Stripe. Confira as permissões e atualize antes de tentar novamente.')}
    finally{setSaveBusy(false)}
  }

  return (
    <div className="stack">
      <section className="card stack">
        <div>
          <div className="kicker">Assinatura</div>
          <h2>Planos de Mensalidade</h2>
          <p className="muted">
            {isAdmin
              ? 'Como proprietário, você tem acesso ilimitado. Gerencie aqui os planos e aprove os pagamentos dos tarólogos.'
              : 'Escolha um plano para usar o sistema completo de leituras. Após o pagamento, o administrador ativa o seu acesso.'}
          </p>
        </div>

        {!isAdmin && activeSub && (
          <div className="alert ok">
            ✓ Plano <strong>{planById.get(activeSub.plan_id)?.name}</strong> ativo
            {activeSub.current_period_end ? ` até ${new Date(activeSub.current_period_end).toLocaleDateString('pt-BR')}` : ''}.
          </div>
        )}
        {!isAdmin && !activeSub && pendingSub && (
          <div className="alert info">
            Sua solicitação do plano <strong>{planById.get(pendingSub.plan_id)?.name}</strong> está aguardando confirmação do pagamento pelo administrador.
          </div>
        )}
        {msg && <div className="alert info">{msg}</div>}

        <div className="grid cols-3">
          {plans.filter(p => p.active || isAdmin).map(p => (
            <div key={p.id} className="card stack" style={{ boxShadow: 'none', textAlign: 'center', opacity: p.active ? 1 : 0.55 }}>
              <div className="kicker">{p.period_months === 1 ? 'Mensal' : `${p.period_months} meses`}</div>
              <h2 style={{ fontSize: 24 }}>{p.name}</h2>
              <div style={{ fontSize: 34, fontFamily: 'var(--font-title)', color: 'var(--teal-800)', fontWeight: 700 }}>
                {money(p.price_cents)}
              </div>
              <p className="muted" style={{ fontSize: 13 }}>{p.description}</p>
              {isAdmin
                ? <button className="btn ghost sm" onClick={() => {setSaveError('');setPriceInput((p.price_cents/100).toFixed(2).replace('.',','));setEditPlan({ ...p })}}>Editar plano</button>
                : <button className="btn gold" disabled={checkoutBusy || Boolean(activeSub) || Boolean(pendingSub)} onClick={() => stripeReady?void checkout(p):void subscribe(p)}>
                    {activeSub ? 'Plano ativo' : pendingSub ? 'Aguardando ativação' : stripeReady?'Pagar com Stripe':'Solicitar assinatura'}
                  </button>}
            </div>
          ))}
        </div>
        {!isAdmin && (
          <p className="muted" style={{ fontSize: 12.5 }}>
            {stripeReady?'Pagamento online via Stripe (Kratelis). A vigência será liberada após a confirmação do pagamento, sem renovação automática.':'Pagamento online em configuração. Por enquanto, solicite a assinatura e combine o pagamento com o administrador (Pix/transferência).'}
          </p>
        )}
      </section>

      {isAdmin && profile?.active && <StripeFinanceHealth />}
      {isAdmin && profile?.active && <StripeCatalogStatus revision={catalogRevision} />}
      {isAdmin && profile?.active && <StripeSandboxPanel plans={plans}/>}

      {isAdmin && (
        <section className="card stack">
          <div>
            <div className="kicker">Admin</div>
            <h2>Assinaturas dos tarólogos</h2>
            <p className="muted">Aprove após confirmar o pagamento. A vigência é calculada pelo período do plano.</p>
          </div>
          <table className="tbl">
            <thead><tr><th>Tarólogo</th><th>Plano</th><th>Status</th><th>Vigência</th><th /></tr></thead>
            <tbody>
              {allSubs.map(sub => (
                <tr key={sub.id}>
                  <td>{profileById.get(sub.profile_id)?.full_name || sub.profile_id.slice(0, 8)}</td>
                  <td>{planById.get(sub.plan_id)?.name || '—'}</td>
                  <td>
                    <span className={`badge ${sub.status === 'active' ? 'live' : sub.status === 'pending' ? 'gold' : 'off'}`}>
                      {sub.status === 'active' ? 'Ativa' : sub.status === 'pending' ? 'Pendente' : sub.status === 'canceled' ? 'Cancelada' : sub.status === 'risk_suspended' ? 'Suspensa por risco financeiro' : 'Expirada'}
                    </span>
                  </td>
                  <td className="muted" style={{ fontSize: 13 }}>
                    {sub.current_period_end ? `até ${new Date(sub.current_period_end).toLocaleDateString('pt-BR')}` : '—'}
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {sub.status === 'pending' && <button className="btn sm" onClick={() => approve(sub)}>✓ Ativar</button>}
                    {(sub.status === 'active' || sub.status === 'risk_suspended') && <button className="btn ghost sm" onClick={() => cancelSub(sub)}>Cancelar</button>}
                  </td>
                </tr>
              ))}
              {allSubs.length === 0 && <tr><td colSpan={5} className="muted">Nenhuma assinatura ainda.</td></tr>}
            </tbody>
          </table>
        </section>
      )}

      {editPlan && (
        <div className="modal-back" onClick={() => {if(!saveBusy)setEditPlan(null)}}>
          <div className="card modal stack" onClick={e => e.stopPropagation()}>
            <h2>Editar plano</h2>
            <p className="muted">O novo preço será sincronizado com os catálogos Live e Sandbox. Pedidos anteriores preservam o valor contratado.</p>
            {saveError&&<div className="alert info" role="alert">{saveError}</div>}
            <label className="field">Nome
              <input value={editPlan.name} readOnly />
            </label>
            <label className="field">Descrição
              <textarea value={editPlan.description} onChange={e => setEditPlan({ ...editPlan, description: e.target.value })} />
            </label>
            <div className="grid cols-2">
              <label className="field">Preço (R$)
                <input type="text" inputMode="decimal" value={priceInput} onChange={e => setPriceInput(e.target.value)} placeholder="120,00" />
                <small className="muted">{parsedPrice===null?'Use um valor como 120,00 (sem separador de milhares).':'Valor a sincronizar: '+money(parsedPrice)}</small>
              </label>
              <label className="field">Período (meses)
                <input type="number" min="1" value={editPlan.period_months} readOnly />
              </label>
            </div>
            <label className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <input type="checkbox" style={{ width: 'auto' }} checked={editPlan.active}
                onChange={e => setEditPlan({ ...editPlan, active: e.target.checked })} />
              Plano ativo (visível para assinatura)
            </label>
            <div style={{ display: 'flex', gap: 10 }}>
              <button className="btn gold" disabled={saveBusy||parsedPrice===null} onClick={savePlan}>{saveBusy?'Sincronizando…':'Salvar e sincronizar'}</button>
              <button className="btn ghost" onClick={() => {if(!saveBusy)setEditPlan(null)}}>Cancelar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
