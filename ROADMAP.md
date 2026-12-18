# Roadmap do Amiguinho

## 2.0 — escrito do zero (placa v6 + app novo) ✅ 08/12/2026
Pedido do Caior: código novo, coerente, sem sobreposições, nos dois (placa e app), testado no ambiente virtual.

| Parte | Status | Como foi testado |
|---|---|---|
| Placa v6: um controlador de movimento só, giros pelo giroscópio (qualquer posição de montagem), anda reto segurando o rumo, PWM dentro da calibração | ✅ | tanque virtual: giros ±90/180/360 com erro < 2°, reto com desvio < 2 cm |
| Placa v6: odometria (a placa sabe onde está, em cm) | ✅ | erro 0 cm num caminho de 1 m com curva |
| Placa v6: segurança (para antes de bater, devagar perto, para quando pegam no colo) | ✅ | tanque virtual |
| Calibração única em sequência (esteiras, giroscópio, força, rosto, sonar, velocidade, giro), guardada na placa | ✅ | assistente do app achou a esteira ligada ao contrário e mediu tudo |
| Conversa com o XiaoZhi sempre ligada, ativação por código, fala antes de agir, sem repetir | ✅ | XiaoZhi de mentira: só gira depois da fala acabar |
| Uma lista só de comandos (IA pelo MCP + frases diretas "para!", "X fica aqui", "cadê X?") | ✅ | 23 ferramentas, 5,6 KB |
| Seguir pessoa, parte do corpo ou coisa; rosto (servo) centraliza em cima/embaixo, pescoço (esteiras) dos lados | ✅ | pessoa e bola no tanque virtual: vira (< 5°), chega a ~70 cm, rosto sobe/desce |
| Mapa com coisas e cômodos, "cadê a árvore de Natal?" vai até lá desviando | ✅ | chega a < 30 cm; desvia de uma pessoa no caminho |
| Memória permanente + cópia em Downloads/Amiguinho | ✅ | continua depois de reiniciar o app |
| Vontades (olhar natural, cumprimentar, curiosidade, passear, colo, bateria) | ✅ | colo: ele reclama |
| Spotify (tocar, controles, dançar no ritmo) e casa Tuya | ✅ | (precisa do celular e da conta de verdade) |
| Menu em tela cheia: Fazer agora / Configurar | ✅ | fotos do teste |

## 2.1 — escolhas do Caior, parte 1 ✅ 08/12/2026 (placa v6.4)
A lista de 87 itens que o Caior marcou (fica / sai / depois) é a base da versão definitiva.
- Olhos quadrados do app 1.x, sem boca, cor por emoção, com o brilho do 2.0. Tela só com os olhos e um pontinho do microfone; estado no topo do menu.
- Mais fluido: tela a ~30 qps com resolução limitada, estado da voz guardado (sem perguntar ao Android a cada quadro), câmera mais leve.
- Faz primeiro e fala depois: "gira 90 graus" → gira → "Pronto, girei 90 graus para a direita". Vale para a IA (a ferramenta só responde no fim) e para as frases diretas (o app corta o anúncio da IA e fala o pronto).
- Frases diretas: me segue, segue a bola/isso, vira para a direita/esquerda, meia volta, dá uma volta, pra frente, de ré, mais devagar/rápido, velocidade normal, que cor é essa, liga/desliga aparelho, conecta o som da sala, salve na memória que…, para.
- Seguir objetos com o rastreador de cores do app 1.x (todo quadro) + detector confirmando; "segue isso" pega o que está no meio. Seguir pessoa estima para que lado ela saiu e procura lá primeiro; "Achei!".
- 11 tiques esporádicos (1 a 3 min) que sempre voltam para o rumo e a altura do rosto de antes; reprovar faz aparecer menos.
- Controle PS3 (placa 6.4): girar sem parar = tonto, vai e volta = bravo; fala quando o controle conecta/desconecta.
- Spotify tocando por trás (com acesso às notificações) e volta rápida ao rosto; caixa de som Bluetooth pela voz com apelidos.
- Bipe de "pode falar", ID do XiaoZhi para copiar/colar, não obedece a própria voz nem música.

## 2.2 — babá eletrônica e página no outro celular ✅ 08/12/2026
- Página no outro celular/PC (mesmo Wi-Fi), servida pelo próprio app em http://IP-DO-CELULAR:8080 (o endereço aparece em Menu > Configurar > Outro celular): câmera ao vivo, tocar na imagem marca o alvo, babá, musiquinhas, ensinar a falar, falar pelo amiguinho, pedir algo como se falasse com ele, comandos, dirigir e avisos com alarme e foto.
- Babá eletrônica ("liga a babá", "cuida da Lívia", menu ou página): mantém a distância mínima (padrão 120 cm, configurável), gira devagar para manter o bebê no meio, conversa com ela de vez em quando, faz mexidinhas, avisa quando perde de vista (30 s) ou quando ela se mexe muito.
- 12 musiquinhas infantis de domínio público tocadas pelo próprio celular (sem internet): "toca uma musiquinha", "toca ciranda cirandinha".
- Ensinar a falar: "ensina a falar papai" ou os botões papai, mamãe, vovó, vovô, titia, au-au (ou outra palavra) na página. Ele repete com variações ("Pa... pa... papai! Lívia, fala papai!") com a voz do XiaoZhi, sem parar de cuidar.

