import type {Brand,Card,Draft} from './editorial'
import type {ScheduledPost} from '../types'
import {compose,warning,retime,shift} from './editorial'

export const tones=['Acolhedor','Direto','Educativo','Contemplativo']
export function personalize(text:string,b:Brand){
  const start:Record<string,string>={
    Acolhedor:'Respire um pouco. Não há pressa para responder.',
    Direto:'Escolha uma ação possível para hoje.',
    Educativo:'Experimente este exercício de leitura simbólica.',
    Contemplativo:'Antes de ler, observe o que a imagem desperta em você.'
  }
  return [b.audience?.trim(),start[b.tone||''],text].filter(Boolean).join('\n\n')
}
const key=(v:string)=>v.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'')
export function prepare(input:Draft[],cards:Card[],brand:Brand,history:Draft[],posts:ScheduledPost[],allocate:()=>string){
  const chosen:Draft[]=[]
  const known=new Set([...history.map(x=>key(x.title)),...posts.map(x=>key(x.title.split(' · ')[0]))])
  for(const original of input){
    const date=original.when.slice(0,10), span=brand.cooldown??7
    const recent=new Set([...history,...chosen].filter(h=>h.when.slice(0,10)>=shift(date,-span)&&h.when.slice(0,10)<=shift(date,span)).map(h=>h.slug))
    let candidate=original
    if(recent.has(original.slug)||known.has(key(original.title))){
      const alternatives=cards.filter(c=>!recent.has(c.slug))
      const prefix=['O que muda ao olhar para ','Uma pausa para entender ','Um exercício com ','O que você percebe em ']
      let found=false
      for(let i=0;i<alternatives.length*prefix.length;i++){
        const c=alternatives[i%alternatives.length]
        const title=prefix[Math.floor(i/alternatives.length)]+c.name+'?'
        if(known.has(key(title)))continue
        const variant=compose(brand,c,date,original.network,i,original.goal)
        candidate={...variant,title,caption:variant.caption.replace(variant.title,title),script:variant.script.replace(variant.title,title)}
        found=true;break
      }
      if(!found)continue
    }
    const d=retime({...candidate,id:allocate()},original.when)
    const intro=personalize(d.caption,brand)
    d.caption=intro
    if(brand.tone)d.script=personalize(d.script,brand)
    known.add(key(d.title));chosen.push(d)
  }
  return chosen
}
export function audit(d:Draft,history:Draft[],posts:ScheduledPost[],slots:number|null){
  const issues:string[]=[]
  if(!d.title.trim()||!d.caption.trim()||!d.script.trim())issues.push('Complete capa, legenda e roteiro.')
  for(const text of [d.caption,d.title,d.script,...(d.pages||[])]){
    const err=warning(text)
    if(err&&!issues.includes(err))issues.push(err)
  }
  if(d.network==='tiktok'&&d.caption.length>2000)issues.push('Reduza a legenda para até 2.000 caracteres.')
  if(history.some(x=>x.id!==d.id&&(key(x.title)===key(d.title)||key(x.caption)===key(d.caption)))||
    posts.some(p=>key(p.title.split(' · ')[0])===key(d.title)||key(p.caption)===key(d.caption)))issues.push('Título ou legenda já usados. Experimente outra abertura.')
  if(posts.some(p=>p.networks.includes(d.network)&&['scheduled','publishing'].includes(p.status)&&Math.abs(Date.parse(p.scheduled_at)-Date.parse(d.when))<60000))issues.push('Há um horário em conflito nesta rede.')
  if(d.goal==='Agendar'&&slots===0)issues.push('Agenda sem vagas na próxima semana. Prefira uma reflexão educativa.')
  if(Date.parse(d.when)<=Date.now())issues.push('Atualize a data vencida.')
  if(d.caption.match(/\b[\w.+-]+@[\w.-]+\.\w+\b/))issues.push('Confira se o e-mail na legenda deve ser público.')
  if(d.pages?.some(x=>x.length>160))issues.push('Encurte páginas acima de 160 caracteres.')
  return issues
}
export type Row={channel:string,piece:string,hits:number,requests:number,paid:number,refunds:number,canceled:number,gross:number}
export type Report={since:string,until:string,previous:number,slots:number,rows:Row[]}
export function total(rows:Row[]){
  const out={hits:0,requests:0,paid:0,refunds:0,canceled:0,gross:0}
  for(const r of rows)for(const k of Object.keys(out) as (keyof typeof out)[])out[k]+=Number(r[k])||0
  return out
}
export function guidance(report:Report,b:Brand){
  const t=total(report.rows)
  const remaining=Math.max(0,Math.round(b.goal*100)-t.gross)
  const count=b.price>0?Math.ceil(remaining/Math.max(1,Math.round(b.price*100))):null
  const tips:string[]=[]
  if(!report.slots)tips.push('Sem horários livres nos próximos sete dias. Abra novas vagas ou priorize conteúdos educativos.')
  else if(count&&count>report.slots)tips.push('A meta exige mais consultas do que as vagas da próxima semana. Revise a capacidade do restante do mês.')
  else tips.push('Há '+report.slots+' horários livres na próxima semana. Inclua o link de reservas na próxima campanha.')
  if(t.hits&&!t.requests)tips.push('Houve acessos sem pedidos. Confira se preço, duração e horários estão claros no destino.')
  if(t.requests&&!t.paid)tips.push('Há pedidos sem pagamento confirmado. Confira a situação na agenda antes de divulgar mais vagas.')
  const best=report.rows.filter(r=>r.gross>0&&r.channel!=='direto').sort((a,b)=>b.gross-a.gross)[0]
  if(best)tips.push('A peça com maior receita atribuída veio de '+best.channel+'. Teste outra pergunta sobre o mesmo tema.')
  return {remaining,count,tips}
}
