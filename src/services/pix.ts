import qrcode from '../vendor/pix/qrcode.mjs'
export type PixType='random'|'phone'|'cpf'
export type PixSettings={key_type:PixType;pix_key:string;recipient_name:string;recipient_city:string}
export function normalizePixKey(type:PixType,value:string):string|null{
 const raw=value.trim(),digits=raw.replace(/\D/g,'')
 if(type==='random')return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw)?raw.toLowerCase():null
 if(type==='phone'){const n=digits.length===10||digits.length===11?'55'+digits:digits;return /^55[1-9][0-9][0-9]{8,9}$/.test(n)?'+'+n:null}
 if(!/^\d{11}$/.test(digits)||/^(\d)\1{10}$/.test(digits))return null
 for(let length=9;length<=10;length++){const sum=digits.slice(0,length).split('').reduce((a,n,i)=>a+Number(n)*(length+1-i),0);if((sum*10%11)%10!==Number(digits[length]))return null}
 return digits
}
export const normalizePixLabel=(v:string,max:number)=>v.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9 .-]/g,'').replace(/\s+/g,' ').trim().slice(0,max).trim()
const tlv=(id:string,v:string)=>id+String(v.length).padStart(2,'0')+v
export function crc16(v:string){let crc=0xffff;for(const c of v){crc^=c.charCodeAt(0)<<8;for(let i=0;i<8;i++)crc=((crc<<1)^((crc&0x8000)?0x1021:0))&0xffff}return crc.toString(16).toUpperCase().padStart(4,'0')}
export function pixPayload(settings:PixSettings){
 const key=normalizePixKey(settings.key_type,settings.pix_key),name=normalizePixLabel(settings.recipient_name,25),city=normalizePixLabel(settings.recipient_city,15)
 if(!key||!name||!city)throw Error('Dados Pix inválidos')
 const body=tlv('00','01')+tlv('26',tlv('00','br.gov.bcb.pix')+tlv('01',key))+tlv('52','0000')+tlv('53','986')+tlv('58','BR')+tlv('59',name)+tlv('60',city)+tlv('62',tlv('05','***'))+'6304'
 return body+crc16(body)
}
export function pixQrCanvas(payload:string){
 const qr=qrcode(0,'M');qr.addData(payload,'Byte');qr.make()
 const n=qr.getModuleCount(),cell=8,quiet=4,canvas=document.createElement('canvas');canvas.width=canvas.height=(n+quiet*2)*cell
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('QR Code indisponível')
 ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#000'
 for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qr.isDark(y,x))ctx.fillRect((x+quiet)*cell,(y+quiet)*cell,cell,cell)
 return canvas
}
export const pixFields='key_type,pix_key,recipient_name,recipient_city'
export function whatsappTarget(value:string){const digits=value.replace(/\D/g,'');const n=digits.length===10||digits.length===11?'55'+digits:digits;return /^[1-9]\d{7,14}$/.test(n)?n:null}
export const whatsappUrl=(target:string,message:string)=>'https://wa.me/'+target+'?text='+encodeURIComponent(message)
