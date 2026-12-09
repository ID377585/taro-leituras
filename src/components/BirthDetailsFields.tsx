import {useEffect,useMemo,useRef,useState} from 'react'
import {birthTimezone} from '../services/birthTimezone'
import type { BirthDetails } from '../services/natalChart'
const countries=[['BR','Brasil'],['CL','Chile'],['PE','Peru'],['MX','México'],['ES','Espanha'],['PT','Portugal'],['PY','Paraguay'],['UY','Uruguay'],['AR','Argentina'],['BO','Bolivia'],['US','Estados Unidos'],['CO','Colombia'],['VE','Venezuela'],['FR','França'],['CH','Suíça']] as const
type City={name:string;latitude:string|number;longitude:string|number}
type State={name:string;native?:string;code?:string;cities:City[]}
const dataset='https://cdn.jsdelivr.net/gh/srestre/world-countries-cities-db@ab77d11f438f439e3f7ed2680463cbd1f861ec15/countries/'
const norm=(v:string)=>v.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
const offsets=Array.from({length:105},(_,i)=>{const n=(i-48)*15;return (n<0?'-':'+')+String(Math.floor(Math.abs(n)/60)).padStart(2,'0')+':'+String(Math.abs(n)%60).padStart(2,'0')})
export default function BirthDetailsFields({value,onChange,birthDate=''}:{value:BirthDetails;onChange:(value:BirthDetails)=>void;birthDate?:string}){
 const [states,setStates]=useState<State[]>([])
 const [status,setStatus]=useState('')
 const [manual,setManual]=useState(false)
 const code=countries.find(([id,name])=>norm(name)===norm(value.country??'')||id===value.country)?.[0]
 useEffect(()=>{
   setStates([]);setStatus('');setManual(false)
   if(!code)return
   const controller=new AbortController()
   setStatus('Carregando estados e cidades…')
   void fetch(dataset+code+'.json',{signal:controller.signal,referrerPolicy:'no-referrer',credentials:'omit'}).then(async r=>{
     if(!r.ok)throw Error('dataset')
     const data=await r.json()
     const country=Array.isArray(data)?data[0]:data
     if(country?.iso2!==code||!Array.isArray(country.states))throw Error('invalid country')
     const list=country.states.filter((s:State)=>typeof s.name==='string'&&Array.isArray(s.cities))
     if(!controller.signal.aborted){setStates(list);setStatus(list.length?'':'Lista indisponível. Preencha manualmente.');if(!list.length)setManual(true)}
   }).catch(()=>{if(!controller.signal.aborted){setStatus('Não foi possível carregar a lista. Preencha manualmente.');setManual(true)}})
   return()=>controller.abort()
 },[code])
 const key=[birthDate,value.time,value.country,value.state,value.city,value.latitude,value.longitude].join('|')
 const manualKey=useRef('')
 const previousKey=useRef(key)
 const suggestion=useMemo(()=>birthTimezone(birthDate,value.time??'',value.latitude??'',value.longitude??''),[birthDate,value.time,value.latitude,value.longitude])
 useEffect(()=>{
   const changed=previousKey.current!==key
   previousKey.current=key
   if(manualKey.current===key)return
   if(suggestion.offset&&value.utcOffset!==suggestion.offset)onChange({...value,utcOffset:suggestion.offset})
   else if(changed&&!suggestion.offset&&value.utcOffset)onChange({...value,utcOffset:''})
 },[key,suggestion.offset,value.utcOffset])
 const selected=states.find(s=>[s.name,s.native,s.code].some(n=>n&&norm(n)===norm(value.state??'')))
 const field=(key:keyof BirthDetails,label:string,placeholder:string,type='text')=><label className="field" key={key}>{label}<input type={type} maxLength={120} placeholder={placeholder} value={value[key]??''} onChange={e=>onChange({...value,...(['country','state','city'].includes(key)?{latitude:'',longitude:'',utcOffset:''}:{}),[key]:e.target.value})}/></label>
 return <div className="stack">
   <div className="kicker">Dados para o mapa astral</div>
   <p className="muted">Escolha o local de nascimento. O fuso histórico é calculado pelas coordenadas, data e horário de nascimento, incluindo horário de verão; confira e ajuste se necessário.</p>
   {field('time','Hora local de nascimento','','time')}
     <label className="field">País<select value={code??''} onChange={e=>{const name=countries.find(x=>x[0]===e.target.value)?.[1]??'';onChange({...value,country:name,state:'',city:'',latitude:'',longitude:'',utcOffset:''})}}><option value="">Selecione</option>{countries.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
   {status&&<p role="status" className="muted">{status}</p>}
   <label className="field" style={{flexDirection:'row',alignItems:'center'}}><input type="checkbox" style={{width:'auto'}} checked={manual} onChange={e=>setManual(e.target.checked)}/> Preencher local manualmente</label>
   {manual||!code?<div className="grid cols-2">{!code&&field('country','País (manual)','País')}{field('state','Estado / região','Estado')}{field('city','Cidade','Cidade')}</div>:<div className="grid cols-2">
     <label className="field">Estado / região<select value={selected?.name??value.state??''} disabled={!states.length} onChange={e=>onChange({...value,state:e.target.value,city:'',latitude:'',longitude:'',utcOffset:''})}><option value="">Selecione</option>{value.state&&!selected&&<option value={value.state}>{value.state} (cadastro anterior)</option>}{states.map(s=><option key={s.name} value={s.name}>{s.native||s.name}</option>)}</select></label>
     <label className="field">Cidade<select value={value.city??''} disabled={!selected} onChange={e=>{const city=selected?.cities.find(c=>c.name===e.target.value);const lat=Number(city?.latitude),lon=Number(city?.longitude);const valid=city&&city.latitude!==''&&city.longitude!==''&&Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180;onChange({...value,city:e.target.value,latitude:valid?String(lat):'',longitude:valid?String(lon):'',utcOffset:''})}}><option value="">Selecione</option>{value.city&&!selected?.cities.some(c=>c.name===value.city)&&<option value={value.city}>{value.city} (cadastro anterior)</option>}{[...new Map((selected?.cities??[]).map(c=>[c.name,c])).values()].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')).map(c=><option key={c.name} value={c.name}>{c.name}</option>)}</select></label>
   </div>}
   <label className="field">Fuso UTC no nascimento<select value={value.utcOffset??''} onChange={e=>{manualKey.current=key;onChange({...value,utcOffset:e.target.value})}}><option value="">Confirme o fuso</option>{value.utcOffset&&!offsets.includes(value.utcOffset)&&<option value={value.utcOffset}>{value.utcOffset}</option>}{offsets.map(o=><option key={o} value={o}>UTC{o}</option>)}</select></label>
   <small className="muted">{suggestion.zone&&suggestion.zone+' · '}{suggestion.reason}{suggestion.offset&&value.utcOffset!==suggestion.offset&&<button type="button" className="btn ghost sm" onClick={()=>{manualKey.current='';onChange({...value,utcOffset:suggestion.offset})}}>Usar fuso calculado ({suggestion.offset})</button>}</small>
   <div className="grid cols-2">{field('latitude','Latitude (graus decimais)','-23.55')}{field('longitude','Longitude (graus decimais)','-46.63')}</div>
   <small className="muted">Fonte: <a href="https://github.com/srestre/world-countries-cities-db" target="_blank" rel="noreferrer">World Countries, States & Cities Database</a> (ODbL; dr5hn e colaboradores). As coordenadas representam a cidade; podem ser corrigidas manualmente.</small>
 </div>
}
