import PublicPlans from '../components/PublicPlans'
import {PlatformTestimonials} from '../components/PlatformTestimonials'
import {ProfessionalDirectory} from '../components/ProfessionalDirectory'
import { Link } from 'react-router-dom'
import {
  brandAssets, PublicBrandFooter, PublicBrandHeader, ScrollCue,
  usePublicScrollEffects,
} from '../components/PublicBrand'

const steps = [
  { number: '01', title: 'Organize sua operação', text: 'Centralize agenda, clientes, modalidades, consultas e histórico em um único ambiente profissional.' },
  { number: '02', title: 'Conduza seus atendimentos', text: 'Use sala online, recursos de leitura e ferramentas de acompanhamento sem depender de vários sistemas separados.' },
  { number: '03', title: 'Acompanhe cada cliente', text: 'Mantenha registros, resumos compartilháveis, avaliações e histórico com separação entre conteúdo privado e conteúdo do consulente.' },
]

const features = [
  [
    "Agenda profissional",
    "Organize sua disponibilidade e horários de consulta."
  ],
  [
    "Calendário de consultas",
    "Visualize compromissos para planejar sua rotina."
  ],
  [
    "Solicitações online",
    "Receba solicitações de agendamento no ambiente próprio."
  ],
  [
    "Confirmação de horários",
    "Confirme consultas e organize a duração de cada atendimento."
  ],
  [
    "Catálogo de modalidades",
    "Apresente tipos de leitura, duração, preços e descrições formatadas."
  ],
  [
    "Página pública profissional",
    "Divulgue seu perfil, bio e canais de contato autorizados."
  ],
  [
    "Redes sociais",
    "Reúna seus links de Instagram, Facebook, TikTok, Pinterest, YouTube e WhatsApp."
  ],
  [
    "Agendador de publicações",
    "Planeje conteúdo com data e hora; publicação automática depende da conexão e das permissões da rede."
  ],
  [
    "Apoio para conteúdo no TikTok",
    "Prepare legendas e acesse o fluxo de postagem assistida."
  ],
  [
    "Menos dependência de aplicativos externos",
    "Organize sua atividade em uma plataforma própria, mesmo quando um canal de mensagens estiver indisponível."
  ],
  [
    "Sala de vídeo online",
    "Conduza consultas diretamente na plataforma."
  ],
  [
    "Convite individual",
    "Compartilhe um link de acesso específico para cada sessão."
  ],
  [
    "Sala de espera",
    "Admita o consulente antes de iniciar o atendimento."
  ],
  [
    "Teste de equipamentos",
    "Confira câmera, microfone, som e conexão antes da consulta."
  ],
  [
    "Chat durante a consulta",
    "Converse com o consulente na própria sala, com acesso vinculado à sessão."
  ],
  [
    "Cartas reveladas",
    "Apresente visualmente as cartas ao consulente durante a leitura."
  ],
  [
    "Biblioteca de roteiros",
    "Organize materiais de apoio à condução das leituras."
  ],
  [
    "Cadastro de clientes",
    "Mantenha as fichas dos consulentes em um ambiente profissional."
  ],
  [
    "Fotos privadas",
    "Associe fotos autorizadas à ficha, com acesso controlado."
  ],
  [
    "Histórico de consultas",
    "Consulte sessões anteriores vinculadas ao cliente."
  ],
  [
    "Pós-venda",
    "Registre interesses, contatos e acompanhamentos combinados."
  ],
  [
    "Aniversários",
    "Receba destaques de aniversários próximos e prepare mensagens personalizadas."
  ],
  [
    "Manual de Autoconhecimento",
    "Exporte um e-book personalizado após a leitura."
  ],
  [
    "Avaliações de atendimento",
    "Configure seu link de avaliação para compartilhar após a consulta."
  ],
  [
    "Gestão individual",
    "Mantenha sua operação e os dados de clientes separados conforme as permissões do perfil."
  ]
]

