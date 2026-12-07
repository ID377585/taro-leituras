# Firmware do kit NFC — fluxo comercial

O comprador não precisa editar código nem conhecer credenciais do Supabase.

## Antes do envio
1. Crie o kit em **Admin → Kits**.
2. Grave no ESP32 os valores gerados uma única vez.
3. Mapeie todas as cartas.
4. Verifique o baralho no painel.
5. Envie o código de ativação e o PIN local junto com o kit.

## Primeiro uso
1. O profissional entra com seu usuário e senha.
2. Abre **Meu kit / NFC** e ativa o código.
3. Liga o kit.
4. No celular, conecta em `TaroKit-XXXXXX`.
5. Informa o PIN do kit e escolhe o Wi-Fi ou hotspot.
6. O leitor aparece online na plataforma.

## Troca de Wi-Fi
O dispositivo memoriza até 5 redes. Se nenhuma estiver disponível, abre o modo de configuração. Para abrir manualmente, segure **BOOT por 4 segundos** e acesse `http://192.168.4.1`.

Redes públicas que exigem login/aceite em uma página externa podem não funcionar diretamente no ESP32; nesses casos use um Wi-Fi comum ou hotspot do celular.

## Segurança
A senha pessoal nunca vai para o ESP32. O leitor usa token próprio. O código de ativação é de uso único e a transferência exige reset administrativo.
