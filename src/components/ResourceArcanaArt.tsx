/** Separate, purpose-built illustrations for the public resources deck. */
export const resourceArtwork = [
 'magician.webp','priestess.webp','empress.svg','emperor.svg','hierophant.svg',
 'lovers.svg','chariot.svg','strength.webp','hermit.webp','wheel.webp',
 'justice.webp','hanged.svg','death.svg','temperance.svg','devil.svg',
 'tower.svg','star.svg','moon.svg','sun.svg','judgement.svg',
 'world.svg','fool.svg','ace-cups.svg','ace-pentacles.svg','ace-wands.svg'
] as const
export function ResourceArcanaArt({index}:{index:number}){
 const artwork=resourceArtwork[index%resourceArtwork.length]
 return <img className="pf-resource-art" src={'/branding/platform/resource-art/'+artwork} alt="" aria-hidden="true" decoding="async" draggable={false}/>
}
