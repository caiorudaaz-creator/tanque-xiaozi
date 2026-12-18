# Manual do Amiguinho 2.5 (app) + placa 6.5 ou 6.6

**Placa:** o app 2.5 funciona com a placa **6.5** que você já tem. A **6.6 é opcional**: só acrescenta o aviso de "motor parado" (seção 6). Se não quiser gravar a placa agora, pule a seção 1.

O tanque tem três cérebros que trabalham juntos:
- **Placa principal (ESP32 DevKit)**: esteiras, cabeça (servo), sensor de distância, giroscópio/acelerômetro (MPU-6050), luzes e o controle de PS3. Funciona **sozinha**, como carrinho de controle remoto.
- **ESP32-CAM**: só recebe o controle de PS3 por Bluetooth e passa para a placa pelo fio (pinos 16/17).
- **Celular (app)**: rosto, olhos, câmera, voz do XiaoZhi e a inteligência (seguir, procurar, jogos, babá, memória, mapa).

| Arquivo desta pasta | Para quê |
|---|---|
| `MANUAL.md` | este manual |
| `prompt_xiaozhi.txt` | personalidade para colar no xiaozhi.me |
| `codigo/amiguinho_v6/` | programa da placa principal (abrir `amiguinho_v6.ino`) |
| `codigo/receptor_ps3_esp32cam/` | programa do ESP32-CAM do controle |
| `codigo/GRAVAR_ESP32CAM.md` | passo a passo do ESP32-CAM novo (pinos e gravação) |
| `TanqueXiaoZhi_2.5.apk` | o app |
| `placa_amiguinho_v6_atualizar_pelo_wifi.bin` | placa 6.6 (opcional) para gravar pelo app, sem cabo (depois da 1ª gravação) |
| `esp32cam_receptor_ps3.bin` | o programa do CAM já compilado (só para quem usa esptool no endereço 0x10000; pelo Arduino IDE use a pasta `codigo`) |
| `codigos_gravacao.zip` | a pasta `codigo` inteira num arquivo só |

---

## 1. Gravar a placa principal (opcional; a primeira vez, pelo cabo)
1. Arduino IDE com a placa **esp32 (Espressif)** versão **2.0.17** (serve para as duas placas; a 3.x também compila a principal).
2. Biblioteca: **Adafruit NeoPixel** (Ferramentas > Gerenciar Bibliotecas).
3. Abra `codigo/amiguinho_v6/amiguinho_v6.ino` (todos os arquivos `.h` ficam na mesma pasta).
4. Menu Ferramentas:
   - Placa: **ESP32 Dev Module**
   - Partition Scheme: **Minimal SPIFFS (1.9MB APP with OTA)** ← é o que deixa gravar pelo Wi-Fi depois
   - Porta: a do cabo USB
5. Carregar. No Monitor Serial (115200) aparece `tanque amiguinho v6.6 pronto`.

**Atenção:** trocar o Partition Scheme apaga a calibração antiga uma vez. Refaça a calibração no app (seção 4).

### Depois: atualizar sem cabo
No app: **Menu > Configurar > Sensores > Atualizar a placa > Escolher o .bin e gravar** e escolha `placa_amiguinho_v6_atualizar_pelo_wifi.bin`. Também dá pelo navegador em `http://192.168.4.1/atualiza`.

## 2. Gravar o ESP32-CAM novo
Siga `codigo/GRAVAR_ESP32CAM.md`: placa **AI Thinker ESP32-CAM**, core **2.0.17**, biblioteca **PS3 Controller Host**, Partition **Huge APP**.
Ligação: **IO14 do CAM → pino 16 da placa**, **IO15 do CAM ← pino 17**, GND com GND, 5V com 5V. O controle não precisa ser pareado de novo.

## 3. Instalar o app e conectar
1. Instale `TanqueXiaoZhi_2.5.apk` por cima do antigo (a memória continua).
2. No celular: Wi-Fi **Tanque** (senha `tanque123`), "manter conectado", 4G ligado.
3. Abra o app. Se pedir código, cadastre em **xiaozhi.me** > Adicionar dispositivo.
4. **Personalidade**: em xiaozhi.me, nas configurações do agente do dispositivo, cole o conteúdo de `prompt_xiaozhi.txt` na introdução do personagem e salve. No app, **Menu > Configurar > Jeito dele > Personalidade** escolhe *Temperamental* (padrão) ou *Fofinho* para as falas prontas.

## 4. Primeira configuração (Menu ☰ > Configurar)
1. **Cabeça (servo)**, ANTES de tudo e com o celular já montado:
   - Arraste e solte "Mínimo" até a cabeça ficar baixa **sem encostar no batente**. Faça o mesmo com "Máximo" e "Olhando reto".
   - Deixe folga: se o servo **zumbir parado**, o limite passou do ponto; volte uns graus.
   - "Velocidade": 40 a 60°/s com o celular em cima (padrão 60). Mais devagar = menos tranco nas engrenagens de plástico.
   - "Testar o curso", depois **Salvar**.
   - A placa (6.5 ou 6.6) nunca deixa o servo passar de 15° a 165° e, se ficar parado encostado num limite por 2 s, recua 3° sozinha.
