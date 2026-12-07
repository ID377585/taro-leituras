# Tarô Leituras — entrega das Etapas 1 e 2

## Implementado nesta branch

### Etapa 1 — experiência e confiabilidade
- Lobby do consulente: teste local de câmera/microfone com imagem de prévia antes de entrar.
- Estado de conexão e botão de reconexão da videochamada.
- Preferências de fonte e velocidade do teleprompter salvas apenas no dispositivo.
- Responsividade e identidade visual pública em teal, creme e dourado.
- Correção crítica de autorização: `handle_new_user` ignora `raw_user_meta_data.role` e cadastra `client`; a inserção de perfis administrativos está restrita a admins.
- Acesso profissional `/painel` separado da área pública e contas de consulentes.

### Etapa 2 — atendimento completo
- Landing page `/` e `/inicio` com explicação do atendimento e modalidades.
- Agendamento de horários reais em `/reservar`, com autenticação OTP por e-mail e consentimento.
- Painel do profissional `/consultas` para publicar horários, aceitar e cancelar solicitações.
- Portal `/consulente` com reservas, status e arquivo de calendário (.ics).
- Banco com RLS, preço definido no servidor, prevenção de duplicidade/choque de horários e estrutura de pagamento.
- Stripe Checkout e webhook assinados em `supabase/functions/`, somente com a conta **KRATELIS** de ID `acct_1UNtlEFU4BSKWwYf`.

## Travas financeiras (obrigatórias)

1. **Nunca utilizar Stripe da Provisio.** O backend compara o ID da conta Stripe com `acct_1UNtlEFU4BSKWwYf`.
2. Checkout exige `STRIPE_KRATELIS_TEST_SECRET_KEY` (`sk_test_`) e `TARO_STRIPE_TEST_CHECKOUT_ENABLED=true`; sem ambos retorna HTTP 503. **Não use `sk_live_` aqui.**
3. A interface só mostra o botão de teste com `VITE_TARO_STRIPE_TEST_CHECKOUT_ENABLED=true`; desabilitado por padrão.
4. Webhook só aceita assinatura válida de `STRIPE_KRATELIS_WEBHOOK_TEST_SECRET` (chave `whsec_`) e eventos Stripe `livemode=false`.
5. Configurar endpoint de webhook `https://ziuhdmelctbausanmrjl.supabase.co/functions/v1/consultation-stripe-webhook` na conta **Kratelis TESTE**. Nunca gravar segredo em GitHub ou no cliente.
6. A ativação de pagamento REAL requer implementação separada, preços aprovados, testes reais de webhook/estorno e autorização expressa de operação.

## Dependências externas ainda necessárias

- **Confirmar os URLs de redirecionamento do Supabase Auth**: `https://taro-leituras.vercel.app/reservar` e `https://taro-leituras.vercel.app/consulente`. Caso contrário, os e-mails OTP podem redirecionar incorretamente.
- Publicar horários reais no painel `/consultas` antes que o público consiga reservar.
- **Confirmação automática por e-mail/SMS/WhatsApp:** exige provedor de envio e consentimento; a confirmação de status dentro do portal já funciona. Não fingir envio.
- **Teste físico NFC:** depende da chegada do ESP32, PN532 e etiquetas; o software segue preservado.
- **Videochamada:** conexão TURN pública não oferece SLA. Homologar chamada em iPhone/Android e redes móveis; para operação comercial, implantar TURN próprio ou gerenciado.
- **LGPD:** revisar política de privacidade, retenção de consultas e termos comerciais antes de divulgação ampla.

## Testes e publicação

```bash
npm test
npm run typecheck
npm run build
```

Antes de publicar a branch na `main`, conferir migração Supabase e testes RLS, visualizar Vercel Preview, confirmar autenticação do consulente e evitar cobrança sem homologação.
