import {Component, type ErrorInfo, type ReactNode} from 'react'

const retryKey='taro-route-chunk-retry'
const retryWindowMs=60000
export function isRouteAssetError(error:unknown):boolean{
 const message=error instanceof Error?error.message:String(error)
 return /failed to fetch dynamically imported module|importing a module script failed|error loading dynamically imported module|unable to preload css|chunkloaderror|loading chunk .* failed/i.test(message)
}
export function claimRouteAssetRetry(storage:Pick<Storage,'getItem'|'setItem'>,path:string,now:number):boolean{
 try{
  const raw=storage.getItem(retryKey)
  if(raw){
   const previous=JSON.parse(raw) as {path?:string;at?:number}
   if(previous.path===path&&typeof previous.at==='number'&&now-previous.at<retryWindowMs)return false
  }
  storage.setItem(retryKey,JSON.stringify({path,at:now}))
  return true
 }catch{return false}
}

export class RouteErrorBoundary extends Component<{children:ReactNode;routeKey:string},{failed:boolean;recovering:boolean;routeKey:string}>{
 state={failed:false,recovering:false,routeKey:this.props.routeKey}
 static getDerivedStateFromProps(props:{routeKey:string},state:{routeKey:string}){
  return props.routeKey!==state.routeKey?{routeKey:props.routeKey,failed:false,recovering:false}:null
 }
 static getDerivedStateFromError(){return {failed:true,recovering:false}}
 componentDidCatch(error:Error,_info:ErrorInfo){
  // A tab opened before a deployment may reference a removed hashed asset.
  // Reload at most once per route within a minute; never retry other errors automatically.
  if(!isRouteAssetError(error))return
  try{
   if(claimRouteAssetRetry(window.sessionStorage,window.location.pathname,Date.now())){
    this.setState({recovering:true},()=>window.location.reload())
   }
  }catch{/* Storage may be unavailable; keep the manual recovery screen. */}
 }
 render(){
  if(!this.state.failed)return this.props.children
  return <div className="route-error" role="alert">
   <span className="route-loading-symbol" aria-hidden="true">✦</span>
   <h1>{this.state.recovering?'Atualizando a página…':'Não foi possível carregar esta página.'}</h1>
   <p>{this.state.recovering?'Estamos buscando a versão mais recente do Tarô Leituras.':'Verifique sua conexão e tente novamente. Você também pode voltar à página inicial.'}</p>
   <button type="button" onClick={()=>window.location.reload()}>Tentar novamente</button>
   <a href="/inicio">Voltar ao início</a>
  </div>
 }
}