## 2.3 — só o app (placa fica na 6.4: o USB quebrou) ✅ 09/12/2026
- Tela só com os olhos (sem texto, sem boca, sem bolinha); ícone de microfone aparece só quando está ouvindo. Olhos com a cor e o brilho do 1.29.
- Movimentos começam na hora da frase ("gira trezentos e sessenta graus", "faz uma dancinha", ré…) e no fim ele confirma ("Pronto, girei 360 graus!").
- Ré reta: o app anda de ré pelo /dirige (a placa segura o rumo pelo giroscópio), contornando o erro do /anda de ré da placa 6.4.
- Escuta contínua: dá para interromper enquanto ele fala (compara o microfone com o próprio eco), sem obedecer a própria voz; o começo da frase de quem interrompe não se perde.
- No colo: "Me coloca no chão, por favor, eu gosto de ficar no chão!" (repete se continuar no colo, agradece quando volta). Toquinho com ele parado: reage falando.
- "O que você está vendo?": foto nova a cada pergunta, analisada pelo servidor de visão do XiaoZhi, mais os rostos que ele conhece.
- Tuya como no 1.x: cada botão de um interruptor múltiplo vira um aparelho com o nome do Smart Life (ventilador, luz da escada, luz…), com apelidos e "qual?" quando há dúvida.

## 2.3.1 — câmera de verdade ✅ 09/12/2026
- Corrigido: "o que você está vendo?" repetia a mesma coisa porque o vídeo da câmera ficava fora da página e o Android congelava o quadro (o 1.x já tinha essa correção). Agora o vídeo fica na página, cada foto espera um quadro novo e a câmera reabre sozinha se travar ou depois de abrir o Spotify.
- Câmera sempre ligada (tenta de novo a cada 10 s se não ligar).
- Cumprimenta quem chega (conhecido pelo nome; desconhecido: "Oi! Quem é você?") e quem se aproxima ("Oi, Lívia! Chegou pertinho!").
- Ensinar coisas: "isso é a minha caneca", "essa aqui se chama Dudu" → aprende pela imagem; "o que é isso?" responde; "segue a minha caneca" segue; "esquece a caneca". Fica na memória permanente (com a cópia em Downloads).

## 2.3.2 — Spotify sem sair dos olhos e procurar coisas ✅ 09/12/2026
- Spotify: com o Spotify fechado, o app aperta "play" nele por trás (como o botão do fone), espera ele ligar e pede a música, sem abrir a tela. Confere se a música mudou; só abre o Spotify se não der, e volta sozinho para os olhos (com "sobrepor a outros apps" liberado).
- Na primeira vez que pedir música sem as liberações, ele avisa, abre a tela certa do Android e, ao voltar, toca a música pedida.
- Próxima, anterior, pausa, continua, mais alto/baixo e "toca X" funcionam por frase direta, mesmo com música tocando, e vão direto para o Spotify (sessão de mídia), não para outro app.
- "Encontre a planta" / "acha a minha caneca" / "cadê o ursinho": gira devagar (25° por vez pelo giroscópio), olhando a câmera; quando vê duas vezes, centraliza, para e diz "Ó, encontrei a planta! Está bem na minha frente." Sem achar numa volta inteira, avisa. Pessoas pelo nome também.
- Ensinar com história: "isso é a planta que eu ganhei da vovó" → olha ~5 s enquanto você vira o objeto (vários ângulos), guarda as vistas, uma fotinho e a história; "o que é isso?" responde lembrando a história. Quando reconhece com certeza de um ângulo novo, guarda essa vista também.

## 2.4.1 — calibrar sozinho ✅ 18/12/2026
- Menu > Configurar > Calibrar o tanque > Começar: sem perguntas, tudo pelo giroscópio da placa (funciona com a placa 6.4 ou 6.5, sem gravar nada). Liga cada esteira um instante e vê para que lado girou (acha esteira invertida); anda um pouco de frente para algo e confere pelo sensor de distância (acha lados trocados); mede a força mínima; gira até achar uma parede e mede a velocidade; mede o giro e confere 90°. A calibração com perguntas continua disponível.

## 2.4 + placa 6.5 — sensores, controle total, câmera e personalidade ✅ 17/12/2026 (PR 1)
- Placa 6.5: batida, pancada, sacudida e queda pelo acelerômetro (sem celular também); /imu; gravar pelo Wi-Fi (Minimal SPIFFS); ré reta; cabeça protegida (15–165°, velocidade, recua do batente); PS3 novo mapa trocável (SELECT marca o alvo, L1+SELECT jogos).
- App: sensor do celular (batida, sacudida, queda, tombo, empurrão, giro), painel de sensores, modo distância, filtro de ruído, tiques novos, dança inventada, humor, esteiras/olhos/cabeça coordenados; da câmera: estátua, jokenpô, busca rápida, seguir a 30 qps com previsão, personalidade temperamental/fofa.

