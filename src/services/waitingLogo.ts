export const validWaitingLogo=(v:unknown):v is string=>typeof v==='string'&&v.length<=240000&&/^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(v)
