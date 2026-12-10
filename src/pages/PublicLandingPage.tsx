import PublicSelfKnowledge from '../components/PublicSelfKnowledge'
import {TarotHeroArt} from '../components/PublicTarotArtwork'
import '../styles/public-mystic.css'
import TarotFeatureDeck from '../components/TarotFeatureDeck'
import PublicPlans from '../components/PublicPlans'
import {PlatformTestimonials} from '../components/PlatformTestimonials'
import {ProfessionalDirectory} from '../components/ProfessionalDirectory'
import { Link } from 'react-router-dom'
import {
  PublicBrandFooter, PublicBrandHeader, ScrollCue,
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

  return <main className="pf-site pf-mystic-home">
    <PublicBrandHeader />

    <section className="pf-hero">
      <div className="pf-container pf-hero-grid">
        <div className="pf-hero-copy">
          <div className="pf-overline" data-reveal>A PLATAFORMA PARA PROFISSIONAIS DE TARÔ</div>
          <h1 className="pf-hero-title" data-reveal data-delay="1">
            Gerencie suas consultas de tarô com mais organização, segurança <em>e liberdade.</em>
          </h1>
          <p className="pf-hero-description" data-reveal data-delay="2">
            Uma plataforma completa para tarólogos, cartomantes e oraculistas divulgarem seus atendimentos, organizarem a agenda, receberem pagamentos pelos recursos disponíveis e manterem um relacionamento profissional com seus clientes.
          </p>
          <div className="pf-buttons" data-reveal data-delay="3">
            <Link className="pf-btn pf-btn-primary" to="/login">
              Começar agora <span className="pf-btn-arrow" aria-hidden="true">↗</span>
            </Link>
            <a className="pf-btn pf-btn-outline" href="#como-funciona">Ver como funciona</a><a className="pf-btn pf-btn-outline" href="#profissionais">Conhecer profissionais</a>
          </div>
          <div className="pf-hero-note" data-reveal data-delay="3">
            <span aria-hidden="true">✧</span>
            Agenda · Clientes · Consultas · Histórico · Atendimento online
          </div>
          <ScrollCue target="#recursos" />
        </div>

        <TarotHeroArt/>
      </div>
    </section>

    <div className="pf-trust-strip">
      <div className="pf-container pf-trust-grid">
        <div className="pf-trust-item"><span aria-hidden="true">✦</span><strong>Operação organizada por profissional</strong></div>
        <div className="pf-trust-item"><span aria-hidden="true">◌</span><strong>Atendimento online e acompanhamento</strong></div>
        <div className="pf-trust-item"><span aria-hidden="true">◇</span><strong>Privacidade entre profissional e consulente</strong></div>
      </div>
    </div>

    <section className="pf-independence" aria-labelledby="independence-heading">
      <div className="pf-container pf-independence-panel" data-reveal>
        <img className="pf-independence-art pf-blocked-phone" src="/branding/platform/whatsapp-blocked.webp" alt="Ilustração de um celular com a conta de mensagens bloqueada" width={640} height={640} loading="lazy" decoding="async"/>
        <div className="pf-independence-copy">
          <span className="pf-overline">LIBERDADE PARA ATENDER</span>
          <h2 id="independence-heading">Chega de perder contato com <em>seus clientes.</em></h2>
          <p>Se o WhatsApp ficar indisponível, se seu número for bloqueado ou sofrer denúncias indevidas, seu trabalho não precisa parar. Mantenha as informações dos seus consulentes, os agendamentos e o histórico em uma plataforma própria.</p>
        </div>
        <div className="pf-independence-proof"><span aria-hidden="true">◇</span><strong>Seu atendimento não depende de um único aplicativo.</strong><p>Um canal profissional para organizar consultas, manter registros e continuar atendendo, respeitando as regras de uso e a privacidade dos clientes.</p><Link to="/login" className="pf-independence-link">Conheça sua área profissional ↗</Link></div>
      </div>
    </section>

    <section className="pf-section pf-mystic-resources" id="recursos">
      <div className="pf-container">
        <div className="pf-section-head" data-reveal>
          <div>
            <span className="pf-overline">RECURSOS DA PLATAFORMA</span>
            <h2 className="pf-section-title">Estrutura para trabalhar com mais organização.</h2>
            <p className="pf-section-lead">25 recursos e benefícios para estruturar sua presença profissional, organizar atendimentos e reduzir a dependência de um único canal. A disponibilidade depende das configurações da conta.</p>
          </div>
        </div>
        <TarotFeatureDeck features={features}/>
      </div>
    </section>

    <section className="pf-section" id="como-funciona">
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
            <img src="/branding/platform/professional-reading-photo.webp"
              alt="Cena fotorrealista de uma taróloga realizando uma consulta com uma cliente"
              width={1000} height={1000} loading="lazy" decoding="async"/>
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
    <PublicSelfKnowledge/>

    <section className="pf-cta-section">
      <div className="pf-container pf-cta-grid">
        <div data-reveal>
          <span className="pf-overline">ACESSO PROFISSIONAL</span>
          <h2>Uma área central para administrar sua prática.</h2>
          <p>Entre na plataforma para gerenciar agenda, clientes, consultas, leituras e configurações do seu ambiente profissional.</p>
          <Link to="/login" className="pf-btn pf-btn-white">Acessar Tarô Leituras <span className="pf-btn-arrow" aria-hidden="true">↗</span></Link>
        </div>
        <div className="pf-cta-system-deck" aria-label="Cartas do baralho utilizado no sistema" role="img">
          {['a-lua','o-mago','o-sol'].map(card=><img key={card} src={'/cards/'+card+'.webp'} alt="" loading="lazy" decoding="async"/>)}
        </div>
      </div>
    </section>

    <ProfessionalDirectory/>
    <PlatformTestimonials/>
    <PublicBrandFooter/>
  </main>
}
