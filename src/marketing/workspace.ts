import {useEffect,useState,useRef} from 'react'
import {supabase} from '../lib/supabase'
import {themes,type Brand,type Draft,type Theme} from './editorial'

export type Campaign={id:string,name:string,theme:Theme,items:Draft[],archived?:boolean,trash?:boolean}
export type Asset={id:string,name:string,type:string,size:number,digest?:string,folder?:string,tags?:string,trash?:boolean,favorite?:boolean}
export type Workspace={templates?:{name:string,pages:string[],design:Draft["design"],pageStyles:Draft["pageStyles"],slug:string}[],brand:Brand,campaigns:Campaign[],assets:Asset[],presets?:Brand[]}
type Snapshot={payload:Workspace,revision:number,dirty:boolean}
export function uid(){return crypto.randomUUID()}
function read<T>(key:string,fallback:T):T{
  try{return JSON.parse(localStorage.getItem(key)||'null')??fallback}catch{return fallback}
}
function initial(owner:string,name:string):Snapshot{
  const key='taro:studio:1:'+owner
  const brand=read<Brand>(key,{name,service:'Consulta individual de tarô',url:'',theme:'area_love',hour:'12:00',color:'#45305d',goal:0,price:0})
  const legacy=read<Draft[]>(key+':drafts',[])
  const items=Array.isArray(legacy)?legacy.map(d=>({...d,id:uid(),theme:(Object.keys(themes) as Theme[]).find(t=>d.caption?.includes(themes[t]))||brand.theme})):[]
  const campaigns=items.length?[{id:uid(),name:'Recuperados deste navegador',theme:items[0].theme,items}]:[]
  return {revision:0,dirty:!!items.length||!!read(key,null),payload:{brand,campaigns,assets:[]}}
}
export function valid(w:Workspace){
  return !!w?.brand&&Object.prototype.hasOwnProperty.call(themes,w.brand.theme)&&Array.isArray(w.assets)&&Array.isArray(w.campaigns)
    &&w.campaigns.every(c=>c?.id&&Object.prototype.hasOwnProperty.call(themes,c.theme)&&Array.isArray(c.items)&&c.items.every(d=>d?.id&&typeof d.caption==='string'&&Number.isFinite(Date.parse(d.when))))
}
export function useWorkspace(owner:string,name:string){
  const key='taro:studio:2:'+owner
  const [state,set]=useState<Snapshot>(()=>read(key,initial(owner,name)))
  const current=useRef(state)
  const [status,show]=useState('Consultando nuvem…')
  const [conflict,offer]=useState<Snapshot>()
  const [loaded,ready]=useState(false)
  const [localError,warn]=useState(false)
  const lock=useRef(false)
  const online=useRef(false)
  const mounted=useRef(true)
  function commit(next:Snapshot){
    if(!mounted.current)return
    current.current=next
    set(next)
    try{localStorage.setItem(key,JSON.stringify(next));warn(false)}catch{warn(true)}
  }
  function change(fn:(w:Workspace)=>Workspace){
    commit({...current.current,payload:fn(current.current.payload),dirty:true})
    show('Alterações pendentes')
  }
  async function sync(){
    if(lock.current||!mounted.current)return
    lock.current=true
    try{
      const {data,error}=await supabase.from('studio_workspaces').select('revision,payload').eq('owner_id',owner).maybeSingle()
      if(!mounted.current)return
      if(error||data&&!valid(data.payload))throw Error()
      const local=current.current
      if(data&&data.revision!==local.revision){
        if(local.dirty){
          offer({...data,dirty:false});show('Há outra versão na nuvem. Escolha qual manter.');return
        }
        commit({...data,dirty:false})
      }else if(!data&&local.revision)throw Error()
      online.current=true
      offer(undefined)
      if(!current.current.dirty){show(data?'Salvo na nuvem':'Pronto para criar');return}
      const {payload,revision}=current.current
      show('Salvando…')
      const table=supabase.from('studio_workspaces')
      const write=revision?table.update({payload,revision:revision+1}).eq('owner_id',owner).eq('revision',revision)
        :table.insert({owner_id:owner,payload})
      const result=await write.select('revision').maybeSingle()
      if(!mounted.current)return
      if(result.error?.code==='23505'||(!result.error&&!result.data)){show('Versão alterada. Verifique a nuvem.');online.current=false;return}
      if(result.error)throw Error()
      const dirty=payload!==current.current.payload
      commit({...current.current,revision:result.data!.revision,dirty})
      show(dirty?'Alterações pendentes':'Salvo na nuvem')
    }catch{
      online.current=false
      show('Nuvem indisponível. Confira a conexão e o limite de 2 MB para textos.')
    }finally{lock.current=false;if(mounted.current)ready(true)}
  }
  useEffect(()=>{
    mounted.current=true
    void sync()
    const timer=setInterval(()=>{if(!document.hidden)void sync()},60000)
    window.addEventListener('online',sync)
    window.addEventListener('focus',sync)
    return ()=>{mounted.current=false;clearInterval(timer);window.removeEventListener('online',sync);window.removeEventListener('focus',sync)}
  },[owner])
  useEffect(()=>{
    if(!loaded||!state.dirty||conflict||!online.current)return
    const timer=setTimeout(()=>void sync(),1100)
    return ()=>clearTimeout(timer)
  },[state,loaded,conflict])
  function resolve(local:boolean){
    if(!conflict)return
    if(!local){
      try{localStorage.setItem(key+':recovery',JSON.stringify(current.current.payload))}
      catch{show('Exporte uma cópia antes de substituir. Espaço local insuficiente.');return}
    }
    commit(local?{...current.current,revision:conflict.revision}:conflict)
    online.current=true;offer(undefined);show(local?'Alterações pendentes':'Salvo na nuvem')
  }
  return {w:state.payload,loaded,change,status,localError,conflict,resolve,sync,revision:state.revision,
    recover:()=>read<Workspace|null>(key+':recovery',null)}
}
export async function assetFile(owner:string,a:Asset){
  const {data,error}=await supabase.storage.from('studio-assets').download(owner+'/'+a.id)
  if(error||!data)throw Error('Arquivo privado indisponível.')
  return new File([data],a.name,{type:a.type})
}
