# Central de marketing — validação antes de publicar

A tela /agendar cria planos com modelos editoriais locais, 30 aberturas originais em três temas, cartas da tabela cards e imagens da pasta pública. Não há chamada de IA, vídeo renderizado, sincronização contínua ou publicação sem revisão. Marca e rascunhos usam armazenamento do navegador por usuário. Não incluir dados de clientes. O cálculo de faturamento é uma simulação. Os links têm parâmetros UTM, sem atribuição automática de compra.

## Sequência de homologação em ambiente isolado

1. Suspender a rotina de envio do ambiente de testes. Conferir a fila pendente e separar contas de teste. Aplicar a migração 20261221025000_marketing_queue.sql. Se houver conflitos no mesmo minuto, resolver os registros manualmente antes de repetir a migração.
2. Instalar publish-posts com verificação JWT, mantendo a rotina suspensa. Não executar o frontend novo com o publicador global antigo. O projeto deve manter as políticas administrativas da tabela integration_settings. O publicador só lê a chave meta seguida de dois-pontos e do UUID de quem criou o post. Não copiar automaticamente a configuração global.
3. Cadastrar o vínculo individual pelo administrador para seu próprio perfil. Para outro profissional, provisionar a chave individual no servidor depois de conferir a titularidade. Não compartilhar tokens. A indicação de configuração não valida a conexão com a Meta. Verificar a versão do Graph e permissões no sandbox antes de liberar envios.
4. Subir o frontend de teste. Confirmar com dois perfis que a agenda, a configuração e os rascunhos são separados. Testar o carregamento do JPG no bucket post-media. Confirmar o horário do navegador.
5. Importar uma cópia externa por perfil. Formato JSON com origin igual a Metricool, brand e events. Cada evento tem id numérico como texto, network em minúsculas, title e when ISO com fuso. A cópia local é somente leitura e substituída integralmente. Ela não cria linhas em scheduled_posts.
6. Conferir dois disparos concorrentes com credenciais de teste e falha após a confirmação de uma rede. Verificar identificadores na rede e no histórico. Posts travados em publishing ou sem confirmação exigem reconciliação manual. Não repetir automaticamente. TikTok é manual.
7. Validar em celular e desktop. Conferir se a página externa é do profissional e acompanha os parâmetros UTM. Só ativar o cron após validar isolamento e entregas. A função processa até cinco posts vencidos por chamada.

## Reversão

Pausar cron e envios manuais. Preservar resultados e verificar entregas no provedor. Reverter o frontend somente com fila suspensa. Não restaurar envio global com fila de vários profissionais. Os dois índices e a função de disponibilidade podem permanecer até a reconciliação. Nenhum dado legado é apagado pela migração.
