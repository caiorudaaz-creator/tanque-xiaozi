# Ligação do ESP32-CAM (controle de PS3) no tanque

O ESP32-CAM só recebe o controle de PS3 por Bluetooth e passa tudo por fio para a placa principal.
A placa principal fica só com o Wi-Fi (app e amiguinho). **Sem o ESP32-CAM o tanque funciona normal.**

```
   ESP32-CAM                         PLACA PRINCIPAL (ESP32 do tanque)
  ┌──────────┐                      ┌───────────────────────────┐
  │ IO14 (TX)├────── fio 1 ────────►│ pino 16  (era DC da tela)  │  obrigatório
  │ IO15 (RX)│◄───── fio 2 ─────────┤ pino 17  (era CS da tela)  │  recomendado
  │      GND ├────── fio 3 ─────────┤ GND                        │  obrigatório
  │       5V ├────── fio 4 ─────────┤ 5V do tanque (VIN/regulador)│  obrigatório
  └──────────┘                      └───────────────────────────┘
```

| Fio | ESP32-CAM | Placa principal | Para quê |
|---|---|---|---|
| 1 | IO14 | pino 16 | leva os comandos do controle (obrigatório) |
| 2 | IO15 | pino 17 | luzes e vibração do controle e **trocar o endereço pelo app** (recomendado) |
| 3 | GND | GND | os dois precisam do mesmo GND (obrigatório) |
| 4 | 5V | 5V | alimentação do ESP32-CAM (use 5 V, não 3,3 V) |

- Os sinais são de 3,3 V nas duas placas: liga direto, sem resistor nem conversor.
- IO14 e IO15 ficam lado a lado no conector do ESP32-CAM (5V, GND, IO12, IO13, IO15, IO14, IO2, IO4). Não use o IO0, IO2 nem IO12.
- A telinha ST7735 fica desligada no programa (os pinos 16 e 17 agora são do ESP32-CAM).

## Gravar o ESP32-CAM
1. Abra `receptor_ps3_esp32cam.ino`. Biblioteca: **PS3 Controller Host** (Gerenciador de Bibliotecas), a mesma do teste que conectou.
2. Placa **AI Thinker ESP32-CAM**, Partition Scheme **Huge APP**. Use a placa esp32 **2.0.17**: foi nela que o Bluetooth do controle ligou.
3. Grave com a base ESP32-CAM-MB (USB). Com um FTDI, ligue o IO0 no GND na hora de gravar e depois tire.
4. No Monitor Serial (115200) do CAM aparece: `[CAM] receptor do controle de PS3: Bluetooth ligado, endereco f8:2f:a8:7b:13:56`.

## Usar
- Ligue o tanque e aperte **PS** no controle.
- LED vermelho atrás do ESP32-CAM: **piscando** = esperando o controle, **aceso** = controle conectado.
- No app (Ajustes > Controle de PS3) aparece se o ESP32-CAM foi encontrado e se o controle está conectado.
- Para trocar o endereço Bluetooth: digite no app e toque em "Gravar este endereço no ESP32-CAM" (precisa do fio 2).
- Se um fio soltar com o tanque andando pelo controle, ele para em menos de meio segundo.
