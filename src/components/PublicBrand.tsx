import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import '../styles/fernandez-public.css'

export const brandAssets = {
  portrait: '/branding/wix/patrick-portrait.jpg',
  reading: '/branding/wix/patrick-reading.jpg',
  orchid: '/branding/wix/orchid.png',
  orchidWide: '/branding/wix/orchid-wide.png',
  tarot: '/branding/wix/tarot-symbol.png',
}

export function usePublicScrollEffects() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>('.pf-site')
    if (!root) return
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const reveal = () => root.querySelectorAll<HTMLElement>('[data-reveal]').forEach(el => el.classList.add('pf-inview'))
    if (reduceMotion || !('IntersectionObserver' in window)) {
      reveal()
      return
    }

    root.classList.add('pf-motion-ready')
    const seen = new WeakSet<Element>()
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('pf-inview')
          observer.unobserve(entry.target)
        }
      })
    }, { threshold: 0.09, rootMargin: '0px 0px -30px 0px' })

    const observeNew = () => {
      root.querySelectorAll<HTMLElement>('[data-reveal]').forEach(el => {
        if (!seen.has(el)) {
          seen.add(el)
          observer.observe(el)
        }
      })
    }
    observeNew()
    const mutation = new MutationObserver(records => {
      if (records.some(record => record.addedNodes.length > 0)) observeNew()
    })
    mutation.observe(root, { childList: true, subtree: true })

    let frame = 0
    const update = () => {
      frame = 0
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight)
      const progress = Math.max(0, Math.min(1, window.scrollY / maxScroll))
      root.style.setProperty('--pf-scroll-progress', String(progress))
      root.querySelectorAll<HTMLElement>('[data-parallax]').forEach(el => {
        const rect = el.getBoundingClientRect()
        if (rect.bottom < 0 || rect.top > window.innerHeight) return
        const middle = rect.top + rect.height / 2
        const displacement = Math.max(-24, Math.min(24, (window.innerHeight / 2 - middle) * 0.055))
        el.style.setProperty('--pf-parallax', displacement.toFixed(2) + 'px')
      })
    }
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(update)
    }
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    schedule()
    return () => {
      observer.disconnect()
      mutation.disconnect()
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [])
}

export function PublicBrandHeader({ compact = false }: { compact?: boolean }) {
  const location = useLocation()
  const isHome = location.pathname === '/' || location.pathname === '/inicio'
  const isBook = location.pathname === '/reservar'
  const isPortal = location.pathname === '/consulente'
  return <header className={'pf-header' + (compact ? ' pf-header-compact' : '')}>
    <div className="pf-header-inner">
      <Link to="/inicio" className="pf-brand" aria-label="Tarólogo Patrick Fernandez — página inicial">
        <span className="pf-brand-symbol"><img src={brandAssets.tarot} alt="" width={32} height={32}/></span>
        <span><strong>Patrick Fernandez</strong><small>TARÓLOGO · LEITURAS ONLINE</small></span>
      </Link>
      <nav className="pf-nav" aria-label="Navegação principal">
        <Link className={isHome ? 'is-active' : ''} aria-current={isHome ? 'page' : undefined} to="/inicio">Início</Link>
        <Link className={isBook ? 'is-active' : ''} aria-current={isBook ? 'page' : undefined} to="/reservar">Agendamento</Link>
        <Link className={isPortal ? 'is-active' : ''} aria-current={isPortal ? 'page' : undefined} to="/consulente">Minhas consultas</Link>
      </nav>
      <Link className="pf-header-cta" to="/reservar">Agendar leitura <span aria-hidden="true">↗</span></Link>
    </div>
    <div className="pf-scroll-track" aria-hidden="true"><span/></div>
  </header>
}

export function PublicBrandFooter() {
  return <footer className="pf-footer">
    <div className="pf-container pf-footer-grid">
      <div className="pf-footer-brand">
        <span className="pf-overline">TARÓLOGO PATRICK FERNANDEZ</span>
        <strong>Um encontro com novas perspectivas.</strong>
        <span>Atendimento online individual, com privacidade e acolhimento.</span>
      </div>
      <nav aria-label="Links do rodapé" className="pf-footer-links">
        <Link to="/inicio">Página inicial</Link>
        <Link to="/reservar">Agendar uma leitura</Link>
        <Link to="/consulente">Área do consulente</Link>
        <Link to="/login">Área do profissional</Link>
      </nav>
      <div className="pf-footer-bottom">
        <span>© {new Date().getFullYear()} Patrick Fernandez · Tarô Leituras</span>
        <span>Leituras simbólicas não substituem orientação profissional médica, jurídica ou financeira.</span>
      </div>
    </div>
  </footer>
}

export function ScrollCue({ target }: { target: string }) {
  return <a className="pf-scroll-cue" href={target} aria-label="Rolar para conhecer mais">
    <span className="pf-scroll-cue-line" aria-hidden="true"/>
    <span>DESCUBRA MAIS</span>
    <span aria-hidden="true">↓</span>
  </a>
}

export function BrandOrchid({ wide = false, className = '' }: { wide?: boolean; className?: string }) {
  return <img className={'pf-orchid ' + className} src={wide ? brandAssets.orchidWide : brandAssets.orchid}
    alt="" aria-hidden="true" loading="lazy" decoding="async"/>
}
