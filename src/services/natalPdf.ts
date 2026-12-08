import type jsPDF from 'jspdf'
import type { PdfFlow } from './report'
import type { SessionRow } from '../types'
import { natalChart, type BirthDetails } from './natalChart'

export function appendNatalPdf(doc:jsPDF,s:SessionRow,flow:PdfFlow){
 const pageW=doc.internal.pageSize.getWidth()
 const line=(value:string,bold=false,size=10.5)=>flow.paragraph(value,bold,size)
 flow.heading('03  /  Mapa astral do consulente',27)
 line(s.client_name,true,12)
 line('Zodíaco tropical, posições geocêntricas. Interpretação simbólica da tradição astrológica, sem valor científico ou preditivo.')
 const d:BirthDetails=s.client_birth_details??{}
 const date=s.client_birth_date
 line('Nascimento: '+(date?date.split('-').reverse().join('/'):'não informado')+(d.time?' às '+d.time:'')+(d.utcOffset?' (UTC'+d.utcOffset+')':''))
 line('Local: '+([d.city,d.state,d.country].filter(Boolean).join(' / ')||'não informado'))
 let chart:ReturnType<typeof natalChart>=null
 try{chart=natalChart(date,d)}catch{line('Não foi possível calcular as posições com os dados fornecidos. Confira os dados e exporte novamente.');return}
 if(!chart){line('Mapa não calculado: complete a data, a hora e o fuso UTC vigente no nascimento no histórico da consulta. Nenhuma posição foi presumida.');return}
 if(chart.ascendant)line('Ascendente: '+format(chart.ascendant),true)
 else line('Ascendente e casas: não calculados. Informe latitude e longitude válidas do local de nascimento.')
 if(chart.midheaven)line('Meio do Céu: '+format(chart.midheaven),true)
 flow.y+=3
 flow.ensure(100)
 // Diagrama tropical orientado com 0 graus de Áries à esquerda.
 const cx=57,cy=flow.y+47,R=37,rad=Math.PI/180
 const point=(angle:number,r:number)=>[cx-r*Math.cos(angle*rad),cy+r*Math.sin(angle*rad)] as const
 doc.setFillColor(246,247,252);doc.circle(cx,cy,R,'F')
 doc.setDrawColor(200,169,107);doc.setLineWidth(.45);doc.circle(cx,cy,R+1.5)
 doc.setDrawColor(31,63,174);doc.setLineWidth(.35);doc.circle(cx,cy,R);doc.circle(cx,cy,R-9)
 doc.setFont('helvetica','normal');doc.setFontSize(7.5);doc.setTextColor(31,63,174)
 const short=['Ari','Tou','Gem','Can','Leo','Vir','Lib','Esc','Sag','Cap','Aqu','Pei']
 for(let i=0;i<12;i++){
   const [x1,y1]=point(i*30,R-9),[x2,y2]=point(i*30,R)
   doc.line(x1,y1,x2,y2)
   const [tx,ty]=point(i*30+15,R-4.5);doc.text(short[i],tx,ty+1,{align:'center'})
 }
 if(chart.ascendant){
   doc.setDrawColor(200,169,107);doc.setLineWidth(.2)
   for(const h of chart.houses){const [x,y0]=point(h.longitude,R-9);doc.line(cx,cy,x,y0)}
 }
 chart.planets.forEach((p,i)=>{
   const [x,y0]=point(p.longitude,8+i*2.0)
   doc.setFillColor(31,63,174);doc.circle(x,y0,1.1,'F');doc.setFontSize(7);doc.setTextColor(15,15,18);doc.text(String(i+1),x+1.5,y0)
 })
 // Compact adjacent legend retains every placement and its symbolic theme.
 const legendX=100, legendW=pageW-18-legendX
 doc.setFillColor(15,15,18);doc.roundedRect(legendX,flow.y-3,legendW,8,1,1,'F')
 doc.setFont('helvetica','bold');doc.setFontSize(9);doc.setTextColor(255,255,255)
 doc.text('POSIÇÕES PLANETÁRIAS',legendX+3,flow.y+2)
 let ly=flow.y+10
 chart.planets.forEach((p,i)=>{
   doc.setFont('helvetica','normal');doc.setFontSize(8)
   const detail=doc.splitTextToSize(p.topic+' / '+p.theme+'.',legendW-7) as string[]
   const height=Math.max(7.5,4+detail.length*3.1)
   if(i%2===0){doc.setFillColor(246,247,252);doc.rect(legendX,ly-3,legendW,height,'F')}
   doc.setFont('helvetica','bold');doc.setFontSize(8.5);doc.setTextColor(31,63,174)
   doc.text((i+1)+'. '+p.name+': '+format(p),legendX+3,ly)
   doc.setFont('helvetica','normal');doc.setFontSize(8);doc.setTextColor(24,24,30)
   detail.forEach((t,j)=>doc.text(t,legendX+3,ly+3.1*(j+1)))
   ly+=height
 })
 doc.setFont('helvetica','normal');doc.setFontSize(8);doc.setTextColor(31,63,174)
 doc.text('Roda zodiacal · zodíaco tropical',cx,cy+R+6,{align:'center'})
 flow.y=Math.max(cy+R+12,ly+3)

 if(chart.houses.length){
   flow.y+=3;flow.ensure(52);line('CASAS ASTROLÓGICAS — SISTEMA DE CASAS IGUAIS',true,11)
   const w=(pageW-36-4)/2
   for(let i=0;i<chart.houses.length;i+=2){
     flow.ensure(7)
     const y=flow.y
     chart.houses.slice(i,i+2).forEach((h,j)=>{
       const x=18+j*(w+4)
       doc.setFillColor(246,247,252);doc.rect(x,y-3,w,6,'F')
       doc.setTextColor(31,63,174);doc.setFont('helvetica','bold');doc.setFontSize(8.5)
       doc.text('Casa '+h.number,x+2,y+1)
       doc.setTextColor(24,24,30);doc.setFont('helvetica','normal')
       doc.text(format(h),x+24,y+1)
     })
     flow.y+=6.5
   }
 }
 if(chart.aspects.length){
   flow.y+=3;flow.ensure(19);line('ASPECTOS PRINCIPAIS (orbe máximo de 6°)',true,11)
   chart.aspects.forEach(a=>line(a.first+' — '+a.name+' — '+a.second+' (orbe '+a.orb.toFixed(1).replace('.',',')+'°)',false,9.5))
 }
 flow.y+=3;line('Cálculos: Astronomy Engine v2.1.19 (MIT). O resultado depende da exatidão dos dados informados.')
}
function format(p:{sign:string;degree:number;minute:number}){return p.sign+' '+p.degree+'° '+String(p.minute).padStart(2,'0')+"'"}
