import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=path=>readFileSync(path,'utf8')
test('withdrawal verifies the record is absent before reporting success and never edits the profile',()=>{
 const source=read('src/components/PlatformTestimonials.tsx')
 const remove=source.slice(source.indexOf(' const remove='),source.indexOf(' return <form'))
 assert.match(remove,/delete\(\)\.eq\('owner_id',ownerId\)\.select\('owner_id'\)/)
 assert.match(remove,/select\('owner_id'\)\.eq\('owner_id',ownerId\)\.maybeSingle\(\)/)
 assert.ok(remove.indexOf('if(checkError||remaining)')<remove.indexOf('Avaliação retirada da página pública'))
 assert.doesNotMatch(remove,/professional_public_profiles|public_tarologist_directory/)
})
test('public reviews revalidate on resume and periodically, discarding stale failures and results',()=>{
 const source=read('src/components/PlatformTestimonials.tsx')
 const publicPart=source.slice(source.indexOf('export function PlatformTestimonials'))
 assert.match(publicPart,/eq\('approved',true\)/)
 for(const event of ['focus','pageshow','visibilitychange','platform-testimonials-changed']){
  assert.ok(publicPart.includes("addEventListener('"+event+"'"))
  assert.ok(publicPart.includes("removeEventListener('"+event+"'"))
 }
 assert.match(publicPart,/setInterval\(.+30000\)/)
 assert.match(publicPart,/clearInterval\(timer\)/)
 assert.match(publicPart,/current!==request/)
 assert.match(publicPart,/setReviews\(\[\]\);setFailed\(true\)/)
})
test('profile and testimonial authorizations are clearly separate',()=>{
 const profile=read('src/components/ProfessionalProfileForm.tsx')
 const directory=read('src/components/ProfessionalDirectory.tsx')
 const reviews=read('src/components/PlatformTestimonials.tsx')
 assert.match(profile,/independente do depoimento/)
 assert.match(directory,/Perfil profissional<\/span>/)
 assert.match(reviews,/Seu depoimento é independente do perfil/)
})
