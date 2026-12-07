# Tarô Leituras — Plataforma Profissional

Plataforma multiusuário para tarólogos, cartomantes, oraculistas e profissionais de leitura administrarem agenda, clientes, consultas, histórico e atendimentos online em um único ambiente.

**Stack:** Vite + React 18 + TypeScript · Supabase (Auth, Postgres, Storage, Realtime, Edge Functions) · WebRTC · Vercel.

## Posicionamento do produto

A área pública apresenta apenas a **plataforma profissional**, seus recursos de gestão e o acesso por planos/mensalidades.

O módulo técnico de leitura por hardware/NFC é um recurso **interno do modo profissional autenticado**. Ele não deve ser apresentado no site público como produto, kit, baralho, etiqueta, estojo ou item à venda. A oferta de hardware ocorre fora do fluxo público da plataforma.

## Rodar localmente

```bash
npm install
npm test
npm run typecheck
npm run build
npm run dev
```

Crie `.env` a partir de `.env.example` e preencha somente a URL e a chave pública (anon/publishable) do Supabase. Arquivos `.env.*`, exceto `.env.example`, não são versionados.

## Áreas do sistema

- **Site público** — apresentação neutra da plataforma e acesso profissional.
- **Área profissional** — dashboard, agenda, clientes, consultas, histórico, modalidades e ferramentas de leitura.
- **Área do consulente** — reservas, sala, consentimentos, histórico, resumo compartilhado e avaliação.
- **Administração** — gestão de usuários/profissionais e configuração da plataforma.
- **Módulo NFC** — ferramenta privada do profissional, protegida por autenticação.

## Estrutura técnica

- `src/pages/HostRoomPage.tsx` — sala profissional: vídeo, teleprompter, tiragem e ferramentas internas.
- `src/pages/GuestRoomPage.tsx` — sala do consulente.
- `src/pages/NfcAdminPage.tsx` — gestão privada do leitor e das associações NFC.
- `src/vision/` — reconhecimento visual de cartas.
- `src/services/webrtc.ts` — WebRTC P2P com sinalização via Supabase Realtime.
- `src/services/readingText.ts` — texto personalizado da leitura.
- `src/services/report.ts` — relatório, cópia e exportação em PDF.

## Papéis

- **admin** — administração da plataforma e usuários.
- **tarologist** — ambiente profissional, clientes, agenda e leituras.
- **client** — área privada do consulente.

## Privacidade pública

As páginas públicas não devem expor:
- nomes, fotos ou identidade de um profissional específico;
- hardware, firmware, ESP32, PN532, etiquetas NFC ou detalhes de kits;
- estoque, venda ou preço de hardware/estojo/baralho;
- credenciais, tokens ou informações administrativas.

O site público deve permanecer neutro e servir a vários profissionais.
