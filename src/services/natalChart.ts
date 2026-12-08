import { Body, Ecliptic, GeoVector, MakeTime, Rotation_ECT_EQD, RotateVector, SiderealTime, Vector } from '../vendor/astronomy/astronomy.js'

export interface BirthDetails {
  time?: string
  country?: string
  state?: string
  city?: string
  utcOffset?: string
  latitude?: string
  longitude?: string
}
export const emptyBirthDetails: BirthDetails = {}
const signs=['Áries','Touro','Gêmeos','Câncer','Leão','Virgem','Libra','Escorpião','Sagitário','Capricórnio','Aquário','Peixes']
const topics=['iniciativa','estabilidade','comunicação','acolhimento','expressão','organização','cooperação','transformação','exploração','responsabilidade','inovação','imaginação']
const bodies: [Body,string,string][]=[
 [Body.Sun,'Sol','identidade'],[Body.Moon,'Lua','emoções'],[Body.Mercury,'Mercúrio','comunicação'],[Body.Venus,'Vênus','valores e vínculos'],[Body.Mars,'Marte','ação'],[Body.Jupiter,'Júpiter','aprendizado'],[Body.Saturn,'Saturno','responsabilidade'],[Body.Uranus,'Urano','mudança'],[Body.Neptune,'Netuno','imaginação'],[Body.Pluto,'Plutão','transformação']
]
export const normalizeLongitude=(n:number)=>((n%360)+360)%360
export function placement(longitude:number) {
 const angle=normalizeLongitude(longitude)
 const signIndex=Math.floor(angle/30)
 const minutes=Math.min(1799,Math.floor((angle%30)*60+1e-9))
 return {longitude:angle,sign:signs[signIndex],degree:Math.floor(minutes/60),minute:minutes%60,theme:topics[signIndex]}
}
export function birthInstant(date:string|null|undefined, details:BirthDetails):Date|null {
 if(!date||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!details.time||!/^([01]\d|2[0-3]):[0-5]\d$/.test(details.time)||!details.utcOffset||!/^([+-])(?:0\d|1[0-4]):[0-5]\d$/.test(details.utcOffset))return null
 if(Number(details.utcOffset.slice(1,3))===14&&details.utcOffset.slice(4)!=='00')return null
 const day=new Date(date+'T00:00:00Z')
 if(!Number.isFinite(day.getTime())||day.toISOString().slice(0,10)!==date||date<'1800-01-01'||date>new Date().toISOString().slice(0,10))return null
 const instant=new Date(date+'T'+details.time+':00'+details.utcOffset)
 return Number.isFinite(instant.getTime())?instant:null
}
function coordinate(input:unknown, min:number,max:number):number|null{
 if(typeof input!=='string'||!input.trim()||!/^[-+]?\d+(?:[.,]\d+)?$/.test(input.trim()))return null
 const n=Number(input.replace(',','.'))
 return Number.isFinite(n)&&n>=min&&n<=max?n:null
}
export function natalChart(date:string|null|undefined, details:BirthDetails){
 const instant=birthInstant(date,details)
 if(!instant)return null
 const planets=bodies.map(([body,name,topic])=>({...placement(Ecliptic(GeoVector(body,instant,true)).elon),name,topic}))
 const lat=coordinate(details.latitude,-89.99,89.99),lon=coordinate(details.longitude,-180,180)
 let ascendant:ReturnType<typeof placement>|null=null
 let midheaven:ReturnType<typeof placement>|null=null
 if(lat!==null&&lon!==null){
   const rad=Math.PI/180, t=MakeTime(instant), lst=(SiderealTime(instant)*15+lon)*rad, phi=lat*rad
   const rot=Rotation_ECT_EQD(t)
   const a=RotateVector(rot,new Vector(1,0,0,t)),b=RotateVector(rot,new Vector(0,1,0,t))
   const dot=(v:Vector, x:number,y:number,z:number)=>v.x*x+v.y*y+v.z*z
   const zx=Math.cos(phi)*Math.cos(lst),zy=Math.cos(phi)*Math.sin(lst),zz=Math.sin(phi)
   const ax=dot(a,zx,zy,zz),bx=dot(b,zx,zy,zz)
   if(Math.hypot(ax,bx)>1e-10){
     let angle=Math.atan2(-ax,bx)
     const east=dot(a,-Math.sin(lst),Math.cos(lst),0)*Math.cos(angle)+dot(b,-Math.sin(lst),Math.cos(lst),0)*Math.sin(angle)
     if(Math.abs(east)>1e-10){if(east<0)angle+=Math.PI;ascendant=placement(angle/rad)}
   }
   const am=dot(a,-Math.sin(lst),Math.cos(lst),0),bm=dot(b,-Math.sin(lst),Math.cos(lst),0)
   if(Math.hypot(am,bm)>1e-10){
     let angle=Math.atan2(-am,bm)
     if(dot(a,Math.cos(lst),Math.sin(lst),0)*Math.cos(angle)+dot(b,Math.cos(lst),Math.sin(lst),0)*Math.sin(angle)<0)angle+=Math.PI
     midheaven=placement(angle/rad)
   }
 }
 const houses=ascendant?Array.from({length:12},(_,i)=>({number:i+1,...placement(ascendant!.longitude+30*i)})):[]
 const aspects:{first:string;second:string;name:string;orb:number}[]=[]
 const kinds:[number,string][]=[[0,'Conjunção'],[60,'Sextil'],[90,'Quadratura'],[120,'Trígono'],[180,'Oposição']]
 for(let i=0;i<planets.length;i++)for(let j=i+1;j<planets.length;j++){
   const raw=Math.abs(planets[i].longitude-planets[j].longitude),dist=Math.min(raw,360-raw)
   for(const [target,name] of kinds)if(Math.abs(dist-target)<=6)aspects.push({first:planets[i].name,second:planets[j].name,name,orb:Math.abs(dist-target)})
 }
 return {instant,planets,ascendant,midheaven,houses,aspects}
}
