# OTA, rollback e segurança de fábrica — V0.4.0 candidata

## Preservação
O firmware de referência V0.3.5 está na branch firmware/wifi-v035-homologado, PR 58. A candidata V0.4.0 não deve substituir a referência até homologação. Os binários atuais contêm credenciais individuais e não podem ser publicados em GitHub Releases, Vercel ou buckets públicos.

## Provisionamento
Na administração, crie um kit e baixe o pacote privado de uso único. Em uma estação de fábrica autorizada:
python3 scripts/provision_nfc_kit.py /caminho/kit-provision.private.json --expected-url https://SEU_PROJETO.supabase.co/functions/v1/nfc-ingest --check
Remova --check para gerar device_config.h com permissão 0600; não sobrescreve um arquivo existente. Use uma cópia de trabalho por kit. Instale uma CA autêntica em ca_roots.h e grave apenas após conferência de identidade/porta. Na primeira importação, use --flash-port /dev/cu.usbserial-XX para compilar e gravar após digitar o código do kit. O script não sobrescreve configuração existente. Não envie esse arquivo ou binário a terceiros. Código de ativação e PIN são entregues separadamente.

## Assinatura e entrega
Use uma chave ECDSA P-256 em armazenamento offline controlado, com acesso restrito e backup protegido. A chave pública aprovada deve ser compilada em ota_public_key.h; nunca grave a chave privada no ESP32. O manifesto canônico TARO-OTA-1 contém reader_id, sequência inteira crescente, tamanho, SHA-256 e assinatura DER em hexadecimal. Use scripts/sign_nfc_release.py sign e verify. O binário precisa ter a mesma sequência compilada e a identidade do leitor.
Storage privado: nfc-firmware-private/<reader-id>/<sequencia>.bin e <reader-id>/current.manifest. O operador publica primeiro a imagem, verifica o hash, e só depois atualiza o manifesto. Não sobrescreva imagens já assinadas. Não habilite o endpoint antes de testar autenticação, isolamento, rate limit e política RLS. NFC_OTA_ENABLED deve permanecer ausente/falso. O firmware também exige TARO_OTA_ENABLED, TARO_RELEASE_SEQUENCE e TARO_OTA_ENDPOINT configurados em device_config.h; TARO_OTA_BENCH_ONLY somente para placa descartável de teste. O endpoint nunca fornece URL pública de firmware.
A atualização ocorre sem sessão ativa, com fila vazia e sensor respondendo. A imagem é gravada na partição inativa e só selecionada após verificação da assinatura e hash. Rejeição, interrupção, tamanho errado e falha HTTP não mudam a partição ativa.

## Rollback
Exigir bootloader compilado com CONFIG_BOOTLOADER_APP_ROLLBACK_ENABLE, duas partições OTA e teste físico de reinício antes do autoteste. A sequência selecionada é persistida antes de mudar a partição de boot; após rollback, o mesmo release não é aplicado novamente automaticamente. O firmware marca a imagem válida somente após heartbeat autenticado, sensor respondendo e armazenamento íntegro; caso contrário tenta rollback após 180 s, desde que o bootloader suporte. Não executar atualização em consulta ativa. O recurso ainda exige teste real de queda de energia, bootloop e rollback.

## Credenciais e segurança física
Arquivos de provisionamento são restritos e excluídos do Git. HTTPS com CA, token por leitor e bucket privado protegem trânsito e distribuição. **Isso não equivale a criptografia em repouso no ESP32.** A configuração Arduino atual não demonstra NVS Encryption ou Secure Boot ativos. Não armazenar uma chave de criptografia fixa ao lado do segredo. Antes da produção, preparar build ESP-IDF compatível com Secure Boot + flash encryption + NVS encryption, validar chave de recuperação, partições e cadeia de boot, e homologar em uma placa separada. Só então autorizar programação irreversível de eFuses conforme documentação Espressif e procedimento de fábrica. A OTA comercial bloqueia operação sem flash/NVS encryption. O protótipo V0.3.5 permanece intacto.

## Fila persistente
NVS armazena até 12 eventos; grava antes de aceitar a leitura e remove após resposta de sucesso. Evento contém chave estável e escopo proprietário/sessão recebido no heartbeat autenticado. Sem escopo conhecido, não há captura confiável; após reinício offline, aguardar primeiro heartbeat. Mudança de escopo ou erro 409 bloqueia a fila sem descartá-la; suporte deve reconciliar os eventos antes de liberar o leitor. O endpoint legado rejeita o novo formato sem UID legado. Não confundir compilação com teste de queda de energia; ainda falta validação física e procedimento administrativo de reconciliação.
