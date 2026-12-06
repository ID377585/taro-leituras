# NFC — homologação

Este módulo é deliberadamente separado da aplicação principal. A migração cria
as tabelas, RLS, trigger transacional e publicação Realtime; as Edge Functions
são o único lugar que usa `SUPABASE_SERVICE_ROLE_KEY`.

Embora este documento descreva o fluxo de homologação, a migração foi aplicada
diretamente no projeto `taro-leituras` conforme autorização explícita. Faça
backup e revisão antes de repetir o comando em outro ambiente.

## Ordem segura

1. Crie ou selecione um projeto/branch Supabase de homologação.
2. Rode `supabase db push` somente com esse projeto linkado, após conferir `supabase db diff`.
3. Publique `nfc-admin` com JWT ligado e `nfc-ingest` com verificação JWT da plataforma desligada:

```bash
supabase functions deploy nfc-admin --project-ref SEU_REF_TESTE
supabase functions deploy nfc-ingest --no-verify-jwt --project-ref SEU_REF_TESTE
```

4. Defina `ALLOWED_WEB_ORIGINS` na função administrativa e os segredos padrão do Supabase.
5. No painel autenticado, crie um leitor. Guarde `token_once` somente no gerenciador de segredos.
6. Associe um UID sintético à carta, selecione uma sessão viva e execute:

```bash
export NFC_READER_ID='...'
export NFC_READER_TOKEN='...'
export NFC_INGEST_URL='https://SEU_REF_TESTE.supabase.co/functions/v1/nfc-ingest'
python3 scripts/simulate_scan.py --uid 04AA1122334455
python3 scripts/simulate_scan.py --uid 04AA1122334455 --event-key 00112233445566778899AABBCCDDEEFF
python3 scripts/simulate_scan.py --uid 04AA1122334455 --event-key 00112233445566778899AABBCCDDEEFF
```

O segundo envio com a mesma `event_key` deve retornar `duplicate=true`; a
segunda leitura da mesma carta deve resultar em `repeat`, sem nova linha em
`session_cards`. Use `scripts/verify_schema.sql` para a verificação estrutural.

## Hardware

O firmware usa SPI: PN532 `VCC/GND/SCK/MISO/MOSI/SS` em ESP32 `3V3/GND/18/19/23/5`.
Copie os arquivos de configuração de exemplo, preencha somente com valores de
homologação e substitua `ca_roots.h` pelo CA raiz correto. Nunca use
`setInsecure()`, nunca grave token no Git e não energize a placa antes de
conferir a serigrafia e o seletor SPI do módulo real.

```bash
cp firmware/include/device_config.example.h firmware/include/device_config.h
cp firmware/include/ca_roots.example.h firmware/include/ca_roots.h
pio run -d firmware -e esp32dev
```

O build do firmware não valida Wi-Fi, TLS ou a pinagem física. Upload e teste
de leitura só devem ocorrer depois da conferência elétrica.
