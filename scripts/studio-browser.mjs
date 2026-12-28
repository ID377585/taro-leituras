// Run with Playwright installed separately. No live credentials or requests.
import {chromium,webkit,devices} from 'playwright'
import {build} from 'esbuild'
import {readFileSync} from 'node:fs'
import {readdirSync} from 'node:fs'
import assert from 'node:assert/strict'
const cards=readdirSync('public/cards').filter(x=>x.endsWith('.webp')).map(x=>({slug:x.slice(0,-5),name:x.slice(0,-5),light_short:'Espaço para pensar'}))
const mock=`
   export const SUPABASE_URL='https://qa.invalid'
   const mock={select(){return mock},eq(){return mock},order(){return mock},gte(){return mock},lt(){return mock},maybeSingle(){return Promise.resolve({data:null})},then(fn){return Promise.resolve({data:${JSON.stringify(cards)},count:0}).then(fn)}}
   export const supabase={auth:{getSession:async()=>({data:{session:{access_token:'offline'}}})},from(){return mock},rpc:async(name)=>({data:name==='studio_ai_budget'?5:name==='studio_meter'?{period:'2030-01-01',remaining:5,bytes:1024,voice:0,ai:2,ai_limit:10,voice_limit:null,storage_mb:15,admin:false}:{rows:[],slots:2,since:'2030-01-01',until:'2030-01-03',previous:0}})}
   `
const result=await build({stdin:{contents:`
     import React,{useState} from 'react'
     import {createRoot} from 'react-dom/client'
     import Calendar from './src/components/SocialCalendar'
     import Studio from './src/marketing/Studio'
     import './src/theme.css'
     function Test(){
       const [w,change]=useState({brand:{name:'QA',theme:'area_love',hour:'12:00',color:'#45305d',url:'https://qa.invalid',qr:true,goal:0,price:0,service:'Leitura'},assets:[{name:'Voz de teste',type:'audio/wav',size:100,id:'audio-test'}],campaigns:[]})
       return <Studio owner="test" name="QA" cloud={{w,change,loaded:true,status:'QA',revision:1}} posts={[]} calendar={onDraft=><Calendar posts={[]} campaigns={w.campaigns} onDraft={onDraft} statusLabel={{draft:{txt:'Rascunho'}}}/>} history={null} accounts={null} onReview={(_,file)=>window.review=file.type}/>
     }
     createRoot(document.querySelector('#app')).render(<Test/>)
   `,loader:'jsx',resolveDir:process.cwd()},
 bundle:true,jsx:'automatic',outdir:'qa-dist',write:false,loader:{'.css':'empty'},
 define:{'process.env.NODE_ENV':'"production"'},
 plugins:[{name:'isolate',setup(builder){
  builder.onResolve({filter:/\/lib\/supabase$/},()=>({path:'mock',namespace:'fake'}))
  builder.onLoad({filter:/.*/,namespace:'fake'},()=>({contents:mock}))
 }}]})