2. **Calibrar o tanque**: em **Calibrar o tanque > Começar** ele faz tudo sozinho em uns 2 minutos, pelo giroscópio: acha esteira invertida, lados trocados, força mínima, velocidade (procura uma parede) e giro. Deixe no chão com espaço em volta, de preferência perto de uma parede. A calibração com perguntas continua no mesmo lugar.
3. **Sensores > Modo distância**: distância mínima de obstáculos (8 a 100 cm). Vale para andar, passear, seguir e o controle.
4. **Controle de PS3**: confira ou troque o que cada botão faz (fica salvo na placa).

## 5. Controle de PS3 (padrão)
| Comando | Faz |
|---|---|
| Analógico esquerdo | dirige |
| Analógico direito | cima/baixo: cabeça · lados: olhos |
| R2 / L2 | acelera / freia e dá ré, pela pressão do gatilho |
| R1 (segurar) | turbo |
| L1 (segurar) | falar com o XiaoZhi |
| X | seguir você |
| Bola | parar tudo |
| Quadrado | dancinha |
| Triângulo | procurar pessoa |
| **SELECT** | **marca o alvo** (o que está no meio da câmera) e segue mantendo ele no centro: esteiras viram para os lados, a cabeça sobe e desce |
| Setas ↑ ↓ | distância mínima +5 / −5 cm (ele fala o valor) |
| Setas ← → | troca a expressão |
| START | passear sozinho liga/desliga |
| PS | babá eletrônica |
| L3 | buzina |
| R3 | cabeça no meio |
| L1 + SELECT | jogos (alterna estátua e pedra, papel e tesoura) |
| L1 + X | marca o alvo (igual ao SELECT) |
| L1 + Bola | volta para a base (antes, leve-o lá e diga "aqui é a base") |

Sem o celular, o tanque dirige, para, dança, gira, muda distância e expressão sozinho. Câmera e voz precisam do celular.
Girar o analógico sem parar deixa ele tonto; vai-e-volta rápido deixa bravo.

## 6. O que ele sente e como reage
O acelerômetro da placa e o do celular sentem o corpo dele (o primeiro que sentir fala):
- **Bateu andando**: para e reclama ("Bati em alguma coisa que eu nem vi").
- **Pancada parado**: fica bravo ("Ei! Isso doeu, sabia?").
- **Sacudida**: fica tonto ("Para de me sacudir!"); de novo, mais irritado.
- **Queda**: "Ei! Tô caindo!", e no tombo "Ai. Que tombo."
- **De lado / de cabeça para baixo**: pede para desvirar e agradece depois.
- **Empurrado ou girado com a mão**: "Ei, pra onde você tá me levando?"
- **No colo**: pede para voltar ao chão.
- **Toquinho parado**: "Que foi? Tô aqui."

Sensibilidade e liga/desliga: **Sensores > Sentir o corpo** (placa e celular separados).
Ele tem **humor**: muita pancada e sacudida deixam ele irritado por um tempo (resmunga); conversa e "gostei" acalmam.

**Confere o movimento (só com a placa 6.6, opcional):** quando manda as esteiras andarem, a placa confere pelo giroscópio se o tanque girou ou tremeu. Se não mexeu, avisa e para o que estava fazendo sozinho (dirigindo pelo controle ele só avisa). Em `/imu`: `vib` (tremor agora), `vibRep` (tremor parado), `semEfeitoVezes`.

## 7. Mais vivo sozinho (sem encher)
- Tiques a cada ~45 s a 2 min quando está à toa (bufada, desconfiado, impaciente, cochilo, olhar pro alto, meia-voltinha…). "Não gostei" logo depois faz aquele tique aparecer menos.
- **Dança inventada**: às vezes inventa passos novos. Diga "**inventa uma dança**". Se disser "**gostei**" (ou seta → do controle, se você colocar "Gostei" num botão) logo depois, ela vira favorita e volta a aparecer.
- Convida para brincar quando tem gente perto, no máximo a cada 15 minutos, e não insiste.
- Esteiras, olhos e cabeça se mexem juntos: os olhos vão na frente nas curvas, a cabeça sobe um pouco andando rápido e abaixa de ré; no fim de um giro os olhos balançam e a cabeça faz um "sim".
- Desligar: **Jeito dele** (vontades, tiques, falar sozinho).