## 2.5 — câmera esperta (só app) ✅ 18/12/2026
- Pessoa inteira ou pelas partes: pose (modelo full, até 2 pessoas) + detector de corpo + rosto juntos (pessoas.js). Perdeu o corpo, segue a parte que aparece (tronco, braços, pernas, pés) e a cabeça sobe/desce para achar o resto. Pose "inventada" (só pernas na imagem) é descartada pela anatomia.
- Seguir sem rastreador de cor para pessoas; escolhe sempre a pessoa perto de onde previu (não troca pela outra).
- Previsão (previsao.js): posição e velocidade de lado, altura e distância; esteiras e cabeça miram onde o alvo vai estar, dentro dos limites. Vale para pessoas e coisas. SELECT marca o alvo.
- Busca rápida (onde.js): lembra onde viu cada pessoa e coisa; vira direto para lá e varre em leque.
- Viu alguém à toa: olha e segue sozinho (Jeito dele > Seguir). Câmera sempre ligada (opção) com qps à toa ajustável; seguindo/procurando/brincando usa o máximo.
- Memória no app: "eu sou o Pedro"/"essa é a Lívia" grava o rosto; "quem sou eu?"/"quem é essa?" reconhece na hora; rostos e coisas ensinadas se reforçam sozinhos.
- Estátua (vê quem mexeu e qual parte) e jokenpô (gesto da mão). Personalidade Temperamental/Fofinho.
- Testes: testes/teste_visao.mjs roda os modelos de verdade com fotos (pessoa inteira, só pernas, rosto, gato/cachorro, punho/V, ensinar coisa, reconhecer pessoa).

## Depois (visão) — da pesquisa de 18/12
- MediaPipe num Web Worker (quadros como ImageBitmap): tira a visão da thread da voz e do microfone.
- Kalman com associação estilo ByteTrack/OC-SORT no lugar do alfa-beta (previsao.js).
- ReID por partes quando o rosto some: vetor do ImageEmbedder do tronco/pernas recortados pela pose; memória curta e longa; só reidentificar com nota alta por 5 quadros.
- Rosto: só guardar/reconhecer rosto ≥ ~80 px, de frente e nítido; folga contra a 2ª pessoa; votar 3 a 5 quadros antes de dizer o nome.
- Olhar de pet (vontades.js): olhar ~70% do tempo (segura 3-7 s, desvia 1-3 s); cascata olhos → cabeça (150-300 ms) → esteiras (400-800 ms); atenção compartilhada pela pose (pessoa aponta, ele olha); confiança por pessoa na memória.

## Depois (precisa da placa)
- Placa: batidinha, sacudida, tontura, queda, de lado, cachorrinho como eventos da placa. Falas guardadas com a voz do XiaoZhi.

## 2.4 — na fila
- Estátua (só app): toca música, dança e para de repente gritando "Estátua!"; pela câmera compara o corpo de cada pessoa por uns segundos, diz quem mexeu ("Te peguei, Lívia, você mexeu o braço!") e conta os pontos.
- Giroscópio do próprio celular (sem mexer na placa): sentir toques e sacudidas com mais precisão.
- Estátua, esconde-esconde, pega-pega, pedra/papel/tesoura com placar (X/quadrado/triângulo), 9 dancinhas que aprendem, previsão do tempo, recados, botões e apelidos da Tuya.
- Modo bebê, mapear sozinho, cômodo pela imagem, controle por outro celular.
- Depois: gestos, convidar para brincar, rotina de dormir/acordar.
- Saíram: dança com palmas, vigia, tabuada/ler lição, fotógrafo/diário, giro conferido pela câmera.

---

# Histórico (app 1.x)

# Roadmap: Amiguinho mais inteligente e interativo

Aprovado pelo Caior em 07/12/2026. Regra: tudo isso é feito **só no app Android**.
O programa da placa principal e o do ESP32-CAM não mudam: o app usa só os comandos que a principal já aceita
(`/j` andar, `/cab` cabeça, `/m` modos, `/emo` carinha, `/rs` estado, `/ps3`).

Legenda: ✅ feito · 🚧 fazendo · ⏳ na fila

