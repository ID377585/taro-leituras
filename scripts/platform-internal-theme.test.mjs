import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read=p=>readFileSync(p,'utf8')
test('internal theme reuses the actual public palette and excludes the independent domain',()=>{
 const pub=read('src/styles/platform-public.css')
 const css=read('src/styles/platform-internal.css')
 for(const name of ['green','green-deep','green-night','mint','ink','muted','surface','paper','sand','line','accent']){
  const token=pub.match(new RegExp('--pf-'+name+':(#[a-fA-F0-9]+)'))
  assert.ok(token)
  assert.ok(css.includes('--pf-'+name+':'+token[1]))
 }
 const app=read('src/App.tsx')
 assert.match(app,/tarologofernandez\.com/)
 assert.match(app,/platformHost && !publicRoute/)
 assert.match(app,/import '\.\/styles\/platform-internal.css'/)
})
test('internal theme keeps status colors, focus, reduced motion and video controls',()=>{
 const css=read('src/styles/platform-internal.css')
 assert.match(css,/prefers-reduced-motion:reduce/)
 assert.match(css,/animation-duration:1ms!important/)
 assert.match(css,/:focus-visible/)
 assert.match(css,/\.video-stage/)
 assert.match(css,/\.tp-overlay/)
 assert.match(css,/\.btn:not\(\.gold\):not\(\.ghost\):not\(\.danger\)/)
})
