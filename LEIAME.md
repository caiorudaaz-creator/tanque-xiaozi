# Amiguinho 2.0 (tanque + celular)

O celular é o rosto, os olhos e a voz do tanque. A placa ESP32 (firmware `amiguinho_v6`) cuida das esteiras,
do rosto (servo), do sonar, do giroscópio, das luzes e do controle de PS3. O app conversa com o XiaoZhi
(o "amiguinho") e manda a placa se mexer.

## Instalar
1. **Placa**: abra `firmware/amiguinho_v6/amiguinho_v6.ino` no Arduino IDE (placa "ESP32 Dev Module",
   biblioteca **Adafruit NeoPixel**) e grave. Os pinos são os mesmos de antes.
2. **App**: baixe `TanqueXiaoZhi.apk` da página Releases e instale por cima do antigo.
3. No celular, conecte no Wi-Fi **Tanque** (senha `tanque123`), escolha "manter conectado" e deixe o 4G ligado.
4. Abra o app. Na primeira vez aparece um código: em **xiaozhi.me**, "Adicionar dispositivo", digite o código.
5. Menu ☰ > Configurar > **Calibrar o tanque** (um assistente só: esteiras, giroscópio, força, rosto, sonar, velocidade, giro).

## O que ele faz
- Conversa sempre ligada. Fala antes de agir e não repete a mesma frase.
- Gira pelo giroscópio (90° é 90°), anda distâncias em cm e para sozinho antes de bater.
- Segue você, uma parte do corpo (mão, pé, rosto) ou uma coisa (bola, gato...): o rosto (servo) centraliza
  em cima/embaixo e o pescoço (esteiras) esquerda/direita.
- Mapa: "a árvore de Natal fica aqui", "aqui é a sala", "cadê a árvore de Natal?" (vai até lá, desviando).
- Memória permanente: pessoas (rosto e o que contaram), lugares e fatos. Cópia em Downloads/Amiguinho.
- Vontades: olha para quem está perto, cumprimenta quem conhece, fica curioso, passeia quando está entediado,
  reclama quando pegam no colo, avisa da bateria fraca.
- Spotify (toca e dança no ritmo) e casa inteligente Tuya / Smart Life.

## Código
- `app/src/main/assets/www/js/` — o app (um módulo por assunto: `voz`, `comandos`, `acoes`, `tanque`, `visao`,
  `seguir`, `mapa`, `memoria`, `vontades`, `musica`, `tuya`, `calibracao`, `menu`, `rosto`).
- `app/src/main/java/.../` — a casca Android: `MainActivity` (tela), `Ponte` (o que a página pede),
  `Redes` (Wi-Fi do tanque + internet), `Voz` (toca a voz), `Musica` (Spotify), `Arquivos` (cópias).
- `firmware/amiguinho_v6/` — a placa, um arquivo por parte.
- `firmware/simulador/` — o tanque virtual (a placa de verdade rodando no PC) e os testes da placa.
- `testes/teste_app.mjs` — testa o app inteiro no tanque virtual com um XiaoZhi de mentira.

## Testar no PC
```
cd firmware/simulador && ./compila.sh && python3 testes/teste_placa.py
cd ../../testes && npm i && node teste_app.mjs
```