| # | Item | Status | Versão do app | Observações |
|---|------|--------|---------------|-------------|
| 1 | Memória das pessoas: nome, preferências e conversas anteriores | ✅ | 1.10.0 | Guarda fatos (ferramenta `self.pessoas.memoria` com `lembrar`/`saber`), as últimas frases que a pessoa reconhecida falou e quantas vezes/quando a viu. Ao reconhecer, cumprimenta lembrando dessas coisas. |
| 2 | Seguir a pessoa pelo corpo ou parte dele (não só pelo rosto) | ✅ | 1.10.0 | Usa "pessoa" do detector de objetos. Sem rosto na câmera (de costas, só pernas), segue pelo corpo; a distância vem do sensor ou do tamanho do corpo na tela. |
| 3 | Gestos com detector de pose (acenar, apontar) | ✅ | 1.14.0 | MediaPipe Pose no celular: acenar = ele cumprimenta; apontar = olha e vira para o lado; as duas mãos para cima = festa e dancinha. |
| 4 | Comandos de voz para andar ("vem aqui", "gira", "volta", "para") | ✅ | 1.13.0 | "para", "vem aqui", "gira", "volta", "pra frente", "vira pra direita/esquerda", "dança". Responde na hora, sem esperar a IA. |
| 5 | Emoções e reações (feliz ao ver conhecido, entediado sozinho, susto perto de obstáculo) | ✅ | 1.13.0 | Feliz ao ver conhecido (já tinha), carente/entediado sozinho (já tinha), susto quando algo aparece de repente bem perto do sensor. |
| 6 | Brincadeiras: esconde-esconde, siga o mestre, perguntas, histórias | ✅ | 1.12.0 | Esconde-esconde e estátua no menu; pedra, papel e tesoura pelo controle; perguntas e histórias pela IA (Perguntas no menu de estudo). |
| 7 | Explorar sozinho comentando o que vê | ✅ | 1.14.0 | Menu > Explorar: anda no modo explorar da placa e comenta o que a câmera vê a cada ~25 s. |
| 8 | Reconhecer objetos e cores ("o que é isso?", "que cor é essa?") | ✅ | 1.13.0 | A câmera diz a cor do que está no meio ("que cor é essa?") e os objetos que reconhece. |
| 9 | Recados e lembretes | ✅ | 1.13.0 | Ferramenta de recados: grava para alguém (entrega quando reconhece o rosto) ou com hora marcada. |
| 10 | Vigia da casa | ✅ | 1.14.0 | Menu > Vigia: patrulha, tira foto de quem não conhece e manda aviso para a página do tanque (http://IP-do-celular:8080), que toca alarme no seu celular. |
| 11 | Música e dança | ✅ | 1.14.0 | Menu > Música e dança (toca e dança no ritmo) e Dança com palmas (cada palma, um passinho). Continua dançando sozinho quando ouve música. |
| 12 | Pedra, papel e tesoura pelo controle de PS3 | ✅ | 1.12.0 | X = tesoura, quadrado = papel, **triângulo = pedra** (a bola só para o tanque e não avisa o app). Conta 3, 2, 1, mostra as escolhas na tela e o placar de 5 rodadas. |
| 13 | Jogo da estátua | ✅ | 1.12.0 | Agora fala com a voz do XiaoZhi. Fica no menu da engrenagem. |
| 14 | Rotina da casa | ✅ | 1.14.0 | Bom dia com previsão do tempo (Ajustes: cidade), hora de dormir e despertar com música. |
| 15 | Ajudante de estudo | ✅ | 1.14.0 | Menu > Tabuada, Perguntas e Ler lição (lê o texto mostrado para a câmera). |
| 16 | Toda fala com a voz escolhida no XiaoZhi (as novas e as antigas) | ✅ | 1.11.0 | Falas novas e antigas (avisos, jogos, modo bebê). Cada frase é dita uma vez pelo XiaoZhi e fica guardada no celular. Ajustes > Voz do XiaoZhi > Preparar falas. |
| 17 | Modo bebê melhor e babá eletrônica | ✅ | 1.14.0 | 4 músicas novas; reage ao choro (acalma com música) e à risada (festa na tela); Babá eletrônica no menu: segue o bebê de longe e avisa na página do tanque quando ele dorme, acorda ou chora. |

## Tela do app
- Tela principal só com os olhos, ícone de microfone quando está ouvindo e engrenagem pequena no canto inferior direito (abre os modos e os ajustes). ✅ 1.11.0
- App reorganizado com uma lógica só ✅ 1.15.0
  - Tela dos olhos: só os olhos, um microfone pequeno azul (aceso ouvindo; apagadinho parado, toque para conversar) e a engrenagem. Sem botões, chips, barras de fome/sono nem o atalho de 5 toques.
  - Engrenagem = menu único em 5 grupos: Brincar (pedra/papel/tesoura, estátua, esconde, pega, música, palmas, parar), Cuidar (modo bebê, babá, vigia), Aprender (tabuada, perguntas, ler lição, o que você vê), Casa (previsão, recados, dormir/acordar, comida, caminha, foto), Dirigir (controle, câmera, me seguir, explorar, parar). Ajustes fica embaixo do menu. O estado (XiaoZhi, tanque, controle PS3) aparece no topo do menu.
  - Cada função tem um caminho só: o menu, a voz (ferramenta self.app ou a ferramenta própria), o controle de PS3 e as sugestões usam a mesma ação. Removidos: botões laterais, botão de engrenagem de cima, "Começar modo bebê" dos Ajustes, ferramentas self.modos, self.brincadeira e self.bebe.modo (viraram self.app).
  - Pela voz: "vamos brincar de estátua", "liga o vigia", "abre o controle", "abre os ajustes", "fecha"...
  - Ele sugere sozinho: entediado com alguém na frente, convida para uma atividade do menu; à noite oferece a babá eletrônica (uma vez por noite).
- Controle do tanque novo (deitado) ✅ 1.15.0
  - Joystick das esteiras à esquerda, câmera no meio, joystick do pescoço à direita (cima/baixo mexe o pescoço; para os lados gira as esteiras devagar; dois toques centraliza).
  - Na tela: Eco/Normal/Drive, Turbo (segurar), PARAR, bateria e distância. O resto no ⋮ (modos automáticos, manobras, lanterna, centralizar, câmera, endereço para outro celular).
  - Mesmo controle em outro celular ou PC no mesmo Wi-Fi: http://IP-DO-CELULAR:8080/controle (o app repassa os comandos ao tanque). Enquanto alguém dirige, o amiguinho não mexe o tanque sozinho.

- Olhos mais naturais ✅ 1.16.0
  - Movimento com "mola" (sai devagar, para macio, sem pulos), piscada rápida em seno (~180 ms) em intervalos aleatórios, às vezes piscada dupla, e piscada junto com olhadas grandes.
  - Normalmente no meio, piscando, com micro-movimentos bem pequenos. Curioso (XiaoZhi pensando, coisa nova na câmera, explorando, vigiando, sozinho) olha em volta, inclusive nas diagonais, e aperta um pouquinho os olhos. O olho do lado para onde olha fica um pouco maior.
  - Acompanha o tanque: olha para o lado da curva assim que o comando sai (controle na tela, outro celular, voz, manobras, brincadeiras) e também pelo que o tanque informa (controle PS3 e modos automáticos). Dando ré, olha para baixo.

- Seguir inteligente (pessoa ou coisa) ✅ 1.17.0
  - Guarda a posição e a velocidade do alvo na imagem e mira um pouco à frente.
  - Esteiras giram para manter o alvo no meio; o pescoço sobe e desce para manter na vertical; anda ou recua pela distância (sensor) ou pelo tamanho na imagem.
  - Se o pescoço chegou no limite ou o alvo ficou grande demais, recua para caber na câmera; alvo quase saindo pelo lado: só gira.
  - Perdeu o alvo: estima para onde foi (lado e se subiu ou desceu), vira e ajusta o pescoço para lá; não achando, dá uma volta de 360° devagar em passinhos (conta pela bússola do celular; sem bússola, pelo tempo) e para assim que vê o alvo. Só se completar a volta sem achar, avisa com a voz. Achando de novo, fala "Achei!".
  - Os olhos acompanham o alvo e, na busca, olham para o lado e a altura estimados.

- Robô mais inteligente e seguir de verdade ✅ 1.18.0
  - Travamentos resolvidos: cada volta da câmera roda só um modelo pesado (objetos, gestos, quem é quem ou pixels); seguindo, os pesados param ou rodam menos; a prévia escondida não é mais desenhada; um comando por vez para o tanque (sem fila).
  - "Segue esse objeto": guarda as cores daquele objeto (descontando o fundo em volta) e acha ele em todo quadro com um rastreador leve tipo CamShift; o detector só confirma de vez em quando e corrige o tamanho. Funciona até com objeto que o detector não conhece.
  - Controle calmo: esteiras só viram quando o objeto sai do meio e param quando volta (histerese), velocidade em rampa, pescoço com zona morta, distância com folga. Parado, não fica mandando comando.
  - Calmo por padrão: não mexe o tanque sozinho quando está curioso ou carente (só os olhos procuram), não dança sozinho com música (pode ligar nos Ajustes).
  - Comandos rápidos pela voz: "segue esse objeto", "me segue", "para".

- Obediente, aprende e dança ✅ 1.19.0 (app) + placa principal nova
  - Um só dono do movimento: cada comando novo (voz, menu, XiaoZhi, controle) cancela o anterior. Parado até alguém mandar. Sozinho só dá olhadinhas de 2–5° com o pescoço.
  - Voz: "para" (também "para tudo", "chega"), "me segue", "segue esse objeto", "vem cá", "dança", "dança nova", "mais rápido", "mais devagar", "muito bem"/"gostei", "não gostei", "modo bebê", "babá eletrônica". "Vai para frente" não confunde com "para". Se o XiaoZhi pedir a mesma coisa logo depois, não repete.
  - Controle PS3 (placa nova): L2 para tudo na hora; L1 para e começa a ouvir; R1/R2 aumentam/diminuem a velocidade (20–100%, salva na placa e vale para todos os comandos); seta direita aprova, seta esquerda reprova.
  - Aprende: aprovar/reprovar vale para o que ele fez nos últimos 30 s (dança, brincadeira). "Para" e L2 também contam como reprovação. O que for muito reprovado ele não sugere mais; o aprovado aparece mais.
  - 9 dancinhas com genes (Balancinho, Rodopio, Vai e vem, Sim sim, Pião, Zigue, Olha o céu, Festa, Devagarinho). "Dança nova" cruza duas boas e faz uma mutação leve; as notas decidem quem fica (até 24).
  - Modo bebê pela voz, com mexidinhas bem suaves. Babá eletrônica fica a ~1 m e só observa (não roda no quarto procurando).
  - Busca quando perde o alvo mais devagar.
  - Placa principal: velocidade do usuário (/vel), L1/L2/R1/R2 e setas novos; os fios do ESP32-CAM continuam os mesmos (pinos 16/17). O ESP32-CAM não muda.

- Calmo, uma coisa por vez e visão contínua ✅ 1.20.0 (só o app; a placa não muda)
  - Uma atividade por vez: começar outra (voz, menu ou XiaoZhi) encerra a anterior com tudo dela (timers, música, movimento, seguir).
  - Parar (L2, "para", parar do XiaoZhi ou do menu) encerra tudo: brincadeira, estudo, dança, música, fala e movimento. L2 também sai do modo bebê.
  - Quieto por padrão: não convida para brincar, não comenta sozinho o que vê, não pede comida. Só fala quando falam com ele ou quando algo pedido termina. (Ajustes > Falar sozinho liga de volta.)
  - A IA não fica presa repetindo: a mesma função duas vezes em 20 s não repete, e a terceira chamada da mesma função em 30 s é barrada.
  - Pedra, papel e tesoura sem resposta termina sozinho (antes ficava em loop).
  - Câmera: o vídeo fica na página (o Android parava de atualizar e só o primeiro quadro aparecia); 480x360 a 15 quadros/s; cada foto para a IA é um quadro novo; se a câmera travar ele para o tanque e reabre a câmera.
  - Visão sem travar: depois de um modelo pesado (objetos, gestos) espera 3x o tempo que ele levou; o rastreador e os rostos rodam em todo quadro (~15/s). Gestos só com alguém na frente.
  - Seguir: o "giro corrigido sozinho" podia ficar invertido e fazer ele girar sem parar; foi removido (Ajustes tem a opção manual). Vira e procura em passinhos com pausa para a câmera olhar. "Segue esse objeto" acha a mancha de cor que se destaca no meio (não gruda no móvel atrás). Pessoa: segue pelo corpo ou por uma parte dele.
  - Babá: ~1 m, só gira para manter a pessoa no meio, não roda procurando e avisa movimento brusco (voz, tela e página do tanque).

- Seguir de verdade no tanque ✅ 1.21.0 (só o app; a placa não muda)
  - Odometria pela câmera: a cada quadro mede quanto a imagem inteira andou para o lado. Assim o app sabe se as esteiras giraram mesmo, quanto e para que lado (só o pescoço tem servo; o giro é todo das esteiras).
  - Seguindo, cada passinho de giro é conferido: se a imagem não andou, aumenta a força do giro; se andou 3 vezes para o lado errado, troca o lado sozinho. Fica salvo.
  - "Aprende a virar" (voz) ou Menu > Dirigir > Aprender a virar: dá passinhos cada vez mais fortes até ver a imagem andar; guarda a força mínima e o lado, e volta para onde estava.
  - Seguir é 100% local (câmera do celular → esteiras e pescoço). Enquanto segue, a IA não mexe no tanque (só conversa); "para" continua valendo.
  - "Segue" sozinho trava no alvo automático: a pessoa (corpo, parte do corpo ou rosto) se tiver alguém, senão o que está no meio da câmera.
  - O controle na tela/outro celular parado não solta mais o joystick da placa (cancelava o seguir).
  - Câmera sempre ligada, analisando no celular; perguntas sobre o que ele vê usam o XiaoZhi (foto nova).
  - Babá: trava em quem está na frente (ou no que está no meio), fica mais longe e avisa movimento brusco ou imagem muito diferente.
  - Aprende também com os movimentos que ele faz sozinho (olhadinha, mexidinha do modo bebê): parar ou seta esquerda reprova; muito reprovado ele não faz mais.

- Mapa da casa e Casa inteligente ✅ 1.22.0 (só o app; a placa não muda)
  - Sempre ligado em todos os modos (passear, seguir, babá, explorar): o sensor e a câmera freiam e desviam antes de bater.
  - Sabe onde está: giroscópio do celular para o rumo, câmera para conferir o giro e reconhecimento de lugares (cada cômodo vira uma "foto-assinatura" guardada no celular). Não usa ARCore porque a câmera de trás não olha para a frente.
  - "Aqui é a sala/quarto/cozinha" ensina o cômodo; "vai para o quarto" planeja o caminho pelos cômodos e portas que ele já percorreu e confirma que chegou pela imagem. "Onde você está?", "passear" e "esquece o mapa".
  - Andando sozinho usa a velocidade mais baixa; o R1/R2 do controle sobe essa base na hora.
  - Funciona melhor com a casa clara.
  - Tuya / Smart Life (nuvem, data center Western America): Ajustes > Casa inteligente guarda o Access ID e o Secret só no celular. Reconhece os aparelhos pelo mesmo nome do app ("desligar tv", "liga a luz do quarto"), sem ligar para acento ou artigo. A lista se atualiza sozinha (ao abrir, a cada 30 min e quando não acha um nome); "atualiza os aparelhos" força na hora.
  - Seguir: se o alvo sumir e ele chutar o lado errado, depois de ~70° volta e procura do outro lado.

- Botões do interruptor ✅ 1.23.0
  - Interruptor de vários botões (ex.: "Sala" com 3 botões): cada botão vira um aparelho com o nome que ele tem no Smart Life ("liga o lustre"). Sem nome, vale "sala 1", "sala dois", "botão 3 da sala". "Liga/desliga tudo da sala" (ou só "a sala") mexe nos três.

- Giroscópio MPU-6050 no tanque (opcional) ✅ 1.24.0 + placa v5.1
  - Fios: VCC 5V (R2), GND (R1), SDA no D21 (R3) e SCL no D22 (S3), como no mapa_placa_soldada_mpu6050.png. Pode ficar de cabeça para baixo ou torto: a placa aprende o "chão" sozinha. Se não achar no 21/22, procura também no D13/D32 e no D12/D13. Não usar D12 com o módulo ligado direto (a placa não dá partida) nem D14 (TRIG). Liga e desliga em Ajustes (desligado por padrão). Sem o sensor ou desligado, tudo funciona como antes.
  - A placa: anda reto de verdade (segura o rumo), "vira 90°" para nos graus medidos, para as esteiras se bater, travar girando, for levantado ou inclinar mais de 30° (aí só deixa voltar de ré). Aprende sozinha o lado do giro e o "chão" (sensor pode estar torto).
  - O app: com o sensor funcionando, o rumo do mapa e da busca do seguir vem dele (bem mais preciso que o celular); batida e travada contam como obstáculo no mapa; avisa "Ei, me põe no chão!" quando levantam.
  - Mapa: ao ver o cômodo de destino (às vezes já da porta), entra mais um pouco antes de dizer que chegou.

- Giroscópio de verdade, interações e mapear sozinho ✅ 1.25.0 + placa v5.2
  - Sensor montado com o X para a frente e o Y para os lados (pode ser de cabeça para baixo). O "chão" fica gravado na placa.
  - Percebe e reage (olhos da matriz + fala curta): pego no colo (olhos de coração; para tudo), deitado de lado (esquerda/direita), nariz para cima/baixo, de cabeça para baixo, sacudido (fica bravo), batidinha ("Oi!"; acorda se estava dormindo), duas batidinhas, tonto de tanto girar, queda, tranco, subida. Olhos de "nível de bolha" no colo.
  - Batida de verdade: "Ai!", dá uma rezinha e marca o lugar no mapa (depois evita).
  - Giros em graus por voz ("gira 90 graus", "vira 5 graus para a esquerda", "meia volta"): a placa confere com o giroscópio e corrige até ficar a 2°. Sem o sensor, pelo tempo calibrado.
  - "Anda devagar/rápido", "velocidade normal". A velocidade real é medida pelo sensor de distância (o acelerômetro sozinho erra muito para velocidade).
  - "Sacode igual cachorrinho"; de vez em quando, sozinho, uma tremidinha ou uma sacudida (Ajustes desliga; reprovar com a seta esquerda faz ele parar).
  - "Olha ao redor": vira em passos curtos com as esteiras e levanta a cabeça (dentro dos limites do servo). As olhadinhas sozinho às vezes usam as esteiras também.
  - Jogo da estátua: "Dança!" e "Estátua!"; a câmera vê se a criança se mexeu ("Eu ganhei!") e às vezes ele mesmo se mexe "sem querer" (o giroscópio percebe: "Eu me mexi, eu perdi!").
  - "Mapear": explora sozinho a casa (grade de ocupação com o sensor de distância + rumo do giroscópio + câmera), indo sempre para a borda do que ainda não conhece; marca pontos com fotos-assinatura e liga tudo. Depois é só dizer "aqui é a sala" em cada cômodo. Ajustes > Ver mapa mostra o desenho.
  - Memória própria no celular: guarda o que mandam lembrar ("lembra que..."), tudo o que falam para ele e os objetos que a câmera vê em cada cômodo. A IA consulta pela ferramenta self.memoria ("onde está a bola?").
  - Tuya: apelidos ("liga a árvore" = Árvore de Natal) ficam guardados; se tiver dois parecidos ("liga a luz"), pergunta qual e lembra a resposta.

- Giros pelo giroscópio ✅ 1.29.1 (só app)
  - Antes o app desligava o giroscópio da placa quando a caixinha do app estava desmarcada (mesmo depois da calibração ligar). Agora fica ligado por padrão: a placa diz se tem o sensor e só se desliga pela caixinha.
  - "Vira pra direita/esquerda", meia-volta, volta 360 e os giros do mapa vão sempre para a placa, que gira medindo pelo giroscópio e confere no fim. Sem o sensor, ela usa o tempo calibrado.
  - Com o giroscópio, a inversão antiga do giro no app ("giroInv") é desligada e a câmera não troca mais o lado sozinha.

- Menu novo, memória permanente e "cadê…?" ✅ 1.29.0 (só app)
  - Menu em tela cheia com duas abas: "Fazer agora" (brincadeiras e funções) e "Configurar" (14 cartões: calibrar, amiguinho/XiaoZhi, tanque e Wi-Fi, mapa, memória, Spotify, casa inteligente, comandos de voz, câmera e seguir, olhos, jeito de ser, modo bebê, controle, avançado). Cada cartão abre só a sua parte. Salva sozinho, sem botão "Salvar". A seta volta para o menu.
  - Memória permanente: tudo fica no celular e não some ao fechar, reiniciar ou atualizar o app. A cada 3 horas ele faz uma cópia de segurança em Downloads/Amiguinho/memoria_amiguinho.json, que sobrevive até a desinstalar. Em Memória dá para ver e esquecer lembranças e coisas vistas, fazer a cópia na hora e restaurar de um arquivo. A calibração fica na placa.
  - Mapa na tela: cômodos, coisas ensinadas (★), objetos que a câmera viu (•), obstáculos, batidas, caminhos e onde o robô está, com botão "Ir até lá" em cada um.
  - "A árvore de Natal fica aqui" ensina a coisa no ponto exato do mapa. "Cadê a árvore de Natal?" ou "onde está a bola?" faz ele dizer onde está e ir até lá. Para um objeto que a câmera conhece, chegando no cômodo ele olha em volta e chega perto. Se nunca viu, procura cômodo por cômodo e guarda onde achou. "Cadê o Caio?" vai até onde viu a pessoa por último.
  - Limpeza: o "Aprender a virar" pela câmera saiu do menu (a calibração guiada já faz isso). A babá não usa o seguir dinâmico nem a pose, para continuar percebendo movimento brusco.

- Bichinho autônomo + seguir dinâmico ✅ 1.28.0 (só app)
  - Vontades: curiosidade, companhia, brincar e descanso sobem com o tempo. Quando está à toa (sem conversa há 25 s, sem atividade), a mais forte vira ação: explora o cômodo menos visitado e conta novidades que viu, procura pessoas onde as viu por último, convida para brincar ou tira um cochilo. Desliga em Ajustes.
  - Seguir pessoa pelas partes do corpo (cabeça, ombros, braços, mãos, quadril, pernas, pés), sem precisar do rosto. Vendo só pernas/pés, anda devagar e levanta a cabeça.
  - Seguir dinâmico: curva contínua proporcional ao quanto o alvo saiu do meio, velocidade proporcional à distância, anda em arco, rampa suave.
  - Seguir objetos: "segue a bola", "vai atrás do gato", "segue o ursinho" (coisas que a câmera conhece). Distância pelo tamanho na imagem (recua se chegar perto demais); sumiu, procura para o lado em que foi e depois dá uma volta.
  - Centralizar o alvo: as esteiras viram para os lados e o rosto (servo) sobe e desce, sempre dentro dos limites calibrados. Fica sempre ativo no seguir.

- Revisão geral: fala antes de fazer, calibração completa ✅ 1.27.0 + placa v5.3
  - Placa: giros e sacudidas pedidos não são mais cortados pelo "homem-morto" de 0,6 s (era por isso que a volta de 360° não fechava). Com o giroscópio, o giro mira uma velocidade (mais devagar perto do fim) e ajusta a força sozinho. Com a velocidade calibrada, a força de cada esteira sai da tabela medida (cm/s de verdade), sempre por PWM, entre a força mínima e o máximo.
  - Fala antes, faz depois: comando de voz anuncia (frases variadas, sem repetir a última) e só começa quando a fala termina. Nas ferramentas da IA que mexem o corpo ou começam brincadeira, a IA fala primeiro e a ação começa quando ela termina. "Para" cancela o que ia começar. Quando o app cuida do comando, a resposta duplicada da IA é cortada.
  - Não obedece a própria voz (o microfone ouvia o robô falar "dança"/"vou girar" e repetia: comportamento compulsivo). Com música tocando, a letra não vira comando. "Legal"/"não gostei" só valem como nota em frase curta.
  - Voz guardada só é gravada se a IA falou exatamente a frase pedida (antes podia guardar outra frase). As vozes antigas são apagadas uma vez.
  - Câmera sempre ligada. Vê e olha para as coisas, mas comenta pouco (no máximo a cada 3 min, metade das vezes). Cumprimenta pelo nome (tenta por 30 s se a conversa estiver ocupada) e não cumprimenta duas vezes ("boa tarde" + "oi"). O que ele viu é marcado como "só deste momento".
  - Fantasmas removidos: a "fome" agora é a bateria de verdade (não pede comida à toa); o mapa antigo da bússola do celular deu lugar ao mapa novo; "calibra o giro" pela câmera não roda se houver giroscópio; olhadinhas e mexidinhas não acontecem durante atividades ou enquanto ele vai fazer algo; "vira pra direita/esquerda" = 90° medidos; "gira 360", "dá uma volta" = giro medido.
  - Modo de calibração (Ajustes > Iniciar calibração): sentido das esteiras, força mínima, velocidade real, limites da cabeça, sensor de distância (30 e 100 cm) e distância mínima de qualquer obstáculo, giroscópio (ligar, chão, frente pelo arranque, girar 180° e 360° conferindo no olho, inverter, escala) e giro sem sensor. Tudo salvo na placa; o app lê e a IA sabe (self.tanque.estado).
  - Chip "Giroscópio" na tela mostra se está online.

- Spotify por voz ✅ 1.26.0 (só app; sem login nem chave)
  - "Toca a música X" / "coloca uma música do X" / "toca X no Spotify": fica com cara feliz e pergunta "Quer que eu dance?" antes de começar. Sim: toca e dança. Não (ou sem resposta em 10 s): só toca.
  - O app pede para o Spotify buscar e tocar e volta para o rosto do robô em 2,5 s. "Pausa / para a música", "próxima", "música anterior", "continua a música", "aumenta/abaixa o volume" vão por teclas de mídia.
  - Dança no ritmo: o Android escuta o som do celular (graves) e cada batida vira um passo (lados, frente/trás, cabeça, giro curto, sacudida). Sem batida medida, segue ~115 bpm.
  - Para de dançar com "para", L2 do controle, tirando do chão (giroscópio) ou tocando na tela. A música continua tocando (para parar: "pausa a música").
  - A IA usa a ferramenta self.musica. Enquanto a música toca, ele não puxa conversa sozinho.

## Ideias futuras (ainda não aprovadas)
Corrida, batalha, pega-pega, adivinhação, quiz, modo noturno, personalidades.

## Já feito antes (para lembrar)
- Reconhecer objetos e pessoas pelo rosto; seguir objetos; puxar conversa; rotina, diário, caminha, guarda noturno, foto do sorriso, dança.
- Modo Bebê na tela do celular.
- Controle de PS3 pelo ESP32-CAM (fio serial com a principal); indicador de ESP32-CAM e controle no app.
- Câmera do carrinho no navegador do PC (`http://IP-do-celular:8080`).
