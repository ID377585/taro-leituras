import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import ts from 'typescript'
const load=async(path,replace=x=>x)=>import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(replace(readFileSync(path,'utf8')),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText).toString('base64'))
const {birthTimezone}=await load('src/services/birthTimezone.ts',s=>s.replace('../vendor/timezone/tz.js',pathToFileURL(resolve('src/vendor/timezone/tz.js')).href))
const {daysUntilBirthday,birthdayMessage}=await load('src/services/birthdays.ts')
const {socialUrl}=await load('src/services/socialLinks.ts')
test('historical timezone respects Brazilian DST and city coordinates',()=>{
 assert.equal(birthTimezone('1990-11-27','12:00','-23.55','-46.63').offset,'-02:00')
 assert.equal(birthTimezone('2026-12-09','12:00','-23.55','-46.63').offset,'-03:00')
 assert.equal(birthTimezone('2026-07-01','12:00','40.71','-74.00').offset,'-04:00')
 assert.equal(birthTimezone('2026-01-01','12:00','40.71','-74.00').offset,'-05:00')
 assert.equal(birthTimezone('2026-11-01','01:30','40.71','-74.00').offset,'')
 assert.equal(birthTimezone('2026-03-08','02:30','40.71','-74.00').offset,'')
 assert.equal(birthTimezone('2026-12-09','','-23.55','-46.63').offset,'-03:00')
 assert.equal(birthTimezone('','','-23.55','-46.63').offset,'')
})
test('birthdays use Sao Paulo day, seven-day window, year boundary and leap day',()=>{
 const now=new Date('2026-12-09T15:00:00Z')
 assert.equal(daysUntilBirthday('1990-12-16',now),7)
 assert.equal(daysUntilBirthday('1990-12-09',now),0)
 assert.equal(daysUntilBirthday('1990-12-17',now),8)
 assert.equal(daysUntilBirthday('1990-01-02',new Date('2026-12-29T15:00:00Z')),4)
 assert.equal(daysUntilBirthday('1992-02-29',new Date('2027-02-28T15:00:00Z')),0)
 assert.equal(daysUntilBirthday('1990-12-09',new Date('2026-12-10T01:00:00Z')),0)
 assert.equal(daysUntilBirthday('1990-02-30',now),null)
 assert.match(birthdayMessage('Maria Silva','Patrick Fernandez'),/Feliz aniversário, Maria!/)
 assert.match(birthdayMessage('Maria Silva','Patrick Fernandez'),/Patrick Fernandez/)
})
test('social links allow only the intended HTTPS domains',()=>{
 assert.equal(socialUrl('instagram','https://www.instagram.com/exemplo/'),'https://www.instagram.com/exemplo/')
 assert.equal(socialUrl('whatsapp','https://wa.me/5511999999999?text=Ol%C3%A1'),'https://wa.me/5511999999999?text=Ol%C3%A1')
 for(const url of ['javascript:alert(1)','https://instagram.com.evil.test','https://instagram.com@evil.test','http://instagram.com/a','https://user:pass@instagram.com/'])assert.equal(socialUrl('instagram',url),null)
})
test('guest drawer and birthday UI are connected',()=>{
 const read=p=>readFileSync(p,'utf8')
 assert.match(read('src/pages/GuestRoomPage.tsx'),/<GuestCardDrawer/)
 assert.doesNotMatch(read('src/pages/GuestRoomPage.tsx'),/className="guest-card-reveals"/)
 assert.match(read('src/components/GuestCardDrawer.tsx'),/3250/)
 assert.match(read('src/components/GuestCardDrawer.tsx'),/seen.current/)
 assert.match(read('src/pages/ClientsPage.tsx'),/days<=7/)
 assert.match(read('src/pages/ClientsPage.tsx'),/days===0&&<button/)
 assert.match(read('src/pages/ClientsPage.tsx'),/Mensagem Copiada!/)
 const fields=read('src/components/BirthDetailsFields.tsx')
 assert.ok(fields.indexOf('Cidade<select')<fields.indexOf('Fuso UTC no nascimento<select'))
 assert.ok(fields.indexOf('Fuso UTC no nascimento<select')<fields.indexOf("field('latitude'"))
})
