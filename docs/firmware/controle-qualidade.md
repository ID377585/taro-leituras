# Controle de qualidade — kit NFC
**Regra: não liberar para envio sem evidência de todos os itens obrigatórios.**

Identificação: código do kit, serial físico, versão/commit, operador, data, ambiente, resultado, evidência e assinatura de liberação. Não anexar credenciais nem UID de clientes a logs públicos.

| Grupo | Critério de aprovação |
|---|---|
| Montagem | Inspeção visual, tensão e SPI de acordo com o módulo, alimentação estável |
| Provisionamento | Token individual, kit e leitor corretos; arquivo privado protegido; sem credenciais no Git |
| Wi-Fi | Primeira rede, nova rede, troca nos dois sentidos, senha inválida, cancelamento com rede anterior disponível e indisponível, BOOT durante reconexão, reinicialização, perda de internet |
| Backend | Heartbeat autenticado; status atualizado nos dois painéis; outro leitor e token inválido negados |
| NFC | PN532 responde; leitura única por aproximação; retirada/reaproximação; leitura de cada UID; associação correta ao baralho e sessão |
| Fila | Simular perda de rede e energia; restaurar eventos com mesma chave; repetir envio sem duplicação; bloquear contexto alterado; não confirmar perda silenciosa |
| OTA | Assinatura válida; adulteração, leitor diferente e downgrade rejeitados; interrupção durante download; tamanho excedido; atualização válida na partição inativa |
| Rollback | Novo firmware falha no autoteste ou reinicia antes da confirmação; versão anterior volta sem perda de configuração |
| Segurança física | Secure Boot, flash encryption e NVS encryption verificados em placa de homologação; chave de assinatura fora do repositório |
| Aceite | Todas as cartas conferidas, instruções entregues, ativação exclusiva e evidência de teste |

V0.3.5: 19/19 cenários de conectividade históricos concluídos na placa, em versões sucessivas. PN532 não montado; não declarar leitura ou gravação NFC aprovada. V0.4.0: repetir regressões Wi-Fi após mudanças; não instalar no protótipo de referência até homologar em ambiente isolado.
