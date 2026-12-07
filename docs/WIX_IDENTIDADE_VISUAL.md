# Identidade visual baseada no Wix — Tarô Leituras

Fonte pública consultada: https://www.tarologofernandez.com/ (07/12/2026).
Uso previsto: três telas públicas do app Tarô Leituras (Início, Reservar, Área do consulente).
Não houve acesso à galeria **privada** do painel Wix: os arquivos abaixo foram
obtidos dos endereços públicos de mídia da página Wix, associados às imagens
que o próprio site identifica como Patrick Fernandez ou elementos gráficos.

## Paleta de referência
- Verde do CTA no Wix: `#3F7652`.
- Grafite dos textos: `#2D3433`.
- Branco: `#FFFFFF`.
- Tons neutros claros: `#F5F5F3` (aproximação da aparência no screenshot).
- Acento vermelho: `#EC354C` (aproximação editorial da linha vermelha no site).
- Títulos: tipografia serifada de aspecto Cormorant Garamond,
  corpo sans-serif. Usamos as fontes já integradas ao app (nenhum arquivo de fonte Wix foi copiado).

## Arquivos públicos da Wix reaproveitados

| Arquivo no projeto | Referência de origem |
| --- | --- |
| `public/branding/wix/patrick-reading.jpg` | `https://static.wixstatic.com/media/eba1af_1be755a11b1848e59bad48d495e89ff3~mv2.jpg` |
| `public/branding/wix/patrick-portrait.jpg` | `https://static.wixstatic.com/media/eba1af_266860e67c444e5891e987efd09f6f12~mv2.jpg` |
| `public/branding/wix/orchid.png` | `https://static.wixstatic.com/media/eba1af_50aa4af73d3c44b2805696697023c541~mv2.png` |
| `public/branding/wix/orchid-wide.png` | `https://static.wixstatic.com/media/eba1af_9a98b6d676d248d1afddb3feb70dd3c9~mv2.png` |
| `public/branding/wix/tarot-symbol.png` | `https://static.wixstatic.com/media/eba1af_419ca66e9b894ac8a3b37120dbe1924c~mv2.png` |

Fotos otimizadas para web, sem imagens de clientes nem depoimentos privados.
As imagens são servidas como arquivos estáticos locais no projeto, evitando
dependência de download dinâmico da Wix a cada visita.

## Efeitos de rolagem
- Observador de interseção revela elementos ao entrar na viewport, com atraso escalonado;
- movimento parallax leve em retratos visíveis e barra de progresso no cabeçalho;
- cabeçalho sticky com transparência e backdrop blur;
- fallback quando JavaScript/IntersectionObserver não estão disponíveis;
- suporte completo a `prefers-reduced-motion` para usuários sensíveis a animações.

## Escopo preservado
Nenhuma função de autenticação, Stripe, banco, RLS, teleprompter ou WebRTC foi
alterada nesta atualização. O painel profissional mantém o tema anterior.
