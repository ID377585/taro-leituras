# Homologação de segurança física: bloqueio de produção
Equipamento de referência: ESP32-D0WD-V3, revisão 3.1, 4 MB de Flash.
Leitura de eFuses de 13/12/2026: FLASH_CRYPT_CNT=0, ABS_DONE_0=0, ABS_DONE_1=0, JTAG não bloqueado. Nenhuma gravação de eFuse realizada.
Tabela atual: NVS 0x9000/0x5000; otadata 0xe000/0x2000; app0 0x10000/0x140000; app1 0x150000/0x140000; SPIFFS 0x290000/0x160000; coredump 0x3f0000/0x10000. Não existe partição nvs_keys.

## Critérios obrigatórios para unidade comercial
- Usar uma unidade separada sem credenciais reais, e uma fonte estável.
- Construir o aplicativo e o bootloader com um ESP-IDF compatível com a versão Arduino usada; validar os símbolos de configuração efetivamente resolvidos pelo Kconfig e as imagens assinadas, não apenas editar macros C++.
- Secure Boot V2 (suportado pela revisão 3), Flash Encryption e NVS Encryption; acrescentar uma partição data/nvs_keys de pelo menos 4 KiB, marcada encrypted. Recalcular offsets e espaço do bootloader assinado, duas partições OTA e margens de tamanho. Não aplicar a tabela experimental à placa de referência.
- Gerar e custodiar chave de assinatura de Secure Boot separadamente da chave ECDSA do manifesto OTA; usar política de recuperação e chaves individuais por unidade.
- Ensaiar primeiro em modo de desenvolvimento em uma unidade descartável, incluindo boot de imagem válida, tentativa de imagem inválida, autenticação de armazenamento, perda de energia, atualização OTA e rollback. Confirmar leitura de eFuses após cada etapa.
- Somente com os testes concluídos, aprovação de fabricação e chaves de recuperação protegidas, habilitar modo de produção. Não executar comandos de gravação irreversível em uma unidade de referência que contém segredos.
- Firmware comercial deve impedir OTA se Flash Encryption, Secure Boot ou partição NVS Keys não estiverem ativos/configurados. O estado informado no heartbeat não substitui inspeção de fábrica.
- A placa existente e os backups privados não são criptografados em repouso pelo hardware. Não publicar os backups; restringir acesso e rotacionar as credenciais antes da entrega comercial.

Referências oficiais:
- https://docs.espressif.com/projects/esp-idf/en/stable/esp32/security/flash-encryption.html
- https://docs.espressif.com/projects/esp-idf/en/stable/esp32/security/secure-boot-v2.html
- https://docs.espressif.com/projects/esp-idf/en/stable/esp32/api-reference/storage/nvs_encryption.html
- https://docs.espressif.com/projects/esp-idf/en/stable/esp32/api-reference/system/ota.html

## Preparacao e testes offline — segunda rodada
A tabela candidata firmware/factory/partitions-secure-v2.csv foi gerada e validada pelo gen_esp32part.py com --secure v2, 4 MB e offset de tabela 0x10000. Ela mantem duas aplicacoes de 0x140000, NVS e nvs_keys de 4 KiB. A tabela e candidata: o bootloader com as opcoes ESP-IDF definitivas ainda deve ser compilado e sua assinatura/tamanho verificados.
Uma imagem de bancada recebeu assinatura Secure Boot V2 RSA-3072 com chave efemera. espsecure verificou assinatura, rejeitou uma imagem alterada e produziu um arquivo de 1.110.016 bytes dentro do slot. Criptografia Flash AES-256 e descriptografia offline produziram os bytes originais. Isso nao comprova ativacao fisica, nem substitui a validacao NVS e o boot real de uma placa de fabricacao. Nenhum eFuse queimado. Nenhuma chave de teste e chave comercial.
