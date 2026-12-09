export const socialFields=[['instagram','Instagram'],['facebook','Facebook'],['tiktok','TikTok'],['pinterest','Pinterest'],['youtube','YouTube'],['whatsapp','WhatsApp personalizado']] as const
export type SocialKey=typeof socialFields[number][0]
export type SocialLinks=Partial<Record<SocialKey,string>>
const hosts:Record<SocialKey,string[]>={instagram:['instagram.com'],facebook:['facebook.com','fb.com','fb.me'],tiktok:['tiktok.com'],pinterest:['pinterest.com','pinterest.com.br','pin.it'],youtube:['youtube.com','youtu.be'],whatsapp:['wa.me','whatsapp.com']}
export function socialUrl(key:SocialKey,value:unknown):string|null{
 if(typeof value!=='string'||value.length>1000)return null
 try{const u=new URL(value.trim());if(u.protocol!=='https:'||u.username||u.password||u.port||!hosts[key].some(h=>u.hostname===h||u.hostname.endsWith('.'+h)))return null;return u.href}catch{return null}
}
