/** Separate, purpose-built illustrations for the public resources deck. */
export const resourceArtwork = [
 'magician-arcana.webp','priestess-arcana.webp','empress-arcana.webp','emperor-arcana.webp','hierophant-arcana.webp',
 'lovers-arcana.webp','chariot-arcana.webp','strength-arcana.webp','hermit-arcana.webp','wheel-arcana.webp',
 'justice-arcana.webp','hanged-arcana.webp','death-arcana.webp','temperance-arcana.webp','devil-arcana.webp',
 'tower-arcana.webp','star-arcana.webp','moon-arcana.webp','sun-arcana.webp','judgement-arcana.webp',
 'world-arcana.webp','fool-arcana.webp','ace-cups-arcana.webp','ace-pentacles-arcana.webp','ace-wands-arcana.webp'
] as const
export function ResourceArcanaArt({index}:{index:number}){
 const artwork=resourceArtwork[index%resourceArtwork.length]
 return <img className="pf-resource-art" src={'/branding/platform/resource-art/'+artwork} alt="" aria-hidden="true" decoding="async" draggable={false}/>
}
