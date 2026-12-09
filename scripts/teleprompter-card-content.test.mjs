import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
const source=readFileSync('src/services/readingText.ts','utf8')
const lib=await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64'))
const card={name:'O Mago',arcana:'maior',light_short:'LUZ CURTA',light_long:'LUZ LONGA {{nome}}',shadow_short:'SOMBRA CURTA',shadow_long:'SOMBRA LONGA',area_career:'CARREIRA',area_love:'AMOR',area_spiritual:'ESPIRITUAL',script_text:'APOIO',keywords:['CRIATIVIDADE'],extra:{reflection_topic:'Vida amorosa'}}
const s={client_name:'Mariana Exemplo',client_sex:'feminino'}
test('teleprompter uses literal arcana title and all nonempty catalog texts without library prompts',()=>{
 const output=lib.cardTeleprompterText(s,card,false)
 assert.equal(output.split('\n\n')[0],'**Mariana, a carta que temos agora é a carta O Mago (Arcano Maior)**')
 for(const value of ['LUZ CURTA','LUZ LONGA Mariana','SOMBRA CURTA','SOMBRA LONGA','CARREIRA','AMOR','ESPIRITUAL','APOIO'])assert.ok(output.includes(value),value)
 for(const [,question] of lib.reflectionTopics)assert.ok(!output.includes(question))
 assert.doesNotMatch(output,/Posição|Reflexão complementar|Guia de diálogo|Palavras-chave|CRIATIVIDADE|Significados simbólicos cadastrados/)
 assert.match(output,/O lado positivo desta carta é sobre LUZ CURTA/)
 assert.match(output,/O que indica que LUZ LONGA Mariana/)
 assert.match(output,/O lado desafiador desta carta é que esta carta indica SOMBRA CURTA/)
 assert.match(output,/SOMBRA LONGA/)
 assert.doesNotMatch(output,/Orientação: normal/)
 const reversed=lib.cardTeleprompterText(s,card,true)
 assert.equal(reversed.split('\n\n')[0],'**Mariana, a carta que temos agora é a carta O Mago (Arcano Maior)**')
 assert.match(reversed,/Orientação: invertida/)
 assert.ok(reversed.indexOf('SOMBRA CURTA')<reversed.indexOf('LUZ CURTA'))
 assert.equal(lib.cardTeleprompterText(s,{name:'Ás de Copas',arcana:'menor'},false).split('\n\n')[0],'**Mariana, a carta que temos agora é a carta Ás de Copas (Arcano Menor)**')
})
test('live room escapes catalog HTML, never transmits text to guest, and editor has no reflection dropdown',()=>{
 const host=readFileSync('src/pages/HostRoomPage.tsx','utf8')
 const editor=readFileSync('src/pages/CardsAdminPage.tsx','utf8')
 assert.equal((host.match(/mdBold\(cardTeleprompterText\(/g)||[]).length,3)
 assert.match(host,/escapeHtml\(chunk\)/)
 assert.doesNotMatch(host,/— Posição \{b.position\} —|cardNarration\(/)
 assert.doesNotMatch(editor,/approvedReflection|reflectionTopics|reflection_topic|Biblioteca — reflexão complementar/)
 assert.match(editor,/light_long: sel.light_long/)
 assert.match(editor,/shadow_long: sel.shadow_long/)
 assert.match(editor,/keywords: sel.keywords/)
 assert.match(host,/typeof b.position === 'number' && <p className="tp-next-card">Tirar a Próxima Carta<\/p>/)
 const css=readFileSync('src/theme.css','utf8')
 assert.match(css,/\.tp-scroll p\.tp-next-card\{[^}]*background:#B91C1C;color:#FFFFFF;font-weight:800/)
})
