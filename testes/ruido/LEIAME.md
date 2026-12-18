# Teste do filtro de ruído do microfone

Simula frases em português do Brasil (espeak-ng) com ruído de esteira/motor, chiado, outra pessoa falando
ao fundo, microfone saturando e abafado. Passa cada caso pelo filtro antigo e pelo novo (`mic16k.js`)
e mede a inteligibilidade (STOI) e quanto ruído sobra nas pausas (o servidor usa as pausas para saber
que a frase acabou).

    apt-get install espeak-ng && pip install pystoi numpy scipy
    python3 gera.py && python3 avalia.py

Resultado (18/12/2026), filtro novo na força 1 (padrão) contra sem filtro:
inteligibilidade 0,811 → 0,821; ruído de motor nas pausas −2 dB → −11 dB; chiado −5 dB → −18 dB.
Voz de outra pessoa ao mesmo tempo quase não muda (−5,4 → −6,3 dB): com um microfone só não dá
para separar duas vozes; por isso o app também ignora frases que o ruído inventa e a própria voz.

## Porteiro de voz (VAD), 18/12/2026

`vad.mjs` mede quanto tempo o porteiro deixa o som ir ao servidor. Resultado com `python3 gera.py && python3 avalia.py`:

| caso | só ruído | durante a fala |
|---|---|---|
| motor (0 dB) | 0% | 76% |
| motor (5 dB) | 0% | 98% |
| chiado | 0% | 98% |
| ventilador | 0% | 98% |
| motor + pessoa longe | 0% | 98% |
| outra pessoa falando | 100% | 100% |
| TV com fala | 100% | 100% |

Ruído que não é voz fica de fora. Voz de outra pessoa ou da TV é voz: o porteiro deixa passar
(o servidor ainda pode errar nesses casos).
