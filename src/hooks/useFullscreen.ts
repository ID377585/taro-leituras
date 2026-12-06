import { RefObject, useCallback, useEffect, useState } from 'react'

/**
 * Tela cheia com fallback: usa a Fullscreen API quando disponível;
 * no iOS Safari (que não suporta fullscreen de elementos) aplica um
 * "fullscreen falso" via CSS (classe `fs-fake`).
 */
export function useFullscreen(ref: RefObject<HTMLElement>) {
  const [isFull, setIsFull] = useState(false)

  useEffect(() => {
    const onChange = () => {
      const active = Boolean(document.fullscreenElement)
      setIsFull(prev => (ref.current?.classList.contains('fs-fake') ? prev : active))
    }
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [ref])

  const exit = useCallback(async () => {
    const el = ref.current
    if (!el) return
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {})
    }
    el.classList.remove('fs-fake')
    document.body.style.overflow = ''
    setIsFull(false)
  }, [ref])

  const enter = useCallback(async (opts?: { forceFallback?: boolean }) => {
    const el = ref.current
    if (!el) return
    if (!opts?.forceFallback && el.requestFullscreen) {
      try {
        await el.requestFullscreen()
        setIsFull(true)
        return
      } catch { /* cai para o fallback */ }
    }
    el.classList.add('fs-fake')
    document.body.style.overflow = 'hidden'
    setIsFull(true)
  }, [ref])

  const toggle = useCallback(async () => {
    if (isFull) {
      await exit()
      return
    }
    await enter()
  }, [enter, exit, isFull])

  return { enter, exit, isFull, toggle }
}
