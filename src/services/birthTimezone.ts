import tzlookup from '../vendor/timezone/tz.js'

export function birthTimezone(date:string,time:string,latitude:string,longitude:string):{zone:string;offset:string;reason:string}{
 const blank={zone:'',offset:'',reason:'Informe a data e o local de nascimento.'}
 if(!date||!latitude.trim()||!longitude.trim()||!/^\d{4}-\d{2}-\d{2}$/.test(date))return blank
 const lat=Number(latitude),lon=Number(longitude)
 if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)return blank
 let zone=''
 try{
  zone=tzlookup(lat,lon)
  const base=new Date(date+'T00:00:00Z')
  if(!Number.isFinite(base.getTime())||base.toISOString().slice(0,10)!==date)return blank
  const formatter=new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})
  const wall=(ms:number)=>{const p=Object.fromEntries(formatter.formatToParts(ms).map(x=>[x.type,x.value]));return Date.parse(p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+':'+p.second+'Z')}
  const offsets=new Set<number>()
  for(let h=-36;h<=36;h+=3){const instant=base.getTime()+h*3600000;offsets.add((wall(instant)-instant)/60000)}
  const at=(t:string)=>{const local=Date.parse(date+'T'+t+':00Z');return [...offsets].filter(o=>wall(local-o*60000)===local)}
  const candidates=time&&/^([01]\d|2[0-3]):[0-5]\d$/.test(time)?at(time):[...new Set([...at('00:00'),...at('12:00'),...at('23:59')])]
  if(candidates.length!==1)return {zone,offset:'',reason:'Horário de transição ou ambíguo. Confirme manualmente o fuso histórico.'}
  const n=candidates[0]
  if(!Number.isInteger(n)||Math.abs(n)>840)return {zone,offset:'',reason:'Fuso histórico não representável em minutos. Confirme manualmente.'}
  const offset=(n<0?'-':'+')+String(Math.floor(Math.abs(n)/60)).padStart(2,'0')+':'+String(Math.abs(n)%60).padStart(2,'0')
  return {zone,offset,reason:time?'Fuso histórico calculado. Confira se necessário.':'Fuso calculado para a data; confirme o horário de nascimento.'}
 }catch{return {zone,offset:'',reason:'Não foi possível calcular o fuso. Informe manualmente.'}}
}
