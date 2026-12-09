# Operacao segura, continuidade e privacidade - Tarô Leituras
Revisao tecnica: 09/12/2026. Aplicar somente ao projeto taro-leituras; nao ao Gestify ou Provisio.

## Controles e evidencias
- RLS nas tabelas publicas; auxiliar administrativo restrito a esquema nao exposto. Testar A/B, consulente, administrador e conta inativa antes de novas migrations.
- Reservas: pagamento e vinculos de cliente/sala/token controlados pelo servidor. Cancelamento so pode afetar a sala vinculada reciprocamente a reserva, profissional e consulente. Controles e testes de regressao nao substituem homologacao HTTP autenticada.
- Senhas comprometidas: verificar no painel Auth > Email e nos Advisors; manter confirmacao de email e limites Auth. CAPTCHA so habilitar apos configurar provedor gratuito e testar cadastro/login/recuperacao. Nao enviar senhas a ferramentas externas.
- NFC: JSON limitado em bytes e taxas por usuario/leitor e origem; sem segredos em logs. A origem fornecida pelo proxy nao e uma garantia absoluta de identidade. Validar dispositivo real e uso concorrente antes de ampliar.
- Chaves de rate limit sao hashes tecnicos; cron remove registros inativos ha mais de 7 dias, exceto bloqueios vigentes. Nao apagar registros de consultas ou financeiros automaticamente.

## Continuidade e recuperacao
- Pro: backups fisicos diarios (painel Database > Backups). Ultimo observado: 09/12/2026 09:41:41 UTC; verificar diariamente. Objetivo inicial RPO de ate 24h para banco, sujeito a sucesso dos backups. RTO nao homologado.
- Backups do banco NAO incluem os arquivos do Storage. Fazer copia separada dos buckets com acesso autorizado e armazenamento cifrado fora do repositorio; incluir manifest de objetos, contagem e hash. Preservar politicas, buckets, configuracoes Auth, migrations, versoes Edge e Vercel. Segredos ficam somente no gerenciador autorizado, nao no Git.
- Em incidente: registrar momento/impacto, pausar novos pagamentos se necessario, preservar evidencias e manter webhooks em operacao; nao sobrescrever producao sem autorizacao e plano.
- Recuperar preferencialmente em ambiente isolado, com rede e webhooks Live desligados. Se criar projeto adicional incorrer custo, pedir autorizacao antes. Restaurar banco, depois arquivos, validar contagens, RLS, login, leitura, agenda e conciliacao Stripe; medir RPO/RTO reais. Validar permissao para restabelecer acessos e reabrir vendas.
- Se restaurar snapshot anterior, reconciliar Stripe Live com o estado financeiro atual e reaplicar pedidos LGPD realizados apos o backup antes de reabrir acesso. Nunca reexecutar cobrancas.
- Nesta auditoria confirmou-se a existencia de backups; copia independente dos arquivos e restauracao integral ainda nao foram executadas.

## Privacidade e LGPD
- A Kratelis administra a plataforma; avaliar papeis de controlador/operador com cada profissional e contratos. Dados de consulta, nascimento, mensagens, fotos, localizacao opcional e terceiros exigem minimizacao, finalidade e base legal adequada. Nao colocar dados de consulentes em post-media publico. Fotos de sessao e chat privado ficam em buckets privados.
- Solicitar ao titular apenas dados necessarios para verificar identidade e escopo, sem pedir senha. Canal: id377585@gmail.com, conforme politica publicada.
- Registrar solicitacao e identidade verificada em ambiente restrito (nao registrar detalhes de consulta no ticket publico), responsavel, finalidade, data, decisao e comprovacao de atendimento. Confirmacao simplificada e acesso nos termos legais; resposta detalhada em ate 15 dias nas hipoteses aplicaveis. Encaminhar solicitacao ao profissional responsavel quando pertinente.
- Exportar somente dados do titular autorizado, por canal seguro; corrigir dados inexatos; tratar revogacao, bloqueio, anonimização ou exclusao conforme base legal e obrigacoes aplicaveis.
- Na exclusao, inventariar fichas, sessoes, anexos Storage, mensagens, localizacao, agenda, avaliacoes, tokens, logs e dados em fornecedores. Revogar links e sessoes quando cabivel; conferir as dependencias e backups. Preservar somente o minimo exigido para obrigacoes legais, defesa e seguranca. Nao apagar registros financeiros indiscriminadamente.
- Definir prazos de retencao por categoria com responsavel e assessoria juridica, documentar excecoes e divulgar politica. Prazo tecnico de 7 dias aplica-se somente a chaves de rate limit inativas; nao implica prazo geral para dados pessoais.
- Em incidente, avaliar risco ou dano relevante e obrigacoes de comunicacao a ANPD e titulares nos prazos aplicaveis. Nao anunciar conformidade juridica integral sem revisao.
