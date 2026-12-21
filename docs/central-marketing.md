# Central de marketing — validação antes de publicar

A tela /agendar cria planos com modelos editoriais locais, 30 aberturas originais em três temas, cartas da tabela cards e imagens da pasta pública. A geração local é independente da integração opcional de IA. Há exportação de vídeo sem áudio e leitura de agenda externa com a aba aberta. A programação interna exige revisão. Marca e rascunhos usam armazenamento do navegador por usuário. Não incluir dados de clientes. O cálculo de faturamento é uma simulação. Os links UTM são associados às reservas de horários publicados na mesma sessão de navegador. O relatório usa o estado de pagamento registrado, sem comprovar causalidade.

## Sequência de homologação em ambiente isolado

1. Suspender a rotina de envio do ambiente de testes. Conferir a fila pendente e separar contas de teste. Aplicar em ordem 20261221025000_marketing_queue.sql e 20261221040000_helena_planner.sql. Se houver conflitos no mesmo minuto, resolver os registros manualmente antes de repetir a migração.
2. Instalar publish-posts com verificação JWT, mantendo a rotina suspensa. Não executar o frontend novo com o publicador global antigo. O projeto deve manter as políticas administrativas da tabela integration_settings. O publicador só lê a chave meta seguida de dois-pontos e do UUID de quem criou o post. Não copiar automaticamente a configuração global.
3. Cadastrar o vínculo individual pelo administrador para seu próprio perfil. Para outro profissional, provisionar a chave individual no servidor depois de conferir a titularidade. Não compartilhar tokens. A indicação de configuração não valida a conexão com a Meta. Verificar a versão do Graph e permissões no sandbox antes de liberar envios.
4. Subir o frontend de teste. Confirmar com dois perfis que a agenda, a configuração e os rascunhos são separados. Testar o carregamento do JPG no bucket post-media. Confirmar o horário do navegador.
5. Importar uma cópia externa por perfil. Formato JSON com origin igual a Metricool, brand e events. Cada evento tem id numérico como texto, network em minúsculas, title e when ISO com fuso. A cópia local é somente leitura e substituída integralmente. Ela não cria linhas em scheduled_posts.
6. Conferir dois disparos concorrentes com credenciais de teste e falha após a confirmação de uma rede. Verificar identificadores na rede e no histórico. Posts travados em publishing ou sem confirmação exigem reconciliação manual. Não repetir automaticamente. TikTok é manual.
7. Validar em celular e desktop. Conferir se a página externa é do profissional e acompanha os parâmetros UTM. Só ativar o cron após validar isolamento e entregas. A função processa até cinco posts vencidos por chamada.

## Reversão

Pausar cron e envios manuais. Preservar resultados e verificar entregas no provedor. Reverter o frontend somente com fila suspensa. Não restaurar envio global com fila de vários profissionais. Os dois índices e a função de disponibilidade podem permanecer até a reconciliação. Nenhum dado legado é apagado pela migração.

## Integrações e limites do piloto

- Instalar helena-marketing com validação JWT, origens permitidas e configuração por profissional no servidor. Em integration_settings usar a chave helena seguida de dois-pontos e do UUID do profissional. A tabela deve manter acesso administrativo restrito. As propriedades metricool_token, user_id e blog_id identificam a conexão. Confirmar titularidade antes de cadastrar. A API requer plano elegível. A conexão do ChatGPT não fornece a credencial do aplicativo.
- Ativar a sugestão de texto apenas mediante configuração de HELENA_OPENAI_KEY e HELENA_OPENAI_MODEL em secrets do servidor e allow_ai booleano verdadeiro no vínculo individual. Limite de dez requisições diárias por profissional, inclusive tentativas. Validar custos antes de habilitar. A sugestão não é enviada automaticamente.
- A sincronização consulta até 31 dias uma vez por hora enquanto a página estiver aberta. O limite é 60 chamadas diárias por perfil. Falhas pausam a integração e preservam a última cópia. Verificar o fuso e a paginação da marca real antes de habilitar. Para marcas sem API, importar JSON manualmente.
- O cron helena-week consulta apenas horários internos a cada hora, com consentimento individual. A aba Planner combina os dias livres com o espelho local para preparar rascunhos. A rotina externa do piloto no ChatGPT é independente. Usar um único responsável pelo agendamento por perfil para evitar duplicação entre provedores.
- Os relatórios de 30 dias consideram o profissional do horário reservado. O campo de origem é uma indicação declarada pelo navegador. Links abertos em outro dispositivo, sugestões de horário e contatos via mensagem podem ficar sem atribuição. Os totais em reais usam somente pagamento marcado como paid em BRL. Separar sandbox e produção.
- A exportação de vídeo local exige MediaRecorder, aba visível e suporte a MP4 ou WebM. Testar no dispositivo final. A camada de vídeo não produz locução.
- Para suspender em homologação, desligar sincronização e planejamento, desativar o agendamento helena-week e a função opcional, mantendo os dados para conciliação. O processo externo de marketing é independente e precisa ser pausado separadamente.

## Agenda externa por perfil

Aplicar também 20261221043000_helena_external_calendar.sql. A tabela helena_external_calendar recebe cópias por proprietário, somente leitura para o profissional ativo. Não armazena credenciais e não é uma fonte de envio. Uma importação ou sincronização mais recente no navegador tem prioridade sobre a cópia inicial. Validar sempre o horário da captura antes de interpretar itens pendentes. As postagens permanecem sob controle do provedor de origem.
