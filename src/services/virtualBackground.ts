import type {
  InputMap,
  Options,
  Results,
  ResultsListener,
  SelfieSegmentationConfig,
} from '@mediapipe/selfie_segmentation'

export interface VirtualBackgroundHandle {
  stream: MediaStream
  stop: () => void
}

interface SelfieSegmentationInstance {
  close: () => Promise<void>
  initialize: () => Promise<void>
  onResults: (listener: ResultsListener) => void
  send: (inputs: InputMap) => Promise<void>
  setOptions: (options: Options) => void
}

type SelfieSegmentationConstructor = new (config?: SelfieSegmentationConfig) => SelfieSegmentationInstance

declare global {
  interface Window {
    SelfieSegmentation?: SelfieSegmentationConstructor
  }
}

type BackgroundMedia = {
  el: CanvasImageSource
  width: number
  height: number
  stop?: () => void
}

const SELFIE_SCRIPT_SRC = '/mediapipe/selfie_segmentation/selfie_segmentation.js'
let selfieScriptPromise: Promise<SelfieSegmentationConstructor> | null = null

const loadSelfieSegmentation = async () => {
  if (window.SelfieSegmentation) return window.SelfieSegmentation

  selfieScriptPromise ??= new Promise<SelfieSegmentationConstructor>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${SELFIE_SCRIPT_SRC}"]`)
    const script = existing ?? document.createElement('script')
    script.src = SELFIE_SCRIPT_SRC
    script.async = true
    script.crossOrigin = 'anonymous'

    script.addEventListener('load', () => {
      if (window.SelfieSegmentation) resolve(window.SelfieSegmentation)
      else reject(new Error('Script de recorte carregou sem expor SelfieSegmentation'))
    }, { once: true })
    script.addEventListener('error', () => {
      reject(new Error('Script de recorte não carregou'))
    }, { once: true })

    if (!existing) document.head.appendChild(script)
  })

  return selfieScriptPromise
}

const coverImage = (
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource,
  canvasW: number,
  canvasH: number,
  imgW: number,
  imgH: number,
) => {
  const scale = Math.max(canvasW / imgW, canvasH / imgH)
  const w = imgW * scale
  const h = imgH * scale
  ctx.drawImage(img, (canvasW - w) / 2, (canvasH - h) / 2, w, h)
}

const loadImage = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.onload = () => resolve(img)
  img.onerror = () => reject(new Error(`Não foi possível carregar o fundo ${src}`))
  img.src = src
})

const loadVideo = async (src: string): Promise<HTMLVideoElement> => {
  const video = document.createElement('video')
  video.muted = true
  video.loop = true
  video.playsInline = true
  video.preload = 'auto'
  video.crossOrigin = 'anonymous'
  video.src = src
  await waitForVideo(video)
  await video.play().catch(() => {})
  return video
}

const loadBackground = async (src: string, type: 'image' | 'video'): Promise<BackgroundMedia> => {
  if (type === 'video') {
    const video = await loadVideo(src)
    return {
      el: video,
      width: video.videoWidth || 1280,
      height: video.videoHeight || 720,
      stop: () => {
        video.pause()
        video.removeAttribute('src')
      },
    }
  }
  const img = await loadImage(src)
  return { el: img, width: img.naturalWidth, height: img.naturalHeight }
}

const waitForVideo = async (video: HTMLVideoElement) => {
  if (video.readyState >= HTMLMediaElement.HAVE_METADATA && video.videoWidth > 0) return
  await new Promise<void>((resolve, reject) => {
    const done = () => { cleanup(); resolve() }
    const fail = () => { cleanup(); reject(new Error('Vídeo não carregou')) }
    const cleanup = () => {
      video.removeEventListener('loadedmetadata', done)
      video.removeEventListener('error', fail)
    }
    video.addEventListener('loadedmetadata', done, { once: true })
    video.addEventListener('error', fail, { once: true })
  })
}