## 8. Frases que funcionam direto
- Movimento: "gira 90 graus para a direita", "anda 1 metro", "dá ré", "meia volta", "dá uma volta", "para!"
- Velocidade e distância: "mais devagar", "mais rápido", "**fica a 40 centímetros das coisas**", "distância mínima 30 centímetros"
- Seguir e procurar: "me segue", "segue a bola", "segue isso", "procura alguém", "me procura", "cadê o Caio", "encontre a planta"
- Jogos: "vamos brincar de estátua", "pedra, papel e tesoura" (mostre a mão para a câmera)
- Dança: "faz uma dancinha", "inventa uma dança"
- Mapa: "aqui é a sala", "a árvore fica aqui", "cadê a árvore?"
- Memória: "salve na memória que…", "isso é a minha caneca", "o que é isso?"
- Babá: "liga a babá", "toca uma musiquinha", "ensina a falar papai"
- Música: "toca Anitta", "próxima", "pausa", "mais alto"

## 9. Voz e microfone
- **Uma fala por vez:** tudo o que ele fala passa por uma fila só, com a voz do XiaoZhi. Não sobrepõe e não usa mais a voz genérica do celular.
- **Porteiro de voz:** o app só manda áudio ao XiaoZhi quando ouve voz de gente. Motor, chiado e ventilador não passam. TV e outra pessoa falando passam (também são voz). Liga/desliga em **Menu > Amiguinho > Ouvido**.
- **Filtro de ruído:** corta o ronco das esteiras entre as palavras: **Amiguinho > Ouvido > Filtro de ruído** e "Força do filtro" (1 leve a 3 forte). Se cortar o começo das suas frases, use 1.
- **Memória da conversa:** ele guarda um diário do que vocês conversaram e conta um resumo ao XiaoZhi quando conecta.

## 9b. Tocar no rosto (tela)
- **Toque rápido** = cutucão (reage como um toque no corpo; vários seguidos deixam ele nervoso).
- **Arrastar o dedo** = carinho (olhos de amor, acalma; depois de uns 20 s dá sono).
- **Segurar 0,7 s** = ouvir / interromper o que ele está falando.

## 9c. Reconhecer pessoas
- "**Eu sou o Pedro**" (de frente para a câmera) grava o rosto. "**Quem sou eu?**" pergunta.
- Ele só diz o nome depois de confirmar em 3 de 5 olhadas, e o nome fica preso à pessoa enquanto ela anda. Se duas pessoas se cruzam, ele confere de novo antes de chamar pelo nome.
- Segue a pessoa pelo corpo inteiro ou pelo que aparecer (rosto, tronco, pernas).

## 10. Painel de sensores
**Menu > Configurar > Sensores**: bússola do rumo, inclinação, distância do sonar (vermelho perto do limite), trancos da placa (azul) e do celular (rosa), posição no mapa e o acelerômetro e giroscópio ao vivo.

## 11. Problemas comuns
| Problema | O que fazer |
|---|---|
| App diz "grave a placa 6.5" | a placa ainda está na 6.4: grave pelo cabo (seção 1) |
| Gravar pelo Wi-Fi dá erro | a 1ª gravação não foi com "Minimal SPIFFS": grave pelo cabo com ele |
| Esteiras não giram | A placa percebe sozinha: se mandou andar ou girar e o giroscópio não sentiu nada em 1,5 s, aparece **motor:parado** no Monitor Serial, as luzes ficam tristes e ele fala. Confira bateria dos motores, ponte L298N (12V, ENA/ENB, GND comum) e se a esteira está presa |
| Controle não responde | Monitor Serial do CAM deve mostrar "controle conectado"; confira o fio IO14 → 16 e o GND |
| Servo zumbindo parado | limite além do batente: diminua em Cabeça (servo) |
| Reage a batida sem ninguém mexer | baixe a sensibilidade em Sensores |
| Não reage a nada | aumente a sensibilidade e confira "Reage a batida…" ligado |
| Para longe demais das coisas | diminua a distância mínima (seta ↓ ou Sensores) |

## 12. Roteiro de teste no celular (faça uma vez no Galaxy A15)
Tudo foi testado no tanque virtual, mas não no celular de verdade. Confira:
1. **TV ligada / motor andando, ninguém falando:** ele não deve responder sozinho. Depois fale com ele: deve ouvir normal.
2. **Tela:** toque rápido 3 vezes seguidas (fica nervoso), depois arraste o dedo devagar (carinho, acalma), depois segure 1 s (ele para de falar e ouve).
3. **Duas pessoas:** as duas dizem "eu sou ..." e depois passam uma pela frente da outra. Ele não pode trocar os nomes.
4. **Pedido no meio de uma mexidinha:** espere ele fazer um tique sozinho e, nessa hora, diga "gira 90 graus para a direita". Ele deve girar até o fim e dizer "pronto".
5. **Conversa enquanto segue:** peça "me segue" e converse andando. A voz não pode picotar.
6. **Estátua e pedra, papel e tesoura:** "Estátua!" e "Jo, ken, pô!" devem sair na hora certa.
Se algo falhar, diga qual número e o que aconteceu.
