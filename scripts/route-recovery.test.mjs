import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
const read=p=>readFileSync(p,'utf8')
test('lazy route asset failures retry once per route and recover safely if storage is unavailable',async()=>{
 const source=read('src/components/RouteErrorBoundary.tsx')
 const code=source.slice(source.indexOf('const retryKey'),source.indexOf('export class RouteErrorBoundary'))
 const js=ts.transpileModule(code,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText
 const {isRouteAssetError,claimRouteAssetRetry}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'))
 for(const msg of ['Failed to fetch dynamically imported module: /assets/page.js','Importing a module script failed.','Unable to preload CSS','ChunkLoadError'])assert.ok(isRouteAssetError(new Error(msg)))
 assert.equal(isRouteAssetError(new Error('database error')),false)
 const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)}
 assert.equal(claimRouteAssetRetry(storage,'/consulente',1000),true)
 assert.equal(claimRouteAssetRetry(storage,'/consulente',1100),false)
 assert.equal(claimRouteAssetRetry(storage,'/consulente',62000),true)
 assert.equal(claimRouteAssetRetry({getItem(){throw Error('denied')},setItem(){}},'/inicio',100),false)
})
test('navigation always provides a visible fallback and never hides unrevealed public content',()=>{
 const app=read('src/App.tsx'),css=read('src/styles/platform-public.css'),html=read('index.html')
 assert.match(app,/<RouteErrorBoundary routeKey=\{pathname\}>/)
 assert.match(app,/<Suspense fallback=\{<LoadingScreen \/>\}>/)
 assert.match(app,/role="status" aria-live="polite"/)
 assert.match(app,/window.scrollTo/)
 assert.match(app,/<RouteAnchor\/>/)
 assert.match(css,/\.pf-motion-ready \[data-reveal\]\{opacity:1/)
 assert.doesNotMatch(css,/\.pf-motion-ready \[data-reveal\]\{opacity:0/)
 assert.match(html,/Carregando página/)
})