export async function createVirtualBackgroundStream(
  sourceStream: MediaStream,
  backgroundSrc: string,
  backgroundType: 'image' | 'video' = 'image',
): Promise<VirtualBackgroundHandle> {
  const SelfieSegmentationCtor = await loadSelfieSegmentation()
  const sourceVideo = document.createElement('video')
  sourceVideo.muted = true
  sourceVideo.playsInline = true
  sourceVideo.srcObject = sourceStream
  await sourceVideo.play().catch(() => {})
  await waitForVideo(sourceVideo)

  const background = await loadBackground(backgroundSrc, backgroundType)
  const canvas = document.createElement('canvas')
  canvas.width = sourceVideo.videoWidth || 1280
  canvas.height = sourceVideo.videoHeight || 720
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas indisponível')

  coverImage(ctx, background.el, canvas.width, canvas.height, background.width, background.height)

  const segmentation = new SelfieSegmentationCtor({
    locateFile: (file: string) => `/mediapipe/selfie_segmentation/${file}`,
  })
  segmentation.setOptions({ modelSelection: 1, selfieMode: false })

  let running = true
  let raf = 0
  let busy = false

  segmentation.onResults((results: Results) => {
    if (!running) return
    ctx.save()
    ctx.clearRect(0, 0, canvas.width, canvas.height)

    // Padrão oficial do MediaPipe: máscara primeiro, fundo fora da pessoa,
    // imagem original por cima. Isso evita manter o cômodo inteiro.
    ctx.drawImage(results.segmentationMask, 0, 0, canvas.width, canvas.height)
    ctx.globalCompositeOperation = 'source-out'
    coverImage(ctx, background.el, canvas.width, canvas.height, background.width, background.height)
    ctx.globalCompositeOperation = 'destination-atop'
    ctx.drawImage(results.image, 0, 0, canvas.width, canvas.height)
    ctx.restore()
  })

  await segmentation.initialize()
  const renderedStream = canvas.captureStream(30)
  const outputStream = new MediaStream([
    ...renderedStream.getVideoTracks(),
    ...sourceStream.getAudioTracks(),
  ])

  const frame = async () => {
    if (!running) return
    if (!busy && sourceVideo.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      busy = true
      try {
        await segmentation.send({ image: sourceVideo })
      } catch {
        ctx.save()
        ctx.clearRect(0, 0, canvas.width, canvas.height)
        coverImage(ctx, background.el, canvas.width, canvas.height, background.width, background.height)
        ctx.restore()
      } finally {
        busy = false
      }
    }
    raf = requestAnimationFrame(frame)
  }
  raf = requestAnimationFrame(frame)

  return {
    stream: outputStream,
    stop: () => {
      running = false
      cancelAnimationFrame(raf)
      renderedStream.getTracks().forEach(t => t.stop())
      sourceVideo.pause()
      sourceVideo.srcObject = null
      background.stop?.()
      void segmentation.close()
    },
  }
}

// Reuse the local video model. Keep the original photo intact.
export async function portraitCutout(photo:File):Promise<File>{
  const Model=await loadSelfieSegmentation()
  const segmentation=new Model({locateFile:file=>'/mediapipe/selfie_segmentation/'+file})
  const image=new Image()
  image.src=URL.createObjectURL(photo)
  try{
    await image.decode()
    const canvas=document.createElement('canvas')
    const scale=Math.min(1,1024/Math.max(image.width,image.height))
    canvas.width=Math.max(1,Math.round(image.width*scale))
    canvas.height=Math.max(1,Math.round(image.height*scale))
    const ctx=canvas.getContext('2d')!
    segmentation.setOptions({modelSelection:0,selfieMode:false})
    let ready=false
    segmentation.onResults(({segmentationMask})=>{
      ctx.drawImage(segmentationMask,0,0,canvas.width,canvas.height)
      ctx.globalCompositeOperation='source-in'
      ctx.drawImage(image,0,0,canvas.width,canvas.height)
      ready=true
    })
    await segmentation.send({image})
    if(!ready)throw Error('Recorte indisponível')
    return await new Promise<File>((resolve,reject)=>canvas.toBlob(blob=>blob?
      resolve(new File([blob],'retrato-sem-fundo.png',{type:'image/png'})):reject(Error('Imagem inválida')),'image/png'))
  }finally{URL.revokeObjectURL(image.src);await segmentation.close()}
}
