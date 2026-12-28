// Run with Playwright installed separately. No live credentials or requests.
import {chromium,webkit,devices} from 'playwright'
import {createServer} from 'vite'
import {readdirSync} from 'node:fs'
import assert from 'node:assert/strict'
const cards=readdirSync('public/cards').filter(x=>x.endsWith('.webp')).map(x=>({slug:x.slice(0,-5),name:x.slice(0,-5),light_short:'Espaço para pensar'}))
const server=await createServer({configFile:false,esbuild:{jsx:'automatic'},server:{host:'127.0.0.1',port:5197},plugins:[{
 name:'test-studio',
 configureServer(app){
  app.middlewares.use('/sandbox.html',(_,res)=>{
    res.setHeader('Content-Type','text/html; charset=utf-8')
    res.end('<meta name="viewport" content="width=device-width,initial-scale=1"/><div id="app"></div><script type="module" src="/fixture.jsx"></script>')
  })
 },
 resolveId(id){
   if(id==='/fixture.jsx')return id
   if(id.endsWith('/lib/supabase'))return '/fake-supabase.js'
 },
 load(id){
   if(id==='/fake-supabase.js')return `
   export const SUPABASE_URL='https://qa.invalid'
   const mock={select(){return mock},eq(){return mock},order(){return mock},gte(){return mock},lt(){return mock},maybeSingle(){return Promise.resolve({data:null})},then(fn){return Promise.resolve({data:${JSON.stringify(cards)},count:0}).then(fn)}}
   export const supabase={from(){return mock},rpc:async()=>({data:{rows:[],slots:2,since:'2030-01-01',until:'2030-01-03',previous:0}})}
   `
   if(id==='/fixture.jsx')return `
     import React,{useState} from 'react'
     import {createRoot} from 'react-dom/client'
     import Studio from '/src/marketing/Studio'
     import '/src/theme.css'
     function Test(){
       const [w,change]=useState({brand:{name:'QA',theme:'area_love',hour:'12:00',color:'#45305d',url:'https://qa.invalid',qr:true,goal:0,price:0,service:'Leitura'},assets:[],campaigns:[]})
       return <Studio owner="test" name="QA" cloud={{w,change,loaded:true,status:'QA',revision:1}} posts={[]} calendar={()=>null} history={null} accounts={null} onReview={(_,file)=>window.review=file.type}/>
     }
     createRoot(document.querySelector('#app')).render(<Test/>)
   `
 }
}]})
try{
 await server.listen()
 const base=server.resolvedUrls.local[0]
 for(const [engine,device] of [[chromium,'Desktop Chrome'],[chromium,'Pixel 7'],[webkit,'iPhone 13']]){
   const browser=await engine.launch()
   try{
     const page=await browser.newPage(devices[device])
     page.setDefaultTimeout(15000)
     const errors=[]
     page.on('pageerror',e=>errors.push(e.message))
     await page.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort())
     await page.goto(base+'sandbox.html')
     const button=name=>page.getByRole('button',{name,exact:true})
     await button('Criar plano').click()
     await page.waitForFunction(()=>document.querySelector('canvas')?.width===1080)
     await button('Editar arte e carrossel').click()
     await button('Criar pelo roteiro').click()
     await button('Duplicar página').click()
     await button('Cobre').click()
     await page.waitForFunction(()=>document.querySelector('canvas')?.height===1350)
     assert.equal(await page.locator('.mk-editor canvas').evaluate(c=>c.getContext('2d').getImageData(5,5,1,1).data[3]),255)
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Overflow '+device)
     if(device==='Desktop Chrome'){
       const [file]=await Promise.all([page.waitForEvent('download'),button('ZIP completo').click()])
       assert.equal(await file.failure(),null)
     }
     await button('← Voltar ao rascunho').click()
     await button('Revisar imagem').click()
     await page.waitForFunction(()=>window.review==='image/jpeg')
     await button('Helena').click()
     await page.getByText('Estratégia do mês',{exact:false}).waitFor()
     await button('Gravação').click()
     await button('Usar somente voz').click()
     await button('Gravar minha voz').waitFor()
     assert.deepEqual(errors,[])
     console.log('PASS',device)
   }finally{await browser.close()}
 }
}finally{await server.close()}
