export interface VirtualBackground {
  id: string
  name: string
  src: string
  type: 'image' | 'video'
}

export const virtualBackgrounds: VirtualBackground[] = [
  { id: 'ceu-estrelado', name: 'Céu estrelado', src: '/backgrounds/ceu-estrelado.jpg', type: 'image' },
  { id: 'indigo-aesthetic', name: 'Índigo astral', src: '/backgrounds/indigo-aesthetic.jpg', type: 'image' },
  { id: 'video-tarot', name: 'Vídeo tarot', src: '/backgrounds/video-tarot-web.mp4', type: 'video' },
]
