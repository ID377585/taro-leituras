import { useEffect, useRef, useState } from 'react'
import { useLocation, useOutlet } from 'react-router-dom'

/**
 * Aplica um fade/slide suave entre rotas dentro do <Layout>, sem depender de
 * nenhuma lib externa (framer-motion etc.) — só CSS (@keyframes .route-fade
 * em theme.css) + Web Animations nativa do navegador via onAnimationEnd.
 *
 * Fluxo: ao trocar de pathname, a rota atual toca a animação de saída
 * (.exiting); quando ela termina, trocamos o conteúdo exibido pela nova
 * rota (via useOutlet) e tocamos a animação de entrada.
 */
export default function RouteTransition() {
  const location = useLocation()
  const outlet = useOutlet()
  const [displayed, setDisplayed] = useState({ location, outlet })
  const [stage, setStage] = useState<'in' | 'out'>('in')
  const prevPathRef = useRef(location.pathname)

  useEffect(() => {
    if (location.pathname !== prevPathRef.current) {
      setStage('out')
    }
  }, [location])

  function handleAnimationEnd() {
    if (stage === 'out') {
      prevPathRef.current = location.pathname
      setDisplayed({ location, outlet })
      setStage('in')
    }
  }

  return (
    <div
      key={displayed.location.pathname}
      className={`route-fade${stage === 'out' ? ' exiting' : ''}`}
      onAnimationEnd={handleAnimationEnd}
    >
      {displayed.outlet}
    </div>
  )
}
