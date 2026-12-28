import type {ScheduledPost} from '../types'

export const simplify=(value:string)=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim()
export function addTags(previous:string,more:string){
  const seen=new Set<string>()
  return (previous+','+more).split(',').map(s=>s.trim()).filter(t=>{
    const k=simplify(t)
    if(!k||seen.has(k))return false
    seen.add(k)
    return true
  }).join(', ')
}

export function contrast(color:string,back:string){
  function luminance(hex:string){
    const channels=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255)
    return channels.reduce((sum,c,i)=>sum+[.2126,.7152,.0722][i]*(c<=.04045?c/12.92:((c+.055)/1.055)**2.4),0)
  }
  const x=luminance(color),y=luminance(back)
  return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)
}

// Keep exports local. No client details, attachments, captions or tracking parameters.
export function calendarFile(rows:ScheduledPost[],labels:Record<string,{txt:string}>,now=new Date()){
  const date=(d:Date)=>d.toISOString().slice(0,19).replace(/[-:]/g,'')+'Z'
  const escape=(s:string)=>s.replace(/\\/g,'\\\\').replace(/\r\n?|\n/g,'\\n').replace(/[,;]/g,'\\$&')
  const enc=new TextEncoder()
  const fold=(line:string)=>{
    let out='',bytes=0
    for(const c of line){
      const n=enc.encode(c).length
      if(bytes+n>75){out+='\r\n ';bytes=1}
      out+=c;bytes+=n
    }
    return out
  }
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Taro Leituras//Editorial//PT']
  for(const p of rows){
    const start=new Date(p.scheduled_at)
    if(!Number.isFinite(start.getTime()))continue
    const status=p.id.startsWith('metricool:')?'Externo':labels[p.status]?.txt||p.status
    const summary=[status,p.networks.join(' / '),p.title||'Publicação'].join(' · ')
    lines.push('BEGIN:VEVENT','UID:'+encodeURIComponent(p.id)+'@taro-leituras.vercel.app',
      'DTSTAMP:'+date(now),'DTSTART:'+date(start),'SUMMARY:'+escape(summary),
      'TRANSP:TRANSPARENT','CLASS:PRIVATE','END:VEVENT')
  }
  return [...lines,'END:VCALENDAR',''].map(fold).join('\r\n')
}
