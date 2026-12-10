import {Link} from 'react-router-dom'

const extras=[
 {title:'Mapa astral',image:'star.svg',description:'Com a data, a hora e o local de nascimento, apresente posições planetárias, signo, ascendente e casas astrológicas, conforme os dados disponíveis.'},
 {title:'Numerologia',image:'wheel.webp',description:'Explore os números associados ao nome e à data de nascimento, como o caminho de vida, com interpretações e perguntas de reflexão.'},
 {title:'Horóscopo personalizado',image:'moon.svg',description:'Acrescente reflexões sobre o signo e os trânsitos astrológicos do momento, em diálogo com o mapa natal do consulente.'}
] as const
export default function PublicSelfKnowledge(){
 return <section className="pf-self-knowledge" id="autoconhecimento" aria-labelledby="pf-self-knowledge-title">
  <div className="pf-container">
   <div className="pf-knowledge-panel">
    <div className="pf-knowledge-book-stage" aria-hidden="true">
     <div className="pf-knowledge-halo"/>
     <div className="pf-knowledge-page pf-knowledge-page-back"><img src="/branding/platform/resource-art/wheel.webp" alt="" loading="lazy" decoding="async"/><span>Mapa astral</span><i/><i/><i/></div>
     <div className="pf-knowledge-page pf-knowledge-page-front"><img src="/branding/platform/resource-art/sun.svg" alt="" loading="lazy" decoding="async"/><span>Numerologia</span><i/><i/><i/></div>
     <div className="pf-knowledge-cover"><span className="pf-knowledge-book-brand">TARÔ LEITURAS</span><img src="/branding/platform/resource-art/moon.svg" alt="" loading="lazy" decoding="async"/><span className="pf-knowledge-book-title">Manual de<br/>Autoconhecimento</span><span className="pf-knowledge-book-subtitle">TARÔ · NUMEROLOGIA<br/>ASTROLOGIA · HORÓSCOPO</span><span className="pf-knowledge-book-star">✧</span></div>
     <span className="pf-knowledge-format">PDF personalizado · Ilustração demonstrativa</span>
    </div>
    <div className="pf-knowledge-copy">
     <span className="pf-overline">UM DIFERENCIAL PARA O SEU NEGÓCIO</span>
     <h2 id="pf-self-knowledge-title">Vá além da leitura de tarô. <em>Saia na frente.</em></h2>
     <p className="pf-knowledge-subhead">Tarô + mapa astral + numerologia + horóscopo, em uma experiência personalizada.</p>
     <p>Transforme cada consulta em algo que o consulente possa levar consigo. O <strong>Manual de Autoconhecimento</strong> reúne as cartas reveladas, a leitura e os complementos simbólicos em um PDF personalizado, que você pode exportar após o atendimento e compartilhar com autorização.</p>
     <p>Valorize sua consulta, fortaleça o relacionamento com seus clientes e crie um diferencial para atrair novas pessoas e estimular indicações.</p>
     <div className="pf-knowledge-included"><span aria-hidden="true">✦</span><div><strong>Incluído nos três planos, sem taxa adicional da plataforma.</strong><p>Ofereça o manual como cortesia ao seu consulente, sem cobrar nada a mais pela consulta.</p></div></div>
     <Link to="/login" className="pf-btn pf-btn-primary">Eleve o nível dos seus atendimentos <span aria-hidden="true">↗</span></Link>
    </div>
   </div>
   <div className="pf-knowledge-extras">
    {extras.map(item=><article className="pf-knowledge-extra" key={item.title}><img src={'/branding/platform/resource-art/'+item.image} alt="" loading="lazy" decoding="async"/><div><h3>{item.title}</h3><p>{item.description}</p></div></article>)}
   </div>
   <p className="pf-knowledge-note">Os complementos dependem dos dados informados e do preenchimento da consulta. Tarô, astrologia e numerologia são práticas simbólicas de autoconhecimento, não previsões científicas. A definição do preço da consulta permanece com o profissional.</p>
  </div>
 </section>
}
