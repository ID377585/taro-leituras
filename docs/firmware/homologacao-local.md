# Homologação local NFC — 13/12/2026
Ambiente isolado: Supabase local, projeto taro-nfc-fixture-local, porta API 55431, banco descartável com dados fictícios. Nenhuma migration ou deploy em produção.
A reconstrução integral falhou na migration 20261205142542 porque public.session_cards não existe; os pré-requisitos históricos do banco não estão integralmente versionados. Não confundir o laboratório NFC com uma réplica completa da produção.

## Reproduzir o laboratório
Criar diretório descartável separado; usar scripts/nfc-lab/prerequisites.fixture.sql como primeira migration, seguida das migrations NFC inicial, provisionamento comercial, correção da ativação, rate limit e as duas novas migrations NFC. Copiar apenas nfc-ingest, nfc-kit, nfc-firmware e _shared. Configurar project_id e portas independentes. Iniciar Supabase local. Nunca vincular este laboratório ao projeto hospedado. Criar usuários e leitores fictícios, gerar chaves efêmeras e usar apenas artefatos sem segredos de produção.
Apenas no laboratório, habilitar NFC_OTA_ENABLED=true no runtime. Usar Storage privado local, manifesto assinado e imagens específicas para o leitor fictício. Testar scripts/nfc-lab/checks.sql no banco descartável; o script abre e reverte a transação.

## Evidências observadas
- 7 migrations do laboratório aplicadas, incluindo fixture e ambas as novas migrations.
- Coluna diagnostics jsonb; constraint rejeitou array; campos inesperados no heartbeat não persistidos.
- 4 políticas RESTRICTIVE para anon/authenticated em storage.objects. SELECT/INSERT/UPDATE bloqueados mesmo com política permissiva de teste. A tentativa de DELETE por SQL foi impedida também pelo trigger de proteção do próprio Storage; não equivale a teste DELETE via API.
- Heartbeat autenticado HTTP 200; credencial inválida HTTP 401; escopo de evento divergente HTTP 409; evento simulado HTTP 201; repetição HTTP 200 duplicate=true, uma única linha persistida.
- nfc-kit, nfc-ingest e nfc-firmware sem credenciais HTTP 401. Fluxo autenticado de criação de kit não homologado nesta etapa.
- nfc-firmware sem release HTTP 404; manifest e imagem privados via Edge + proxy TLS HTTP 200, comparação byte a byte e assinatura verificadas; sequência divergente HTTP 409; artefato inválido HTTP 400.
- Correção da migration de bucket preexistente: torna o bucket privado explicitamente, em vez de ignorar conflito; teste transacional aprovado.
- A confirmação de leitura física, isolamento integral do banco e segurança de fabricação continuam sujeitas a validação específica.

## Ensaio físico da OTA
A leitura da Flash em velocidades altas não foi confiável; a cópia de NVS/otadata e app1 foi obtida a 115200 bps. O binário privado V0.3.5 em app0 foi confirmado por digest diretamente na Flash. A placa possui dois slots de 1.25 MiB.
Com firmware de bancada seq 400 e identidade fictícia, o ESP32 conectou-se ao Wi-Fi e enviou heartbeat HTTPS 200 ao laboratório. A função Edge serviu manifesto e imagem assinada seq 401 (200). O cliente rejeitou a imagem como incompleta; não houve boot seq 401, nem confirmação. O rollback após um novo boot não foi ensaiado.
A rotina de download foi revisada para usar HTTPClient.writeToStream com um sink que controla tamanho, hash, escrita OTA, prazo e cancelamento; logs de progresso e falha foram adicionados. Revisão compilada, mas não homologada fisicamente. OTA comercial continua bloqueada.
O procedimento de recuperação restaura o aplicativo V0.3.5, app1 e NVS/otadata a partir de backups privados; nunca altera eFuses ou o bootloader.