const base='https://qa.invalid/'
const css=['src/theme.css','src/styles/platform-internal.css','src/marketing/studio.css'].map(path=>readFileSync(path,'utf8')).join('\n')
const js=result.outputFiles.find(file=>file.path.endsWith('.js')).text
console.log('Built offline fixture',js.length)
 for(const [engine,device] of [[chromium,'Desktop Chrome'],[chromium,'Pixel 7'],[webkit,'iPhone 13']]){
   const browser=await engine.launch(device==='Desktop Chrome'?{args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']}: {})
   try{
     const page=await browser.newPage(devices[device])
     page.setDefaultTimeout(15000)
     const errors=[]
     page.on('pageerror',e=>{console.error(device,e.message);errors.push(e.message)})
     await page.route('**/*',r=>{
       const path=new URL(r.request().url()).pathname
       if(path==='/sandbox.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style><div id="app"></div><script src="/bundle.js"></script>'})
       if(path==='/api/helena'){
         const opts=r.request().postDataJSON()
         const title='Exercício para hoje · '+opts.slug
         return r.fulfill({json:{left:4,piece:{title,script:'Observe sua carta hoje e reflita sobre ela.',caption:'Um pequeno exercício para se conhecer melhor hoje.',pages:[title,...Array.from({length:opts.pages-1},(_,n)=>'Reflita sobre a carta '+n)]}}})
       }
       if(path==='/bundle.js')return r.fulfill({contentType:'text/javascript; charset=utf-8',body:js})
       if(cards.some(x=>path==='/cards/'+x.slug+'.webp'))return r.fulfill({path:'public'+path,contentType:'image/webp'})
       return r.abort()
     })
     await page.goto(base+'sandbox.html')
     console.log(device,(await page.locator('body').innerText()).slice(0,160))
     const button=name=>page.getByRole('button',{name,exact:true})
     await button('Criar plano').click()
     await page.waitForFunction(()=>document.querySelector('canvas')?.width===1080)
     await button('Aprovar rascunho').click()
     await button('Aprovado · voltar à edição').click()
     await button('Editar arte e carrossel').click()
     await button('Criar pelo roteiro').click()
     await button('Duplicar página').click()
     await page.getByLabel('Estilo próprio da página',{exact:false}).check()
     await page.getByLabel('Selo superior').fill('Leitura da semana')
     await page.getByLabel('Numerar páginas').check()
     await button('Cobre').click()
     await page.getByText('Elementos e camadas',{exact:false}).click()
     await button('Adicionar texto').click()
     await page.getByLabel('Texto adicional').fill('Uma pergunta')
     await button('Negrito').click()
     await button('Desfazer').click()
     assert.equal(await button('Negrito').getAttribute('aria-pressed'),'false')
     await button('Refazer').click()
     assert.equal(await button('Negrito').getAttribute('aria-pressed'),'true')
     await page.getByLabel('Faixa de fundo').check()
     await button('Bloquear').click()
     assert.ok(await page.getByLabel('Texto adicional').isDisabled())
     await button('Desbloquear').click()
     await button('Duplicar elemento').click()
     await button('Remover elemento').click()
     await page.getByLabel('Formato',{exact:false}).selectOption('horizontal')
     await page.waitForFunction(()=>document.querySelector('.mk-editor canvas')?.width===1920&&document.querySelector('.mk-editor canvas')?.height===1080)
     await page.getByLabel('Formato',{exact:false}).selectOption('feed')
     await button('Recuar').click()
     assert.equal(await page.getByLabel('Selo superior').inputValue(),'Leitura da semana')
     await button('Avançar').click()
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
     if(device==='Desktop Chrome'){
       await page.getByText('Estúdio de vídeo · vertical',{exact:true}).click()
       await page.getByLabel('Duração do vídeo').selectOption('15')
       await button('Gerar vídeo').click()
       await button('Revisar vídeo').click({timeout:60000})
       await page.waitForFunction(()=>window.review?.startsWith('video/'))
       console.log('PASS video export and review',await page.evaluate(()=>window.review))
     }
     await button('Calendário').click()
     await page.getByText('Repetir um rascunho no calendário').click()
     await page.getByLabel('Intervalo').selectOption('30')
     await page.getByLabel('Conteúdo de origem').selectOption({index:1})
     await page.getByRole('button',{name:/Criar cópias/}).click()
     await page.getByText(/rascunhos adicionados em/).waitFor()
     await button('Lista').click()
     const tomorrow=await page.evaluate(()=>{const t=new Date();t.setDate(t.getDate()+1);return [t.getFullYear(),t.getMonth()+1,t.getDate()].map(x=>(''+x).padStart(2,'0')).join('-')})
     await page.getByLabel('Ir para a data').fill(tomorrow)
     await button('Limpar filtros').click()
     await button('Semana').click()
     if(device==='Desktop Chrome'){
       const [ics]=await Promise.all([page.waitForEvent('download'),button('Exportar agenda (.ics)').click()])
       assert.match(readFileSync(await ics.path(),'utf8'),/BEGIN:VEVENT/)
     }
     await button('Minha marca').click()
     await button('Terracota').click()
     assert.equal(await page.getByLabel('Cor da arte').inputValue(),'#76392d')
     await page.getByText(/Contraste da paleta/).waitFor()
     await page.getByLabel('Nome do modelo').fill('Cobre de teste')
     await button('Salvar modelo visual').click()
     await button('Jardim').click()
     await button('Aplicar modelo').click()
     assert.equal(await page.getByLabel('Cor da arte').inputValue(),'#76392d')
     await button('Biblioteca').click()
     await page.getByLabel('Ordenar arquivos').selectOption('size')
     await button('Selecionar visíveis').click()
     page.once('dialog',d=>d.accept('Áries, aries, Lua'))
     await button('Adicionar etiquetas').click()
     await page.getByText('Áries, Lua',{exact:true}).waitFor()
     await button('Favoritar seleção').click()
     await page.getByLabel('Buscar',{exact:true}).fill('aries')
     await page.getByText('Voz de teste',{exact:true}).waitFor()
     console.log('PASS calendar, brand, library and undo/redo '+device)
     await button('Resultados').click()
     await page.getByText('Funil das peças identificadas').waitFor()
     await button('Consumo').click()
     await page.getByText('Tentativas de IA',{exact:true}).waitFor()
     await button('Helena').click()
     await page.getByLabel('Categoria',{exact:false}).selectOption('Cristais')
     await page.getByLabel('Páginas por peça').selectOption('6')
     page.once('dialog',dialog=>dialog.accept())
     await button('Gerar campanha alternativa').click()
     await button('Revisar campanha gerada').click()
     await page.getByLabel('Campanha em edição').waitFor()
     assert.match(await page.getByLabel('Campanha em edição').evaluate(el=>el.selectedOptions[0].textContent),/Cristais/)
     await button('Editar arte e carrossel').click()
     await page.getByText('Carrossel · 6/10',{exact:true}).waitFor()
     await button('Helena').click()
     console.log('PASS campaign creation (simulated AI) '+device)
     console.log('PASS editor layers, horizontal, monthly recurrence, usage, campaign options',device)
     await page.getByText('Estratégia do mês',{exact:false}).waitFor()
     await button('Gravação').click()
     if(device==='Desktop Chrome'){
       await button('Gravar com câmera').click()
       await page.getByRole('button',{name:/Parar · [1-9]/}).click()
       await button('Baixar tomada').waitFor()
       await button('Verificar tomada neste aparelho').click()
       await page.getByText(/KB · /).first().waitFor()
       console.log('PASS prompter capture with test device')
     }
     await button('Usar somente voz').click()
     await button('Gravar minha voz').waitFor()
     assert.deepEqual(errors,[])
     console.log('PASS',device)
   }finally{await browser.close()}
 }
