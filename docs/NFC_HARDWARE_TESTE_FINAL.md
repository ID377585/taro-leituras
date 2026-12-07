# Tarô Leituras — conclusão do teste ESP32 / PN532 / Supabase / teleprompter

> **Atenção:** este roteiro só valida o hardware quando ele estiver fisicamente montado.
> A compilação do firmware ou um teste SQL isolado não comprovam leitura NFC real.

## Estado de segurança

- Leitor existente: `5e4fd9ed-5bc8-48c5-9462-735c3fa9f91e`.
- Token individual: arquivo local `~/.config/taro-leituras/nfc/esp32_reader_token` (nunca copie para GitHub/Chat).
- HTTPS: certificado CA em `firmware/include/ca_roots.h`, ignorado pelo Git.
- Comunicação: `nfc-ingest` valida o token e usa trigger transacional para `session_cards`.
- O uso diário não precisa do MacBook. O Mac é usado apenas para gravação inicial ou atualização do firmware.

## 1. Inspecionar o material antes de ligar

Confirmar **o modelo real** do ESP32, do PN532 e os 4 ou 6 terminais do módulo. O sketch usa **SPI** e os GPIOs seguintes:

| PN532 SPI | ESP32 |
|---|---|
| SCK | GPIO18 |
| MISO | GPIO19 |
| MOSI | GPIO23 |
| SS/CS | GPIO5 |
| GND | GND |
| Alimentação | Conferir a serigrafia e o datasheet da placa real; usar 3V3 apenas se a breakout aceitar 3V3 |

Os sinais SPI do ESP32 são 3,3 V. Não energize com tensão desconhecida e não conecte pinos de 5 V diretamente aos GPIOs. Se o PN532 tiver chaves ou jumpers de modo, escolha **SPI** conforme o fabricante. Ligue apenas após conferir as conexões.

## 2. Configurar o firmware no terminal do Mac

Na raiz do repositório:

```bash
python3 scripts/setup_nfc_device.py --check
python3 scripts/setup_nfc_device.py --configure
python3 scripts/setup_nfc_device.py --check
```

O comando `--configure` solicita o SSID da rede **Wi-Fi 2,4 GHz** e a senha localmente no Mac, sem exibi-la. Obtém o token existente do arquivo protegido e grava `device_config.h` com permissão privada. Nunca cole credenciais em um chat ou screenshot. O comando `--check` mostra se falta certificado, porta USB ou configuração.

## 3. Conectar por USB, gravar e inspecionar

Com as conexões elétricas verificadas e o ESP32 ligado por USB:

```bash
python3 scripts/setup_nfc_device.py --flash
```

O script exige a porta serial correta e a confirmação **GRAVAR** antes do upload. Se houver mais de uma porta, forneça `--port /dev/cu.usbserial...`. Abra um monitor serial a 115200 bauds (exemplo):

```bash
~/.platformio/penv/bin/pio device monitor -b 115200
```

Mensagens esperadas após testar com o PN532:
- `PN532 OK: fw ...` — a comunicação SPI com o módulo foi confirmada
- `WIFI OK` — conectividade Wi-Fi alcançada
- `NFC UID DETECTADO: ...` — identificador verdadeiro da etiqueta lido
- `NFC ENVIADO ... HTTP 201` — evento aceito pelo endpoint

Nunca marque essa etapa como aprovada apenas porque o build passou.

## 4. Vincular etiquetas às cartas pelo celular

1. Abra `https://taro-leituras.vercel.app/nfc` com usuário autenticado.
2. Selecione **ESP32 PN532 - Estojo Taro Leituras**. Não crie outro leitor.
3. Aproxime uma etiqueta real do PN532 **sem sessão ativa**. A API ainda registra o UID (`no_session`).
4. No painel **Etiquetas detectadas**, clique **Usar UID**, escolha a carta correta e **Associar**.
5. Etiquete a carta fisicamente e repita para as outras 77 cartas. Cada carta deve ter um único UID para esse proprietário.

## 5. Comprovar a exibição ao vivo

1. Crie **Nova leitura → Uma Carta** para um cliente de teste sem dados reais.
2. Mantenha essa leitura **ativa**.
3. No painel `/nfc`, escolha a sessão aberta no leitor e clique em **Salvar sessão**.
4. Abra a sala do tarólogo/teleprompter para a mesma leitura.
5. Aproxime a etiqueta vinculada ao PN532. O servidor deve registrar `mapped`, inserir **uma** linha em `session_cards` e a sala deve exibir a narração da carta automaticamente via Realtime.
6. Retire a etiqueta, aproxime novamente e confirme `repeat` e ausência de uma segunda carta.
7. Recarregue a sala: a carta deve persistir. Se o Wi-Fi cair, reconecte e retorne à sala; o teleprompter busca eventos perdidos.

**Evidências para fechar a homologação:** foto das placas conectadas; `PN532 OK`; UID real; status de envio HTTP; evento `mapped`; teleprompter exibindo a carta sem intervenção; `repeat` sem duplicar; persistência após recarregar.

## 6. Falhas frequentes

- **Sem porta serial:** cabo apenas para carga, driver CH340/CP2102 não reconhecido, USB sem conexão ou placa desligada.
- **PN532 não encontrado:** chave SPI incorreta, fios trocados, alimentação não compatível.
- **HTTP 401/403:** token/ID do leitor inválido ou leitor desativado.
- **HTTP 5xx:** verificar Edge Function, sessão autorizada, trigger e logs do Supabase.
- **Leitura recebida mas carta não aparece:** confirmar sessão `live`, associação UID, publicação Realtime, login e reabrir a sala.
- **Wi-Fi não conecta:** rede 5 GHz apenas, senha incorreta ou sinal fraco.