export default function PublicLandingPage() {
  usePublicScrollEffects()

  return <main className="pf-site">
    <PublicBrandHeader />

    <section className="pf-hero">
      <div className="pf-container pf-hero-grid">
        <div className="pf-hero-copy">
          <div className="pf-overline" data-reveal>PLATAFORMA PARA PROFISSIONAIS DE LEITURA</div>
          <h1 className="pf-hero-title" data-reveal data-delay="1">
            Sua prática profissional, <em>organizada em um só lugar.</em>
          </h1>
          <p className="pf-hero-description" data-reveal data-delay="2">
            Uma plataforma para tarólogos, cartomantes, oraculistas e profissionais de leitura administrarem clientes,
            agenda, consultas e histórico com uma experiência própria para esse tipo de atendimento.
          </p>
          <div className="pf-buttons" data-reveal data-delay="3">
            <Link className="pf-btn pf-btn-primary" to="/login">
              Entrar na área profissional <span className="pf-btn-arrow" aria-hidden="true">↗</span>
            </Link>
            <a className="pf-btn pf-btn-outline" href="#recursos">Conhecer recursos</a><a className="pf-btn pf-btn-outline" href="#profissionais">Conhecer profissionais</a>
          </div>
          <div className="pf-hero-note" data-reveal data-delay="3">
            <span aria-hidden="true">✧</span>
            Agenda · Clientes · Consultas · Histórico · Atendimento online
          </div>
          <ScrollCue target="#recursos" />
        </div>

        <div className="pf-hero-photo" data-reveal data-delay="2">
          <div className="pf-photo-outline" aria-hidden="true" />
          <div className="pf-photo-wrap">
            <img src={brandAssets.primary}
              alt="Ambiente visual ligado ao tarô, astrologia e práticas oraculares"
              width={1200} height={1600} fetchPriority="high" decoding="async" data-parallax/>
          </div>
          <div className="pf-photo-signature">
            <strong>Tarô Leituras</strong>
            <span>plataforma profissional</span>
          </div>
        </div>
      </div>
    </section>

    <div className="pf-trust-strip">
      <div className="pf-container pf-trust-grid">
        <div className="pf-trust-item"><span aria-hidden="true">✦</span><strong>Operação organizada por profissional</strong></div>
        <div className="pf-trust-item"><span aria-hidden="true">◌</span><strong>Atendimento online e acompanhamento</strong></div>
        <div className="pf-trust-item"><span aria-hidden="true">◇</span><strong>Privacidade entre profissional e consulente</strong></div>
      </div>
    </div>

    <section className="pf-section" id="recursos">
      <div className="pf-container">
        <div className="pf-section-head" data-reveal>
          <div>
            <span className="pf-overline">UMA CENTRAL PARA O DIA A DIA</span>
            <h2 className="pf-section-title">Do agendamento ao pós-consulta.</h2>
            <p className="pf-section-lead">A plataforma conecta as etapas do atendimento para reduzir retrabalho e manter cada consulta vinculada ao cliente certo.</p>
          </div>
          <Link className="pf-btn pf-btn-outline" to="/login">Acessar plataforma <span aria-hidden="true">↗</span></Link>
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

    <section className="pf-section pf-section-soft">
      <div className="pf-container pf-about-grid">
        <div className="pf-about-visual" data-reveal>
          <div className="pf-about-frame">
            <img src={brandAssets.secondary}
              alt="Céu estrelado e elementos visuais associados à astrologia e aos oráculos"
              width={1200} height={900} loading="lazy" decoding="async" data-parallax/>
          </div>
        </div>
        <div className="pf-about-copy" data-reveal data-delay="1">
          <span className="pf-overline">FEITA PARA DIFERENTES PROFISSIONAIS</span>
          <h2 className="pf-section-title">Sua forma de atender continua sendo <em>sua.</em></h2>
          <div className="pf-accent-rule" aria-hidden="true"/>
          <p>A plataforma não é o site de um único tarólogo. Ela foi estruturada para que diferentes profissionais possam administrar sua própria rotina de consultas.</p>
          <p>Tarô, cartomancia, baralho cigano e outras práticas oraculares podem conviver no mesmo sistema sem transformar a experiência pública em uma página pessoal de um profissional específico.</p>
          <div className="pf-feature-points">
            <span>Área profissional</span><span>Área do consulente</span><span>Gestão individual</span>
          </div>
          <div className="pf-buttons">
            <Link to="/login" className="pf-btn pf-btn-primary">Entrar na área profissional <span className="pf-btn-arrow" aria-hidden="true">↗</span></Link>
          </div>
        </div>
      </div>
    </section>

    <PublicPlans/>

    <section className="pf-section">
      <div className="pf-container">
        <div className="pf-section-head" data-reveal>
          <div>
            <span className="pf-overline">RECURSOS DA PLATAFORMA</span>
            <h2 className="pf-section-title">Estrutura para trabalhar com mais organização.</h2>
            <p className="pf-section-lead">25 recursos e benefícios para estruturar sua presença profissional, organizar atendimentos e reduzir a dependência de um único canal. A disponibilidade depende das configurações e do plano contratado.</p>
          </div>
        </div>
        <div className="pf-services-grid">
          {features.map(([title, description], index) => <article className="pf-service-card" key={title} data-reveal data-delay={String((index % 3) + 1)}>
            <span className="pf-service-card-icon" aria-hidden="true">✧</span>
            <h3>{title}</h3>
            <p>{description}</p>
            <div className="pf-service-meta"><span>Recurso do ambiente profissional</span></div>
          </article>)}
        </div>
      </div>
    </section>

    <section className="pf-cta-section">
      <div className="pf-container pf-cta-grid">
        <div data-reveal>
          <span className="pf-overline">ACESSO PROFISSIONAL</span>
          <h2>Uma área central para administrar sua prática.</h2>
          <p>Entre na plataforma para gerenciar agenda, clientes, consultas, leituras e configurações do seu ambiente profissional.</p>
          <Link to="/login" className="pf-btn pf-btn-white">Acessar Tarô Leituras <span className="pf-btn-arrow" aria-hidden="true">↗</span></Link>
        </div>
        <img className="pf-cta-orchid" src={brandAssets.tarot} alt="" aria-hidden="true"/>
      </div>
    </section>

    <ProfessionalDirectory/>
    <PlatformTestimonials/>
    <PublicBrandFooter/>
  </main>
}
