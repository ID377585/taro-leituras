import type jsPDF from 'jspdf'
import type { SessionRow } from '../types'
import { natalChart, type BirthDetails } from './natalChart'

export function appendNatalPdf(doc:jsPDF,s:SessionRow){
 const pageW=doc.internal.pageSize.getWidth(),pageH=doc.internal.pageSize.getHeight(),margin=18,maxW=pageW-2*margin
 let y=20
 doc.addPage()
 const line=(value:string,bold=false,size=10.5)=>{
   doc.setFont('helvetica',bold?'bold':'normal')
   doc.setFontSize(size)
   doc.setTextColor(bold?23:29,bold?120:43,bold?108:42)
   for(const row of doc.splitTextToSize(value||' ',maxW) as string[]){
     if(y>pageH-19){doc.addPage();y=20}
     doc.text(row,margin,y);y+=size>=14?8:5.2
   }
 }
 line('MAPA ASTRAL DO CONSULENTE',true,14)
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
 y+=4
 // Diagrama tropical orientado com 0 graus de Áries à esquerda.
 const cx=pageW/2,cy=y+48,R=44,rad=Math.PI/180
 const point=(angle:number,r:number)=>[cx-r*Math.cos(angle*rad),cy+r*Math.sin(angle*rad)] as const
 doc.setDrawColor(23,120,108);doc.setLineWidth(.4);doc.circle(cx,cy,R);doc.circle(cx,cy,R-9)
 doc.setFont('helvetica','normal');doc.setFontSize(7.5);doc.setTextColor(23,120,108)
 const short=['Ari','Tou','Gem','Can','Leo','Vir','Lib','Esc','Sag','Cap','Aqu','Pei']
 for(let i=0;i<12;i++){
   const [x1,y1]=point(i*30,R-9),[x2,y2]=point(i*30,R)
   doc.line(x1,y1,x2,y2)
   const [tx,ty]=point(i*30+15,R-4.5);doc.text(short[i],tx,ty+1,{align:'center'})
 }
 if(chart.ascendant){
   doc.setDrawColor(180,150,90);doc.setLineWidth(.2)
   for(const h of chart.houses){const [x,y0]=point(h.longitude,R-9);doc.line(cx,cy,x,y0)}
 }
 chart.planets.forEach((p,i)=>{
   const [x,y0]=point(p.longitude,10+i*2.4)
   doc.setFillColor(23,120,108);doc.circle(x,y0,1.2,'F');doc.setFontSize(7);doc.text(String(i+1),x+1.6,y0)
 })
 y=cy+R+10
 line('POSIÇÕES PLANETÁRIAS',true,12)
 chart.planets.forEach((p,i)=>line((i+1)+'. '+p.name+': '+format(p)+' — '+p.topic+' / '+p.theme+'.'))
 if(chart.houses.length){
   y+=4;line('CASAS ASTROLÓGICAS — SISTEMA DE CASAS IGUAIS',true,12)
   chart.houses.forEach(h=>line('Casa '+h.number+': '+format(h)))
 }
 if(chart.aspects.length){
   y+=4;line('ASPECTOS PRINCIPAIS (orbe máximo de 6°)',true,12)
   chart.aspects.forEach(a=>line(a.first+' — '+a.name+' — '+a.second+' (orbe '+a.orb.toFixed(1).replace('.',',')+'°)'))
 }
 y+=3;line('Cálculos: Astronomy Engine v2.1.19 (MIT). O resultado depende da exatidão dos dados informados.')
}
function format(p:{sign:string;degree:number;minute:number}){return p.sign+' '+p.degree+'° '+String(p.minute).padStart(2,'0')+"'"}
