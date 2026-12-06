# Tanque XiaoZhi (app Android)

O celular vira o rosto e a voz do tanque. Você conversa com o XiaoZhi e ele pode mandar o tanque
andar, virar, parar, ligar modos (Brincar, Siga, Fuja...), fazer manobras, dancinha, mudar a expressão,
mexer a cabeça, ligar a lanterna e jogar Jokenpô. Funciona com o firmware `tanque_celular_v4`, sem mudar nada nele.

## Como instalar
1. No celular, abra a página **Releases** deste repositório (logado no GitHub) e baixe `TanqueXiaoZhi.apk`.
2. Toque no arquivo e permita "instalar apps desta fonte".
3. Na primeira vez, aceite o microfone.

## Como usar
1. Ligue o tanque. No celular, conecte no Wi-Fi **Tanque** (senha `tanque123`). Se o Android disser
   "sem internet", escolha **manter conectado**. Deixe os **dados móveis (4G) ligados**.
2. Abra o app e toque em **Falar**.
3. Na primeira vez aparece um código de 6 números: entre em **xiaozhi.me**, crie um agente,
   toque em **Adicionar dispositivo** e digite o código. Dica: no agente, escolha o idioma/voz em
   português e escreva no "papel" algo como: *"Você é o Amiguinho, um tanque robô. Fale português do Brasil.
   Use as ferramentas self.tanque.* para se mexer quando pedirem."*
4. Fale! Ex.: "anda pra frente", "gira pra direita", "faz uma dancinha", "fica feliz", "vamos jogar jokenpô",
   "liga a lanterna", "modo siga", "para!".

Botões: **PARA** para o tanque na hora; 🎮 abre o controle antigo (192.168.4.1) no navegador; ⚙ ajustes e registro.

## Como funciona
- O app fala com o servidor XiaoZhi pelo protocolo WebSocket do projeto xiaozhi-esp32 (áudio Opus 16 kHz,
  quadros de 60 ms) e se apresenta como um dispositivo com ferramentas MCP (`self.tanque.*`).
- Quando a IA chama uma ferramenta, o app chama as rotas HTTP do ESP32 (`/j`, `/m`, `/man`, `/emo`, `/voz`, `/jk`, `/cab`, `/ant`, `/st`).
- O XiaoZhi vai pelo 4G e o tanque pelo Wi-Fi ao mesmo tempo.
- O app guarda um ID de dispositivo próprio (um MAC inventado), que aparece nos Ajustes.

## Código
- `app/src/main/assets/www/` — a tela, o rosto, o áudio e o protocolo (JavaScript).
- `app/src/main/java/.../MainActivity.java` — a casca Android (WebSocket, redes, microfone).
- Cada envio para `main` gera um APK novo automaticamente (aba Actions → Releases).
