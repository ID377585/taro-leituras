# Agenda por calendário — Tarô Leituras

## O que muda
A página `/reservar` sempre apresenta um calendário mensal. O consulente pode escolher uma data e:

- **Horário já publicado:** selecionar um horário ainda livre e solicitar a reserva habitual.
- **Dia sem horários publicados:** indicar um horário em múltiplos de 30 minutos e duração de 30, 60 ou 90 minutos. Esse pedido entra como `requested` em `consultation_date_requests`.

Datas não publicadas **não são afirmadas como disponibilidade confirmada**. O cliente só recebe uma reserva confirmada quando um profissional aprova.

## Aprovação
Em `/consultas`, a seção **Datas e horários sugeridos** mostra solicitações pendentes, nome, e-mail e horário em fuso de Brasília. O profissional pode:
- Confirmar e criar a reserva com transação atômica no PostgreSQL por `confirm_calendar_request` (valor opcional, sem cobrança automática).
- Recusar a data: o consulente recebe status atualizado em sua área.

Após a aprovação, o sistema cria `consultation_slots` e `consultation_bookings`, marca a reserva `confirmed`, registra a linha do tempo e retira a data/hora da lista de horários livres. Horários publicados também ficam indisponíveis automaticamente quando reservados.

## Segurança e limites
- Requer sessão Supabase Auth e perfil ativo para enviar a solicitação.
- O e-mail e dono são fixados pelo banco, não pelo navegador.
- Limites: mínimo de 2 horas de antecedência, máximo de 180 dias, intervalo de 30 minutos e **3 solicitações pendentes por usuário**.
- RLS restringe leitura/cancelamento ao dono e aos profissionais ativos; alterações de datas/identidade são bloqueadas.
- A confirmação é função `SECURITY INVOKER`, com `GRANT EXECUTE` somente a `authenticated` e checagem interna do papel profissional.
- Solicitações e seus dados privados não são divulgados publicamente.
- Nenhuma chave service-role ou token de pagamento no navegador.
- O Stripe **Kratelis** segue sem cobrança real habilitada; nenhum contato com Stripe Provisio.

## Testes
```bash
npm test
npm run typecheck
npm run build
```

Homologação SQL (em transação revertida): criar solicitação, confirmar, garantir novo booking confirmado e slot não reservável, cancelar outra solicitação, comprovar que segundo usuário não vê as solicitações.

## Configuração operacional
O profissional não precisa mais cadastrar todos os dias antecipadamente. Para abertura automática de horários (sem confirmação individual), será necessário estabelecer dias e horas de atendimento, intervalos de descanso e política de duração — esta entrega **não inventa** tais regras.

Envio automático externo por e-mail/WhatsApp continua dependendo de provedor validado. O status dentro do portal é atualizado pelo Supabase Realtime.
