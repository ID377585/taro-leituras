export type Presence = 'online'|'unstable'|'offline'
export function presence(lastSeen:string|null|undefined, firmware:string|null|undefined, now=Date.now()):Presence {
  if(!lastSeen)return 'offline'
  const age=now-Date.parse(lastSeen)
  if(!Number.isFinite(age)||age< -5000)return 'offline'
  // Only this explicitly supported build uses the faster heartbeat.
  const fast=firmware==='V0.3.6'
  return age>=(fast?25000:120000)?'offline':age>=(fast?15000:75000)?'unstable':'online'
}
export const presenceLabel={online:'ONLINE',unstable:'CONEXÃO INSTÁVEL',offline:'OFFLINE'}
export const presenceClass={online:'live',unstable:'gold',offline:'off'}

export function sensorLabel(state:Presence, ready:boolean|null|undefined, reportedAt:string|null|undefined, now=Date.now()) {
  if(state==='offline')return 'Sem comunicação'
  const age=reportedAt?now-Date.parse(reportedAt):Infinity
  if(!Number.isFinite(age)||age< -5000||age>=25000||typeof ready!=='boolean')return 'Não informado'
  return ready?'Reconhecido':'Não reconhecido'
}
