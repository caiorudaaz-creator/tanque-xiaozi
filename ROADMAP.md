# Roadmap: Amiguinho mais inteligente e interativo

Aprovado pelo Caior em 07/12/2026. Regra: tudo isso é feito **só no app Android**.
O programa da placa principal e o do ESP32-CAM não mudam: o app usa só os comandos que a principal já aceita
(`/j` andar, `/cab` cabeça, `/m` modos, `/emo` carinha, `/rs` estado, `/ps3`).

Legenda: ✅ feito · 🚧 fazendo · ⏳ na fila

| # | Item | Status | Versão do app | Observações |
|---|------|--------|---------------|-------------|
| 1 | Memória das pessoas: nome, preferências e conversas anteriores | ✅ | 1.10.0 | Guarda fatos (ferramenta `self.pessoas.memoria` com `lembrar`/`saber`), as últimas frases que a pessoa reconhecida falou e quantas vezes/quando a viu. Ao reconhecer, cumprimenta lembrando dessas coisas. |
| 2 | Seguir a pessoa pelo corpo ou parte dele (não só pelo rosto) | ✅ | 1.10.0 | Usa "pessoa" do detector de objetos. Sem rosto na câmera (de costas, só pernas), segue pelo corpo; a distância vem do sensor ou do tamanho do corpo na tela. |
| 3 | Gestos com detector de pose (acenar, apontar) | ⏳ | | MediaPipe Pose: acenar = cumprimenta, apontar = olha/vai para o lado, mãos para cima = festa. |
| 4 | Comandos de voz para andar ("vem aqui", "gira", "volta", "para") | ⏳ | | Pela IA (ferramentas) e também direto pelo texto reconhecido, para responder rápido. |
| 5 | Emoções e reações (feliz ao ver conhecido, entediado sozinho, susto perto de obstáculo) | ⏳ | | Já existe uma parte (humor, carente, susto). Falta juntar num "humor" que muda com o tempo. |
| 6 | Brincadeiras: esconde-esconde, siga o mestre, perguntas, histórias | ⏳ | | Já existem estátua, esconde e pega. Faltam siga o mestre, quiz de perguntas e histórias. |
| 7 | Explorar sozinho comentando o que vê | ⏳ | | Usa o modo explorar da placa e comenta os objetos e pessoas que a câmera vê. |
| 8 | Reconhecer objetos e cores ("o que é isso?", "que cor é essa?") | ⏳ | | Objetos já existem; falta a cor do que está no meio da câmera. |
| 9 | Recados e lembretes | ⏳ | | Gravar um recado para alguém e entregar quando reconhecer a pessoa, ou na hora marcada. |
| 10 | Vigia da casa | ⏳ | | Patrulhar e tirar foto de desconhecidos, avisando no celular. |
| 11 | Música e dança | ⏳ | | Tocar e dançar no ritmo, ou dançar com palmas. |
| 12 | Pedra, papel e tesoura pelo controle de PS3 | ✅ | 1.12.0 | X = tesoura, quadrado = papel, **triângulo = pedra** (a bola só para o tanque e não avisa o app). Conta 3, 2, 1, mostra as escolhas na tela e o placar de 5 rodadas. |
| 13 | Jogo da estátua | ✅ | 1.12.0 | Agora fala com a voz do XiaoZhi. Fica no menu da engrenagem. |
| 14 | Rotina da casa | ⏳ | | Bom dia com previsão do tempo, hora de dormir e despertar. |
| 15 | Ajudante de estudo | ⏳ | | Tabuada, perguntas e ler um texto mostrado para a câmera. |
| 16 | Toda fala com a voz escolhida no XiaoZhi (as novas e as antigas) | ✅ | 1.11.0 | Falas novas e antigas (avisos, jogos, modo bebê). Cada frase é dita uma vez pelo XiaoZhi e fica guardada no celular. Ajustes > Voz do XiaoZhi > Preparar falas. |
| 17 | Modo bebê melhor e babá eletrônica | ⏳ | | Mais músicas; reagir quando o bebê chora ou ri; babá eletrônica que olha e segue o bebê de longe (sem chegar perto) e avisa no celular quando ele acorda. |

## Tela do app
- Tela principal só com os olhos, ícone de microfone quando está ouvindo e engrenagem pequena no canto inferior direito (abre os modos e os ajustes). ✅ 1.11.0

## Ideias futuras (ainda não aprovadas)
Corrida, batalha, pega-pega, adivinhação, quiz, modo noturno, personalidades.

## Já feito antes (para lembrar)
- Reconhecer objetos e pessoas pelo rosto; seguir objetos; puxar conversa; rotina, diário, caminha, guarda noturno, foto do sorriso, dança.
- Modo Bebê na tela do celular.
- Controle de PS3 pelo ESP32-CAM (fio serial com a principal); indicador de ESP32-CAM e controle no app.
- Câmera do carrinho no navegador do PC (`http://IP-do-celular:8080`).
