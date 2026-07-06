# Tarô Leituras — Tarólogo Patrick Fernandez

Web app profissional para leituras de Tarô online: videochamada 1:1 (tarólogo ⇄ consulente), teleprompter sobre o vídeo, reconhecimento de cartas pela câmera (Vision Mark + comparação de imagem), histórico completo com exportação em PDF e cópia do texto integral.

**Stack:** Vite + React 18 + TypeScript · Supabase (Auth, Postgres, Storage, Realtime, Edge Functions) · WebRTC · Vercel.

## Rodar localmente

```bash
npm install
npm run dev        # http://localhost:5173
```

O arquivo `.env` já vem configurado com o projeto Supabase `taro-leituras`.

## Deploy na Vercel (primeira vez)

```bash
npx vercel --prod
```

Aceite os padrões (framework Vite é detectado automaticamente). As variáveis já estão em `.env.production`, embutidas no build.

Depois do primeiro deploy, rode a função `seed-cards` para copiar as 78 artes para o Supabase Storage (ver seção abaixo) — ou me peça que eu disparo.

## Estrutura

- `src/pages/HostRoomPage.tsx` — sala do tarólogo: vídeo + teleprompter + reconhecimento + tiragem
- `src/pages/GuestRoomPage.tsx` — sala do consulente (guest link, sem login)
- `src/vision/` — Vision Mark (marcadores) + template matcher (artes oficiais)
- `src/services/webrtc.ts` — WebRTC P2P com sinalização via Supabase Realtime
- `src/services/readingText.ts` — texto personalizado por nome/gênero
- `src/services/report.ts` — relatório, copiar tudo, exportar PDF

## Papéis

- **admin** — tudo + cadastro de usuários (página Usuários)
- **tarologist** — leituras, histórico próprio, cartas e tiragens

## Reconhecimento de cartas

1. **Vision Mark**: lê os pontos codificados impressos na moldura (baralho `Tarot_Print_Compacto`) — precisão máxima.
2. **Fallback por imagem**: compara o frame com as 78 artes oficiais.
3. **Correção manual**: botão "Escolher manualmente" na sala.

No texto oral de cada carta (página Cartas) você pode usar:
`{{nome}}`, `{{nome2}}`, `{{interesse}}` e blocos de gênero `[[texto masculino|texto feminino]]`.

## Supabase

- Projeto: `taro-leituras` (`ziuhdmelctbausanmrjl`, região São Paulo)
- Edge functions: `admin-users` (gestão de equipe), `seed-cards` (subir artes ao Storage)
- Buckets: `cards` (público), `session-photos` (privado)
# taro-leituras
