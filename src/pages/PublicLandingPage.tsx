import { Link } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

type Service = { id: string; name: string; description: string; card_count: number }

export default function PublicLandingPage() {
  const [services, setServices] = useState<Service[]>([])
  useEffect(() => {
    void supabase.from('reading_types').select('id,name,description,card_count')
      .eq('active', true).order('sort').limit(8)
      .then(({ data }) => setServices((data ?? []) as Service[]))
  }, [])
  return <main className="public-site">
    <header className="public-header">
      <Link to="/inicio" className="public-brand"><img src="/logo.png" alt="" />
        <span><strong>Patrick Fernandez</strong><small>Leituras de Tarô</small></span>
      </Link>
      <nav aria-label="Menu público">
        <a href="#como-funciona">Como funciona</a>
        <a href="#consultas">Consultas</a>
        <Link to="/consulente">Minha área</Link>
        <Link className="btn gold" to="/reservar">Reservar horário</Link>
      </nav>
    </header>

    <section className="public-hero">
      <div className="public-hero-content">
        <div className="kicker">Atendimento online • Consulta individual</div>
        <h1>Um espaço de escuta, reflexão e novas perspectivas.</h1>
        <p>Uma leitura de Tarô conduzida por Patrick Fernandez, com atenção à sua história e ao momento que você está vivendo. Converse por vídeo, no conforto de onde estiver.</p>
        <div className="public-actions">
          <Link to="/reservar" className="btn gold">Escolher meu horário</Link>
          <a href="#como-funciona" className="btn ghost">Conhecer a experiência</a>
        </div>
        <p className="public-fine">Atendimento reservado. O Tarô é uma prática de interpretação simbólica e não substitui orientação médica, jurídica ou financeira.</p>
      </div>
      <div className="public-hero-art" aria-hidden="true">
        <div className="public-card-art"><span>✦</span><strong>Tarô</strong><small>Presença · Intuição · Escuta</small></div>
      </div>
    </section>

    <section id="como-funciona" className="public-section">
      <div className="kicker">A jornada</div><h2>Simples, acolhedora e privada</h2>
      <div className="grid cols-3">
        <article className="card stack"><span className="public-step">01</span><h3>Escolha uma consulta</h3><p>Conheça as tiragens e selecione um horário disponível na agenda.</p></article>
        <article className="card stack"><span className="public-step">02</span><h3>Receba a confirmação</h3><p>Sua solicitação fica registrada na área do consulente, com o acompanhamento do atendimento.</p></article>
        <article className="card stack"><span className="public-step">03</span><h3>Participe por vídeo</h3><p>No horário combinado, você recebe o acesso à sala segura da leitura.</p></article>
      </div>
    </section>

    <section id="consultas" className="public-section">
      <div className="kicker">Modalidades</div><h2>Tiragens disponíveis</h2>
      <p>O formato de cada tiragem é adaptado à pergunta e à orientação do atendimento.</p>
      <div className="grid cols-3 public-services">
        {services.length === 0 && <div className="card">As modalidades serão apresentadas pelo tarólogo.</div>}
        {services.map(s => <article key={s.id} className="card stack">
          <h3>{s.name}</h3><p className="muted">{s.description || 'Uma leitura dedicada a compreender o seu momento.'}</p>
          <span className="public-service-foot">{s.card_count} {s.card_count === 1 ? 'carta' : 'cartas'}</span>
        </article>)}
      </div>
      <p className="public-fine">Valores e disponibilidade são confirmados antes de qualquer pagamento. Não há cobrança automática nesta etapa.</p>
    </section>

    <section className="public-section public-cta">
      <h2>Seu momento merece atenção.</h2>
      <p>Escolha um horário para iniciar a sua experiência de leitura online.</p>
      <Link className="btn gold" to="/reservar">Ver agenda de consultas</Link>
    </section>
    <footer className="public-footer"><span>© {new Date().getFullYear()} Patrick Fernandez · Tarô Leituras</span><Link to="/consulente">Área do consulente</Link><Link to="/login">Acesso do profissional</Link></footer>
  </main>
}
