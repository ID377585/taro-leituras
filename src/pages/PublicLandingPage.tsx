import { Link } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import {
  brandAssets, BrandOrchid, PublicBrandFooter, PublicBrandHeader, ScrollCue,
  usePublicScrollEffects,
} from '../components/PublicBrand'

type Service = { id: string; name: string; description: string; card_count: number; duration_minutes: number; price_cents: number }

const steps = [
  { number: '01', title: 'Escolha seu momento', text: 'Conheça as modalidades e encontre um horário disponível para sua consulta.' },
  { number: '02', title: 'Acompanhe sua reserva', text: 'Registre sua solicitação e confira as atualizações na sua área de consulente.' },
  { number: '03', title: 'Converse com tranquilidade', text: 'Participe da sua leitura individual por vídeo, em um ambiente reservado.' },
]

export default function PublicLandingPage() {
  const [services, setServices] = useState<Service[]>([])
  usePublicScrollEffects()

  useEffect(() => {
    let active = true
    void supabase.from('reading_types').select('id,name,description,card_count,duration_minutes,price_cents')
      .eq('active', true).order('sort').limit(6)
      .then(({ data }) => {
        if (active) setServices((data ?? []) as Service[])
      })
    return () => { active = false }
  }, [])

  return <main className="pf-site">
    <PublicBrandHeader />

    <section className="pf-hero">
      <div className="pf-container pf-hero-grid">
        <div className="pf-hero-copy">
          <div className="pf-overline" data-reveal>UM ENCONTRO COM VOCÊ MESMO</div>
          <h1 className="pf-hero-title" data-reveal data-delay="1">
            Descubra novos caminhos com o <em>Tarô.</em>
          </h1>
          <p className="pf-hero-description" data-reveal data-delay="2">
            Uma conversa acolhedora, individual e reservada com o Tarólogo Patrick Fernandez.
            Clareza para olhar o seu momento com novas perspectivas.
          </p>
          <div className="pf-buttons" data-reveal data-delay="3">
            <Link className="pf-btn pf-btn-primary" to="/reservar">
              Agendar minha leitura <span className="pf-btn-arrow" aria-hidden="true">↗</span>
            </Link>
            <a className="pf-btn pf-btn-outline" href="#como-funciona">Como funciona</a>
          </div>
          <div className="pf-hero-note" data-reveal data-delay="3">
            <span aria-hidden="true">✧</span>
            Consultas online · Atendimento personalizado · Privacidade
          </div>
          <ScrollCue target="#como-funciona" />
        </div>

        <div className="pf-hero-photo" data-reveal data-delay="2">
          <div className="pf-photo-outline" aria-hidden="true" />
          <div className="pf-photo-wrap">
            <img src={brandAssets.reading} alt="Patrick Fernandez segurando cartas de tarô em seu espaço de leitura"
              width={810} height={1080} fetchPriority="high" decoding="async" data-parallax/>
          </div>
          <BrandOrchid className="pf-hero-orchid"/>
          <div className="pf-photo-signature">
            <strong>Patrick Fernandez</strong>
            <span>Tarólogo e orientador</span>
          </div>
        </div>
      </div>
    </section>

    <div className="pf-trust-strip">
      <div className="pf-container pf-trust-grid">
        <div className="pf-trust-item"><span aria-hidden="true">✦</span><strong>Mais de 20 anos de experiência</strong></div>
        <div className="pf-trust-item"><span aria-hidden="true">◌</span><strong>Atendimento individual e online</strong></div>
        <div className="pf-trust-item"><span aria-hidden="true">◇</span><strong>Sigilo e atenção a cada história</strong></div>
      </div>
    </div>

    <section className="pf-section" id="como-funciona">
      <div className="pf-container">
        <div className="pf-section-head" data-reveal>
          <div>
            <span className="pf-overline">SIMPLES DO INÍCIO AO FIM</span>
            <h2 className="pf-section-title">Como acontece a sua leitura?</h2>
            <p className="pf-section-lead">Uma experiência organizada para que você dedique seu tempo ao que realmente importa: sua consulta.</p>
          </div>
          <Link className="pf-btn pf-btn-outline" to="/reservar">Ver horários <span aria-hidden="true">↗</span></Link>
        </div>
        <div className="pf-step-grid">
          {steps.map((step, index) => <article className="pf-step-card" data-reveal key={step.number} data-delay={String(index + 1)}>
            <span className="pf-step-index">{step.number}</span>
            <h3>{step.title}</h3>
            <p>{step.text}</p>
          </article>)}
        </div>
      </div>
    </section>

    <section className="pf-section pf-section-soft" id="sobre">
      <div className="pf-container pf-about-grid">
        <div className="pf-about-visual" data-reveal>
          <div className="pf-about-frame">
            <img src={brandAssets.portrait} width={810} height={1080}
              alt="Retrato de Patrick Fernandez em seu espaço de atendimento"
              loading="lazy" decoding="async" data-parallax/>
          </div>
          <BrandOrchid wide className="pf-about-orchid"/>
        </div>
        <div className="pf-about-copy" data-reveal data-delay="1">
          <span className="pf-overline">QUEM ESTARÁ COM VOCÊ</span>
          <h2 className="pf-section-title">Conheça Patrick <em>Fernandez.</em></h2>
          <div className="pf-accent-rule" aria-hidden="true"/>
          <p>Com mais de 20 anos de experiência em leituras de Tarô presenciais e online, Patrick conduz atendimentos personalizados, com escuta e atenção ao momento de cada pessoa.</p>
          <p>Um espaço para conversar sobre suas dúvidas e explorar, por meio das cartas, possibilidades de reflexão e orientação.</p>
          <div className="pf-feature-points">
            <span>Leitura individual</span><span>Atendimento online</span><span>Conversa reservada</span>
          </div>
          <div className="pf-buttons">
            <Link to="/reservar" className="pf-btn pf-btn-primary">Escolher um horário <span className="pf-btn-arrow" aria-hidden="true">↗</span></Link>
          </div>
        </div>
      </div>
    </section>

    <section className="pf-section" id="consultas">
      <div className="pf-container">
        <div className="pf-section-head" data-reveal>
          <div>
            <span className="pf-overline">A LEITURA QUE COMBINA COM SEU MOMENTO</span>
            <h2 className="pf-section-title">Modalidades disponíveis</h2>
            <p className="pf-section-lead">Cada tiragem oferece uma forma de explorar suas perguntas e olhar para diferentes aspectos da sua história.</p>
          </div>
        </div>
        {services.length === 0
          ? <div className="pf-empty" data-reveal>
              <span className="pf-empty-symbol" aria-hidden="true">✦</span>
              <strong>Conheça as modalidades disponíveis.</strong>
              <p>As tiragens são apresentadas de acordo com o formato do atendimento. Fale com o profissional para saber mais.</p>
              <Link className="pf-btn pf-btn-outline pf-btn-sm" to="/reservar">Consultar agenda</Link>
            </div>
          : <div className="pf-services-grid">
              {services.map((service, index) => <article className="pf-service-card" key={service.id} data-reveal data-delay={String((index % 3) + 1)}>
                <span className="pf-service-card-icon" aria-hidden="true">✧</span>
                <h3>{service.name}</h3>
                <p>{service.description || 'Uma experiência de leitura adaptada à sua pergunta.'}</p>
                <div className="pf-service-meta">
                  <span>{service.duration_minutes || 60} min · {service.price_cents > 0 ? (service.price_cents / 100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}) : 'Valor a confirmar'}</span>
                  <span>{service.card_count} {service.card_count === 1 ? 'carta' : 'cartas'}</span>
                  <Link to="/reservar" aria-label={'Reservar leitura: ' + service.name}>↗</Link>
                </div>
              </article>)}
            </div>}
        <p className="pf-section-footnote">Valores e horários dependem da agenda publicada; solicitar uma reserva não realiza cobrança.</p>
      </div>
    </section>

    <section className="pf-cta-section">
      <div className="pf-container pf-cta-grid">
        <div data-reveal>
          <span className="pf-overline">ESTAMOS PRONTOS PARA CONVERSAR</span>
          <h2>Dê espaço às perguntas. Encontre novas perspectivas.</h2>
          <p>Escolha um momento só seu e acompanhe sua consulta em um ambiente reservado.</p>
          <Link to="/reservar" className="pf-btn pf-btn-white">Ver agenda de consultas <span className="pf-btn-arrow" aria-hidden="true">↗</span></Link>
        </div>
        <BrandOrchid wide className="pf-cta-orchid"/>
      </div>
    </section>

    <PublicBrandFooter/>
  </main>
}
