/*
  ============================================================================
  TANQUE AMIGUINHO - CONTROLE PELO CELULAR  v5
  Motores (L298N) + sensor ultrassonico + servo da cabeca (D23) + matriz WS2812 5x5 (D19)
  Placa ja soldada: IN1/IN2 = motor DIREITO, IN3/IN4 = motor ESQUERDO,
  HC-SR04 com TRIG no D14 e ECHO no D34 (pelo divisor 1k/2k).
  ============================================================================
  COMO USAR
   1. Placa "ESP32 Dev Module" (se reclamar de tamanho: Ferramentas > Partition Scheme > "Huge APP"). Bibliotecas (Gerenciador de Bibliotecas):
      Adafruit GFX Library, Adafruit ST7735 and ST7789 Library, Adafruit NeoPixel (1.12 ou mais nova).
   2. Celular na rede "Tanque" (senha: tanque123) e abra http://192.168.4.1
      Use o celular DEITADO na tela de controle.
   3. Na primeira vez, toque na engrenagem e faca a calibracao guiada (6 etapas).
      Tudo e salvo sozinho no tanque e continua valendo ao religar.

  CONTROLE DE PS3 (pelo ESP32-CAM)
   - O Bluetooth fica no ESP32-CAM (programa receptor_ps3_esp32cam). Esta placa fica so com o Wi-Fi.
   - Fios: TX do CAM (IO14) -> pino 16 daqui | RX do CAM (IO15) <- pino 17 daqui | GND com GND | 5V do CAM no 5V.
   - Sem o ESP32-CAM o tanque funciona normal. Se o fio soltar, o controle para os motores em 0,4 s.
   - Endereco Bluetooth do CAM: padrao f8:2f:a8:7b:13:56; da para trocar pelo app (precisa do fio do pino 17).
   Botoes: analogico DIREITO anda | analogico ESQUERDO sobe/desce a cabeca
           R1 / R2 aumenta / diminui a velocidade (as luzes 1-4 do controle mostram o nivel; fica salva)
           L2 para tudo na hora; L1 faz o app parar o que esta fazendo e ouvir
           setas esquerda / direita: reprova / aprova o que o amiguinho acabou de fazer (o app aprende)
           setas: cima dancinha | baixo zigue-zague | L3 giro 360 | R3 centraliza a cabeca
           O para tudo | X fala com o amiguinho | quadrado liga/desliga o Modo Bebe | triangulo buzina e careta
           START troca o modo automatico | SELECT jokenpo | PS segue voce (liga a camera)
           Sacudir muito o controle ou girar mais de 3 s sem parar: ele fica tonto (e para um pouquinho).
           Ir pra frente e pra tras varias vezes em 2 s: ele fica bravo e pede pra parar.

  NOVO NA v5 (junto com o app Tanque XiaoZhi)
   - Wi-Fi de casa: a rede "Tanque" continua sempre ligada (para configurar e para usar na rua).
     No app (Configuracoes > Wi-Fi do tanque) ou em http://192.168.4.1/wifi escolha a rede de casa
     e a senha. O tanque guarda, conecta sozinho ao ligar e o app acha o tanque na rede sozinho
     (nao precisa saber o IP). Tambem responde em http://tanque.local
   - Enquanto o celular estiver conectado na rede "Tanque", o tanque nao fica procurando o roteador
     (isso derrubava a conexao do celular).

  NOVO NA v4
   - Rosto no celular: abra http://192.168.4.1/rosto no celular preso na cabeca (rosto animado e voz).
     Em Ajustes > Rosto e luzes escolha o rosto na matriz, no celular ou nos dois.
   - Bateria (divisor 100k/22k no D32): nivel na matriz e rosto cansado quando esta baixa.
   - Modo Brincar: passeia sozinho e faz brincadeiras (danca, gira, olha em volta, cochila,
     acha voce); os olhos da matriz acompanham o movimento, como se o tanque fosse as pernas.
   - Rosto do amiguinho na telinha ST7735 (pisca, olha para onde vira, muda com os modos)
     e matriz WS2812 5x5 no D19; o servo da cabeca (sobe/desce) fica no D23 (mini-rosto, cor do modo, farol, arco-iris...), brilho limitado.
   - App novo: controle com 2 joysticks (motores | cabeca e antena), conducao
     Eco / Normal / Drive, modo bebe, manobras (meia-volta, 360, zigue-zague, dancinha).
   - Modos Siga (trava no alvo, balanco de rastreio, procura girando) e Fuja
     (vira, foge, vira de volta e vigia). Clique longo no botao abre os ajustes.
   - Filtro do sensor: media das leituras do meio (descarta a maior e a menor).
   - Calibracao guiada (7 etapas, a 7a e a matriz de LEDs): sentido, forca minima AUTOMATICA (pelo sensor), quanto
     anda por forca (pelo sensor), andar reto, giro 360 AUTOMATICO com um objeto
     (3 giros e media) e limites da cabeca e da antena.
   - Os ajustes da v3 continuam valendo (os campos novos entram no padrao).
  ============================================================================
*/
#include <Arduino.h>
#include <WiFi.h>
#include <WebServer.h>
#include <Preferences.h>
#include <ESPmDNS.h>
#include <esp_mac.h>
#include <driver/gpio.h>
#define USA_PS3 1                                  // 1 = controle de PS3 pelo ESP32-CAM (fio serial); 0 = sem controle
#define USA_TELA 0                                 // 0 = sem telinha ST7735 (os pinos 16/17 agora sao do ESP32-CAM)
#if USA_PS3
#define PINO_PONTE_RX 16                           // <- fio do TX do ESP32-CAM (IO14)
#define PINO_PONTE_TX 17                           // -> fio para o RX do ESP32-CAM (IO15), opcional: luzes e vibracao
String ps3Mac = "f8:2f:a8:7b:13:56";              // endereco Bluetooth do ESP32-CAM (o CAM avisa o atual)
#endif
#include <WiFiUdp.h>
#include <esp_system.h>
#include <stdarg.h>
#include <math.h>
#include <string.h>
#include <SPI.h>
#include <Adafruit_GFX.h>
#include <Adafruit_ST7735.h>
#include <Adafruit_NeoPixel.h>

// ---------------- tipos (ficam no topo: a IDE cria os prototipos antes da 1a funcao) ----------------
struct Ajustes {
  // ---- campos da v3 (NAO mudar a ordem: assim os ajustes salvos continuam valendo) ----
  uint8_t velMax, velRe, velGiro, velAuto;
  uint8_t distPara, distLento, distSeguir;
  uint16_t rampaMs, freioMs;
  uint8_t pwmMinE, pwmMinD;
  uint8_t kickPct; uint16_t kickMs;
  uint16_t pwmFreq;
  uint8_t turboVel, turboSeg;
  uint16_t giro180ms;                       // (v3) tempo de meia-volta usado se o giro nao foi calibrado
  bool invEsq, invDir, trocaLados, modoBebe;
  int8_t trim;
  uint8_t cabBaixo, cabCima, cabCentro;
  uint8_t cabVel;
  // ---- campos novos da v4 (sempre ACRESCENTAR no fim) ----
  uint8_t conducao;                         // 0 Eco, 1 Normal, 2 Drive
  uint8_t ecoMax, normalMax, driveMax;      // % de cada modo de conducao
  uint8_t piso;                             // 0 piso, 1 tapete
  uint16_t g360[2];                         // ms para girar 360 (piso, tapete); 0 = nao calibrado
  int16_t aj180;                            // ajuste (ms) somado a metade do 360
  uint8_t vel[4];                           // cm/s medidos a 30/50/70/90 %
  uint8_t sigaDist, sigaMin, sigaAlc, sigaVel, sigaProc, sigaAng, sigaBal, sigaTempo;
  uint8_t fujaMin, fujaDist, fujaModo, fujaVel, fujaVigia, fujaCaminho, fujaEspera;
  uint8_t filtroN;                          // leituras do filtro (3..9)
  uint8_t antEsq, antDir, antCentro;        // graus do servo da antena
  uint8_t calib;                            // etapas da calibracao concluidas (bits)
  // ---- rosto e luzes ----
  uint8_t ledModo;                          // 0 rosto, 1 cor do modo, 2 farol, 3 cor fixa, 4 arco-iris, 5 respiracao, 6 apagado
  uint8_t ledBrilho;                        // % (limitado a 30)
  uint8_t ledR, ledG, ledB;                 // cor fixa
  uint8_t matrizZigue, matrizGira;          // ligacao da matriz (zigue-zague) e rotacao 0..3
  uint8_t telaLiga;                         // rosto na telinha ST7735
  uint8_t rostoSono;                        // segundos sem brincar para cochilar (0 = nunca)
  uint8_t antenaLiga;                       // 1 = tem servo da antena no D23 (0 = so a cabeca)
  uint8_t matrizEspelho;                    // espelha o desenho da matriz (esquerda <-> direita)
  uint8_t jkMao;                            // jokenpo: distancia (cm) em que o sensor ve a mao do outro jogador
  uint8_t jkEspera;                         // jokenpo: segundos esperando a mao (depois mostra assim mesmo)
  uint8_t batLiga;                          // 1 = divisor de tensao ligado no D32
  uint16_t batDiv;                          // divisor x1000 (100k/22k = 5545); ajustado pelo multimetro
  uint8_t batCheia, batVazia;               // tensao em decimos de volt (4S: 168 = 16,8 V; 128 = 12,8 V)
  uint8_t batFraca;                         // % abaixo do qual ele fica cansado e mais devagar
  uint8_t rostoOnde;                        // rosto em: 0 matriz, 1 celular na cabeca, 2 os dois
};
enum Emocao { NORMAL, FELIZ, TRISTE, SURPRESA, BRAVO, SONO, AMOR, ASSUSTADO, RINDO, PISCADINHA, CANSADO, N_EMOCOES };
struct Rosto { float olhoH, olhoW, palpInt, palpExt, palpInf, sorriso, abre; uint8_t r, g, b; };
enum Modo { MANUAL, EXPLORAR, SIGA, VAI_VOLTA, RADAR, FUJA, BRINCAR, MANOBRA, N_MODOS };
enum Etapa { ANDA, RE, GIRA, MEIA_VOLTA, VARRE, APONTA };
struct Lado { uint8_t pa, pb, ca, cb; bool gir; int8_t sinal; uint32_t kickAte; int duty; };
struct Evento { uint32_t t; char txt[64]; };
struct Passo { int8_t tipo; int16_t valor; uint16_t ms; };   // manobra: 0 anda (valor=% frente), 1 gira (valor=graus, +dir), 2 pausa
struct Campo { const char* k; void* p; uint8_t tipo; int16_t mn, mx; };   // tipo 0 u8, 1 u16, 2 i8, 3 bool, 4 i16

// ---------------- pinos da placa soldada ----------------
#define PINO_IN1  27   // motor DIREITO
#define PINO_IN2  26   // motor DIREITO
#define PINO_IN3  25   // motor ESQUERDO
#define PINO_IN4  33   // motor ESQUERDO
#define PINO_TRIG 14
#define PINO_ECHO 34
#define PINO_CABECA 23 // servo da cabeca (sobe/desce), no conector da linha T
#define PINO_ANTENA -1 // sem servo da antena
#define CH_CABECA 4    // canais 4 e 5 = timer separado dos motores (0..3)
#define CH_ANTENA 5
// telinha ST7735 160x80 (SPI) e matriz de LEDs - pinos da placa soldada
#define PINO_TFT_SCLK 18
#define PINO_TFT_MOSI 15
#define PINO_TFT_RST   4
#define PINO_TFT_DC   16
#define PINO_TFT_CS   17
#define PINO_TFT_BLK   5
#define PINO_LEDS     19   // DIN da matriz WS2812 5x5, no conector da linha O (330 ohm no fio)
#define N_LEDS        25
#define PINO_BATERIA  32   // divisor 100k (da bateria) / 22k (para o GND) -> D32 (ADC1, livre na placa)

const char* WIFI_NOME  = "Tanque";
const char* WIFI_SENHA = "tanque123";

const float LIMITE_ABS = 0.80f;      // nada passa disso fora do turbo
const float LIMITE_BEBE = 0.45f;
const uint32_t HOMEM_MORTO_MANUAL_MS = 600;
const uint32_t HOMEM_MORTO_AUTO_MS   = 1500;
const uint16_t FREQS[] = {20, 50, 100, 150, 200, 300, 500, 1000, 2000, 5000, 10000};
const uint8_t VEL_PCT[4] = {30, 50, 70, 90};

// ---------------- PWM (core 2.x e 3.x/4.x) ----------------
#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
void pwmInicia(uint8_t pin, uint8_t ch, uint32_t f, uint8_t bits) { ledcAttachChannel(pin, f, bits, ch); }
void pwmMudaFreq(uint8_t pin, uint8_t ch, uint32_t f) { (void)ch; ledcChangeFrequency(pin, f, 12); }
void pwmEscreveRaw(uint8_t pin, uint8_t ch, uint32_t v) { (void)ch; ledcWrite(pin, v); }
#else
void pwmInicia(uint8_t pin, uint8_t ch, uint32_t f, uint8_t bits) { ledcSetup(ch, f, bits); ledcAttachPin(pin, ch); }
void pwmMudaFreq(uint8_t pin, uint8_t ch, uint32_t f) { (void)pin; ledcChangeFrequency(ch, f, 12); }
void pwmEscreveRaw(uint8_t pin, uint8_t ch, uint32_t v) { (void)pin; ledcWrite(ch, v); }
#endif
void pwmEscreve(uint8_t pin, uint8_t ch, uint32_t d255) { pwmEscreveRaw(pin, ch, d255 * 4095 / 255); }
void servoUs(uint8_t pin, uint8_t ch, uint32_t us) { pwmEscreveRaw(pin, ch, us * 16383UL / 20000UL); }

// ---------------- ajustes ----------------
const Ajustes PADRAO = {
  45, 30, 50, 35,  25, 60, 30,  600, 250,  45, 45,  90, 200,  500,  100, 3,  1200,
  false, false, false, true,  0,  60, 120, 90,  90,
  1, 35, 60, 80,  0, {0, 0}, 40, {0, 0, 0, 0},
  35, 20, 120, 40, 1, 60, 1, 8,
  50, 80, 0, 45, 1, 1, 2,
  5,  45, 135, 90,  0,
  0, 20, 0, 150, 255, 0, 0, 1, 60, 0, 0, 35, 10,
  0, 5545, 168, 128, 20, 0
};
Ajustes aj = PADRAO;
Preferences mem;
bool ajMudou = false; uint32_t ajMudouEm = 0;
void marcaMudou() { ajMudou = true; ajMudouEm = millis(); }

// ---------------- estado ----------------
WebServer server(80);
WiFiUDP udpAcha;                       // o app manda "TANQUE?" em broadcast na porta 4210 e o tanque responde com o IP
const uint16_t PORTA_ACHA = 4210;
const char* VERSAO_FW = "v5.3";
const char* NOME_MODO[] = {"Manual", "Explorar", "Siga", "Vai e volta", "Radar", "Fuja", "Brincar", "Manobra"};
Modo modo = MANUAL;
bool parado = false;
float joyX = 0, joyY = 0, headX = 0, headY = 0;
uint8_t padVel = 70;                       // velocidade do usuario (%): vale para o controle PS3, o app e a pagina; R1/R2 ou /vel; salva
bool turboPedido = false;
uint32_t ultComando = 0;
float frenteAtual = 0, giroAtual = 0, motEsq = 0, motDir = 0;
const char* aviso = ""; uint32_t avisoAte = 0;
void avisa(const char* m) { aviso = m; avisoAte = millis() + 3000; }
float batV = 0; int batPct = -1; bool batBaixa = false, batCritica = false; uint32_t batMostraAte = 0;   // bateria (se o divisor estiver ligado)
uint32_t turboIni = 0, turboFrioAte = 0; bool turboAtivo = false;

// sensor
volatile uint32_t ecoIni = 0, ecoDur = 0; volatile bool ecoNovo = false;
float bruto[9]; uint8_t nBruto = 0, iBruto = 0;
float dist = 400, distBruta = 400; uint32_t tBruta = 0, nLeituras = 0;
uint32_t ultDisparo = 0, ultEcoOk = 0; bool sensorOk = false;

// automaticos da v3
Etapa etapa = ANDA; uint32_t etapaAte = 0; int ladoGiro = 1;
float melhorDist = 0; uint32_t melhorT = 0, varreIni = 0;

// lados da ponte H
Lado ladoE = {PINO_IN3, PINO_IN4, 2, 3, false, 0, 0, 0};
Lado ladoD = {PINO_IN1, PINO_IN2, 0, 1, false, 0, 0, 0};

// comando "direto" (giros e movimentos medidos): ignora rampa e usa forca fixa
bool diretoAtivo = false; int8_t diretoFrente = 0, diretoGiro = 0; uint8_t diretoPct = 0;

// servos
float cabAtual = 90, cabAlvo = 90, antAtual = 90, antAlvo = 90; int cabUs = -1, antUs = -1;

// relatorio
const uint8_t N_EV = 40; Evento evs[N_EV]; uint8_t nEv = 0, iEv = 0;
uint32_t nObst = 0, nMorto = 0, nSensor = 0, nTurbo = 0, nKicks = 0, nCmd = 0, tAndando = 0, loopMax = 0, nBoots = 0, nBrown = 0;
float distMin = 400; const char* resetTxt = "";

void evento(const char* fmt, ...) {
  va_list a; va_start(a, fmt); vsnprintf(evs[iEv].txt, sizeof(evs[iEv].txt), fmt, a); va_end(a);
  evs[iEv].t = millis();
  Serial.printf("[%lu] %s\n", (unsigned long)evs[iEv].t, evs[iEv].txt);
  iEv = (iEv + 1) % N_EV; if (nEv < N_EV) nEv++;
}

const char* motivoReset(esp_reset_reason_t r) {
  switch (r) {
    case ESP_RST_POWERON: return "ligou a energia";
    case ESP_RST_BROWNOUT: return "QUEDA DE TENSAO (brownout)";
    case ESP_RST_PANIC: return "erro no programa";
    case ESP_RST_SW: return "reinicio pelo programa";
    case ESP_RST_INT_WDT: case ESP_RST_TASK_WDT: case ESP_RST_WDT: return "watchdog (travou)";
    case ESP_RST_EXT: return "botao EN";
    default: return "outro";
  }
}

float clampf(float v, float a, float b) { return v < a ? a : (v > b ? b : v); }
float aproxima(float v, float alvo, float passo) { return v < alvo ? fminf(v + passo, alvo) : fmaxf(v - passo, alvo); }

// ---------------- tabela de ajustes (serve para /cfg e /set) ----------------
Campo CAMPOS[] = {
  {"velMax", &aj.velMax, 0, 10, 100}, {"velRe", &aj.velRe, 0, 10, 100}, {"velGiro", &aj.velGiro, 0, 10, 100}, {"velAuto", &aj.velAuto, 0, 10, 80},
  {"distPara", &aj.distPara, 0, 10, 100}, {"distLento", &aj.distLento, 0, 20, 200}, {"distSeguir", &aj.distSeguir, 0, 15, 80},
  {"rampaMs", &aj.rampaMs, 1, 100, 3000}, {"freioMs", &aj.freioMs, 1, 50, 1500},
  {"pwmMinE", &aj.pwmMinE, 0, 0, 90}, {"pwmMinD", &aj.pwmMinD, 0, 0, 90}, {"kickPct", &aj.kickPct, 0, 0, 100}, {"kickMs", &aj.kickMs, 1, 0, 500},
  {"pwmFreq", &aj.pwmFreq, 1, 20, 10000}, {"turboVel", &aj.turboVel, 0, 50, 100}, {"turboSeg", &aj.turboSeg, 0, 1, 10}, {"giro180ms", &aj.giro180ms, 1, 300, 4000},
  {"invEsq", &aj.invEsq, 3, 0, 1}, {"invDir", &aj.invDir, 3, 0, 1}, {"trocaLados", &aj.trocaLados, 3, 0, 1}, {"modoBebe", &aj.modoBebe, 3, 0, 1},
  {"trim", &aj.trim, 2, -30, 30}, {"cabBaixo", &aj.cabBaixo, 0, 0, 180}, {"cabCima", &aj.cabCima, 0, 0, 180}, {"cabCentro", &aj.cabCentro, 0, 0, 180}, {"cabVel", &aj.cabVel, 0, 10, 250},
  {"conducao", &aj.conducao, 0, 0, 2}, {"ecoMax", &aj.ecoMax, 0, 10, 80}, {"normalMax", &aj.normalMax, 0, 10, 80}, {"driveMax", &aj.driveMax, 0, 10, 100},
  {"piso", &aj.piso, 0, 0, 1}, {"g360p", &aj.g360[0], 1, 0, 20000}, {"g360t", &aj.g360[1], 1, 0, 20000}, {"aj180", &aj.aj180, 4, -500, 500},
  {"vel0", &aj.vel[0], 0, 0, 255}, {"vel1", &aj.vel[1], 0, 0, 255}, {"vel2", &aj.vel[2], 0, 0, 255}, {"vel3", &aj.vel[3], 0, 0, 255},
  {"sigaDist", &aj.sigaDist, 0, 15, 150}, {"sigaMin", &aj.sigaMin, 0, 10, 100}, {"sigaAlc", &aj.sigaAlc, 0, 30, 250}, {"sigaVel", &aj.sigaVel, 0, 10, 80},
  {"sigaProc", &aj.sigaProc, 0, 0, 1}, {"sigaAng", &aj.sigaAng, 0, 15, 180}, {"sigaBal", &aj.sigaBal, 0, 0, 1}, {"sigaTempo", &aj.sigaTempo, 0, 2, 30},
  {"fujaMin", &aj.fujaMin, 0, 15, 150}, {"fujaDist", &aj.fujaDist, 0, 10, 250}, {"fujaModo", &aj.fujaModo, 0, 0, 1}, {"fujaVel", &aj.fujaVel, 0, 10, 80},
  {"fujaVigia", &aj.fujaVigia, 0, 0, 1}, {"fujaCaminho", &aj.fujaCaminho, 0, 0, 1}, {"fujaEspera", &aj.fujaEspera, 0, 0, 20},
  {"filtroN", &aj.filtroN, 0, 3, 9}, {"antEsq", &aj.antEsq, 0, 0, 180}, {"antDir", &aj.antDir, 0, 0, 180}, {"antCentro", &aj.antCentro, 0, 0, 180},
  {"calib", &aj.calib, 0, 0, 255},
  {"ledModo", &aj.ledModo, 0, 0, 6}, {"ledBrilho", &aj.ledBrilho, 0, 2, 30}, {"ledR", &aj.ledR, 0, 0, 255}, {"ledG", &aj.ledG, 0, 0, 255}, {"ledB", &aj.ledB, 0, 0, 255},
  {"matrizZigue", &aj.matrizZigue, 0, 0, 1}, {"matrizGira", &aj.matrizGira, 0, 0, 3}, {"telaLiga", &aj.telaLiga, 0, 0, 1}, {"rostoSono", &aj.rostoSono, 0, 0, 255}, {"antenaLiga", &aj.antenaLiga, 0, 0, 1}, {"matrizEspelho", &aj.matrizEspelho, 0, 0, 1}, {"jkMao", &aj.jkMao, 0, 10, 80}, {"jkEspera", &aj.jkEspera, 0, 3, 30},
  {"batLiga", &aj.batLiga, 0, 0, 1}, {"batDiv", &aj.batDiv, 1, 1000, 20000}, {"batCheia", &aj.batCheia, 0, 50, 255}, {"batVazia", &aj.batVazia, 0, 50, 255}, {"batFraca", &aj.batFraca, 0, 5, 60}, {"rostoOnde", &aj.rostoOnde, 0, 0, 2},
};
const int N_CAMPOS = sizeof(CAMPOS) / sizeof(CAMPOS[0]);

int leCampo(const Campo& c) {
  switch (c.tipo) {
    case 0: return *(uint8_t*)c.p;
    case 1: return *(uint16_t*)c.p;
    case 2: return *(int8_t*)c.p;
    case 3: return *(bool*)c.p ? 1 : 0;
    default: return *(int16_t*)c.p;
  }
}
void gravaCampo(const Campo& c, int v) {
  v = constrain(v, (int)c.mn, (int)c.mx);
  switch (c.tipo) {
    case 0: *(uint8_t*)c.p = v; break;
    case 1: *(uint16_t*)c.p = v; break;
    case 2: *(int8_t*)c.p = v; break;
    case 3: *(bool*)c.p = v != 0; break;
    default: *(int16_t*)c.p = v; break;
  }
}

void carregaAjustes() {
  mem.begin("tanque", true);
  size_t n = mem.getBytesLength("aj4");
  if (n > 0 && n <= sizeof(Ajustes)) mem.getBytes("aj4", &aj, n);   // v3 salvou menos bytes: o resto fica no padrao
  nBoots = mem.getUInt("boots", 0); nBrown = mem.getUInt("brown", 0);
  mem.end();
  if (aj.filtroN < 3 || aj.filtroN > 9) aj.filtroN = 5;
  if (aj.ledBrilho < 2 || aj.ledBrilho > 30) aj.ledBrilho = 20;
  aj.antenaLiga = 0;   // sem servo da antena: o pino dele e da matriz
}
void salvaAjustes() { mem.begin("tanque", false); mem.putBytes("aj4", &aj, sizeof(Ajustes)); mem.end(); ajMudou = false; }

// ---------------- motores ----------------
void aplicaFreq() {
  pwmMudaFreq(PINO_IN1, 0, aj.pwmFreq); pwmMudaFreq(PINO_IN2, 1, aj.pwmFreq);
  pwmMudaFreq(PINO_IN3, 2, aj.pwmFreq); pwmMudaFreq(PINO_IN4, 3, aj.pwmFreq);
}
float cmPorSeg(float pct);
void soltaLado(Lado& L) { pwmEscreve(L.pa, L.ca, 0); pwmEscreve(L.pb, L.cb, 0); L.gir = false; L.sinal = 0; L.duty = 0; }

void saidaLado(Lado& L, int8_t s, int duty, uint32_t agora, bool usaKick) {
  if (!L.gir || s != L.sinal) {
    L.gir = true; L.sinal = s;
    if (usaKick && aj.kickMs > 0 && aj.kickPct > 0) { L.kickAte = agora + aj.kickMs; nKicks++; } else L.kickAte = agora;
  }
  if ((int32_t)(L.kickAte - agora) > 0) duty = max(duty, (int)lroundf(aj.kickPct * 2.55f));
  duty = constrain(duty, 0, 255);
  if (s > 0) { pwmEscreve(L.pb, L.cb, 0); pwmEscreve(L.pa, L.ca, duty); }
  else       { pwmEscreve(L.pa, L.ca, 0); pwmEscreve(L.pb, L.cb, duty); }
  L.duty = s * duty;
}

void ladoMotor(Lado& L, float v, bool inverte, uint8_t pminPct, uint32_t agora) {
  if (inverte) v = -v;
  if (fabsf(v) < 0.02f) { soltaLado(L); return; }
  float p = pminPct / 100.0f;
  float f = p + (1 - p) * fabsf(v);
  if ((aj.calib & 4) && aj.vel[3] > 0) {   // calibrado: a forca que da a velocidade pedida (cm/s de verdade, pela tabela medida)
    float alvo = fabsf(v) * cmPorSeg(100), q = 100;
    for (int k = 5; k <= 100; k++) if (cmPorSeg(k) >= alvo) { q = k; break; }
    f = fmaxf(q / 100.0f, p);
  }
  saidaLado(L, v > 0 ? 1 : -1, (int)lroundf(f * 255), agora, true);
}

// valores logicos (esq, dir) de -1..1 -> pinos, com ajuste fino, inversao e troca
void aplicaMotores(uint32_t agora) {
  float e = motEsq, d = motDir;
  float t = aj.trim / 100.0f;
  if (t > 0) d *= (1 - t); else e *= (1 + t);
  if (aj.trocaLados) { float x = e; e = d; d = x; }
  ladoMotor(ladoE, e, aj.invEsq, aj.pwmMinE, agora);
  ladoMotor(ladoD, d, aj.invDir, aj.pwmMinD, agora);
}

// forca fixa em % (calibracao, giros e fuga): sem rampa e sem forca minima, com ajuste fino
void motorDireto(int8_t sE, int8_t sD, uint8_t pct, uint32_t agora, bool usaKick, bool comTrim) {
  float e = sE * pct / 100.0f, d = sD * pct / 100.0f;
  if (comTrim) { float t = aj.trim / 100.0f; if (t > 0) d *= (1 - t); else e *= (1 + t); }
  if (aj.trocaLados) { float x = e; e = d; d = x; }
  if (aj.invEsq) e = -e;
  if (aj.invDir) d = -d;
  if (fabsf(e) < 0.01f) soltaLado(ladoE); else saidaLado(ladoE, e > 0 ? 1 : -1, (int)lroundf(fabsf(e) * 255), agora, usaKick);
  if (fabsf(d) < 0.01f) soltaLado(ladoD); else saidaLado(ladoD, d > 0 ? 1 : -1, (int)lroundf(fabsf(d) * 255), agora, usaKick);
  motEsq = sE * pct / 100.0f; motDir = sD * pct / 100.0f;
}
// um lado so (calibracao): l 1 = esquerdo, 2 = direito
void motorUmLado(uint8_t l, int8_t s, uint8_t pct, uint32_t agora, bool usaKick) {
  motorDireto(l == 1 ? s : 0, l == 2 ? s : 0, pct, agora, usaKick, false);
}

void paraJa() { frenteAtual = giroAtual = motEsq = motDir = 0; diretoAtivo = false; soltaLado(ladoE); soltaLado(ladoD); }

// ---------------- velocidade e giro calibrados ----------------
float teto() {
  float t = (aj.conducao == 0 ? aj.ecoMax : aj.conducao == 1 ? aj.normalMax : aj.driveMax) / 100.0f;
  if (aj.modoBebe) t = fminf(fminf(t, aj.ecoMax / 100.0f), LIMITE_BEBE);
  if (batBaixa) t = fminf(t, 0.35f);       // cansado: anda mais devagar
  if (batCritica) t = fminf(t, 0.25f);     // quase vazia: so para voltar devagar
  return fminf(t, LIMITE_ABS);
}
uint8_t giroPct() { return (uint8_t)constrain((int)lroundf(fminf(aj.velGiro / 100.0f, aj.modoBebe ? LIMITE_BEBE : 1.0f) * 100), 20, 100); }
uint32_t tempo360() {
  uint16_t t = aj.g360[aj.piso ? 1 : 0];
  if (t == 0) t = aj.g360[aj.piso ? 0 : 1];
  if (t == 0) t = aj.giro180ms * 2;          // sem calibracao: usa o tempo de meia-volta da v3
  return t;
}
uint32_t tempoGraus(float graus) {
  float t360 = tempo360();
  if (fabsf(graus) >= 170 && fabsf(graus) <= 190) return (uint32_t)max(100.0f, t360 / 2 + aj.aj180);
  return (uint32_t)(t360 * fabsf(graus) / 360.0f);
}
// cm/s para uma forca em %, pela tabela medida (reta entre os pontos)
float cmPorSeg(float pct) {
  if (aj.vel[0] == 0 && aj.vel[1] == 0) return pct * 0.45f;   // sem medida: estimativa grosseira
  if (pct <= VEL_PCT[0]) return aj.vel[0] * pct / VEL_PCT[0];
  for (int i = 0; i < 3; i++) if (pct <= VEL_PCT[i + 1]) {
    float f = (pct - VEL_PCT[i]) / (float)(VEL_PCT[i + 1] - VEL_PCT[i]);
    return aj.vel[i] + (aj.vel[i + 1] - aj.vel[i]) * f;
  }
  return aj.vel[3];
}

// ---------------- sensor ----------------
float sonEsc = 1.0f, sonOff = 0;   // calibracao do sensor de distancia (objeto a 30 cm e a 100 cm): cm certo = lido * esc + off
void sonCarrega() { Preferences p; p.begin("sonar", true); sonEsc = constrain(p.getUShort("esc", 1000), 700, 1400) / 1000.0f; sonOff = constrain(p.getShort("off", 0), -30, 30); p.end(); }
void sonGuarda() { Preferences p; p.begin("sonar", false); p.putUShort("esc", (uint16_t)lroundf(sonEsc * 1000)); p.putShort("off", (int16_t)lroundf(sonOff)); p.end(); }
void IRAM_ATTR isrEco() {
  if (digitalRead(PINO_ECHO)) ecoIni = micros();
  else { ecoDur = micros() - ecoIni; ecoNovo = true; }
}

// media das leituras do meio: descarta a maior e a menor (ecos falsos)
float filtra() {
  uint8_t n = min(nBruto, aj.filtroN);
  if (n == 0) return 400;
  float v[9];
  for (uint8_t i = 0; i < n; i++) v[i] = bruto[(iBruto + 9 - 1 - i) % 9];
  for (uint8_t i = 1; i < n; i++) { float x = v[i]; int j = i - 1; while (j >= 0 && v[j] > x) { v[j + 1] = v[j]; j--; } v[j + 1] = x; }
  uint8_t a = n >= 4 ? 1 : 0, b = n >= 4 ? n - 1 : n;
  float s = 0; for (uint8_t i = a; i < b; i++) s += v[i];
  return s / (b - a);
}

void atualizaSensor(uint32_t agora) {
  if (agora - ultDisparo < 60) return;
  bool antes = sensorOk;
  if (ecoNovo) {
    noInterrupts(); uint32_t us = ecoDur; ecoNovo = false; interrupts();
    float cm = (us > 25000) ? 400 : fmaxf(2, us / 58.0f * sonEsc + sonOff);
    distBruta = cm; tBruta = ultDisparo;              // a leitura e do disparo anterior
    bruto[iBruto] = cm; iBruto = (iBruto + 1) % 9; if (nBruto < 9) nBruto++;
    dist = filtra(); nLeituras++;
    ultEcoOk = agora;
    if (dist < distMin) distMin = dist;
  }
  sensorOk = (agora - ultEcoOk) < 1000;
  if (!sensorOk) { dist = 400; distBruta = 400; }
  if (antes && !sensorOk) { nSensor++; evento("Sensor parou de responder"); }
  digitalWrite(PINO_TRIG, HIGH); delayMicroseconds(10); digitalWrite(PINO_TRIG, LOW);
  ultDisparo = agora;
}

// ---------------- servos ----------------
void atualizaServos(float dt) {
  cabAtual = aproxima(cabAtual, cabAlvo, aj.cabVel * dt);
  antAtual = aproxima(antAtual, antAlvo, aj.cabVel * dt);
  int us = 500 + (int)lroundf(cabAtual * 2000.0f / 180.0f);
  if (us != cabUs) { cabUs = us; servoUs(PINO_CABECA, CH_CABECA, us); }
  us = 500 + (int)lroundf(antAtual * 2000.0f / 180.0f);
  (void)us;   // sem servo da antena
}
// joystick da direita: mexe na velocidade (segura a posicao ao soltar)
void joystickServos(float dt) {
  float lo = min(aj.cabBaixo, aj.cabCima), hi = max(aj.cabBaixo, aj.cabCima);
  float sentido = aj.cabCima >= aj.cabBaixo ? 1 : -1;
  if (fabsf(headY) > 0.1f) cabAlvo = clampf(cabAtual + sentido * headY * 120 * dt * 3, lo, hi);
  lo = min(aj.antEsq, aj.antDir); hi = max(aj.antEsq, aj.antDir);
  sentido = aj.antDir >= aj.antEsq ? 1 : -1;
  if (aj.antenaLiga && fabsf(headX) > 0.1f) antAlvo = clampf(antAtual + sentido * headX * 120 * dt * 3, lo, hi);
}
void centralizaServos() { cabAlvo = aj.cabCentro; antAlvo = aj.antCentro; }

// ---------------- pagina (app) ----------------
const char PAGINA[] PROGMEM = R"HTML(<!doctype html><html lang="pt-br"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<meta name="theme-color" content="#0E1217"><title>Tanque Amiguinho</title>
<style>
:root{--bg:#0E1217;--c1:#161C23;--c2:#1E2730;--ln:#232C36;--ln2:#2A3440;--tx:#E6EDF3;--mu:#8B98A5;--mu2:#6B7885;--ac:#2DD4BF;--ac2:#99F6E4;--acbg:#10262A;--am:#F59E0B;--am2:#FBBF24;--rd:#EF4444;--rd2:#FCA5A5;--gr:#86EFAC}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html,body{margin:0;background:var(--bg);color:var(--tx);font-family:system-ui,-apple-system,"Segoe UI",Roboto,Inter,sans-serif;font-size:15px}
button{font:inherit;color:inherit;cursor:pointer;border:0}
h1{font-size:24px;margin:0;font-weight:700;letter-spacing:-.01em}h2{font-size:18px;margin:0}
p{margin:6px 0 0;color:var(--mu);line-height:1.45}
.vw{display:none}.vw.on{display:flex}
.pg{flex-direction:column;gap:16px;padding:18px 18px 28px;max-width:520px;margin:0 auto;min-height:100vh}
.card{background:var(--c1);border-radius:16px;padding:14px}
.row{display:flex;align-items:center;gap:10px}.sp{flex:1}
.bt{min-height:48px;border-radius:14px;padding:0 16px;background:var(--c1);border:1px solid var(--ln2);font-weight:600;display:flex;align-items:center;justify-content:center;gap:8px}
.bt.pri{background:var(--ac);color:#04201C;border:0}.bt.rd{background:#2A1416;color:var(--rd2);border:1px solid #4A1D21}
.bt.on{background:var(--acbg);border:1.5px solid var(--ac);color:var(--ac2)}
.bt:disabled,.chip:disabled{opacity:.4;cursor:default}
.ic{width:44px;height:44px;border-radius:12px;background:var(--c1);display:flex;align-items:center;justify-content:center;color:#C9D3DC;flex:none}
.lbl{font-size:12px;color:var(--mu);letter-spacing:.04em;text-transform:uppercase}
.big{font-size:28px;font-weight:700;font-variant-numeric:tabular-nums}
.ok{display:flex;align-items:center;gap:8px;background:#132A1E;color:var(--gr);border-radius:12px;padding:10px 12px;font-size:13px;font-weight:600}
.msg{background:#1F1A10;color:var(--am2);border-radius:12px;padding:10px 12px;font-size:13px;min-height:20px}
.msg:empty{display:none}
.bar{height:6px;background:var(--ln);border-radius:999px;overflow:hidden}.bar>div{height:100%;background:var(--ac)}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:10px}.grid3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px}
.chip{min-height:40px;border-radius:12px;padding:0 12px;background:var(--c2);border:1px solid var(--ln2);color:#C9D3DC;font-weight:600;font-size:14px}
.chip.on{background:var(--acbg);border:1.5px solid var(--ac);color:var(--ac2)}
.chips{display:flex;flex-wrap:wrap;gap:8px}
.tabs{display:flex;background:var(--c1);border-radius:12px;padding:4px;gap:4px}.tabs button{flex:1;min-height:40px;border-radius:9px;background:none;color:var(--mu);font-weight:600}
.tabs button.on{background:var(--ln2);color:var(--tx)}
/* campos */
.fl{padding:12px 0;border-bottom:1px solid var(--ln)}.fl:last-child{border-bottom:0}
.fh{display:flex;justify-content:space-between;align-items:baseline;gap:8px}.fh label{font-weight:600;font-size:14px}.fh b{color:var(--ac2);font-variant-numeric:tabular-nums;font-size:14px}
.sub{font-size:12px;color:var(--mu);margin-top:2px}
input[type=range]{width:100%;margin:10px 0 0;accent-color:var(--ac);height:28px}
.sw{width:50px;height:30px;border-radius:999px;background:#3A4552;display:flex;align-items:center;padding:3px;flex:none}
.sw span{width:24px;height:24px;border-radius:50%;background:#fff;transition:transform .15s}.sw[aria-checked=true]{background:var(--ac)}.sw[aria-checked=true] span{transform:translateX(20px)}
section.gr{background:var(--c1);border-radius:16px}
section.gr>button{width:100%;min-height:52px;display:flex;justify-content:space-between;align-items:center;padding:0 16px;background:none;font-weight:700;font-size:15px}
section.gr>div{padding:0 16px 8px}section.gr:not(.open)>div{display:none}
.srch{display:flex;align-items:center;gap:8px;background:var(--c1);border-radius:12px;padding:0 12px;color:var(--mu)}
.srch input{flex:1;background:none;border:0;color:var(--tx);font:inherit;min-height:46px;outline:none}
/* controle */
#ctl{flex-direction:column;height:100vh;height:100dvh;padding:10px 14px 12px;gap:10px;overflow:hidden;user-select:none;-webkit-user-select:none}
.top{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.net{display:flex;align-items:center;gap:6px;font-size:13px;color:var(--gr);font-weight:600}.net.off{color:var(--rd2)}
.badge{background:var(--c2);border-radius:999px;padding:6px 12px;font-size:13px;font-weight:700;color:var(--ac2);white-space:nowrap}
.seg{display:flex;background:var(--c1);border-radius:12px;padding:3px;gap:3px}.seg button{min-height:38px;padding:0 12px;border-radius:9px;background:none;color:var(--mu);font-weight:700;font-size:13px}
.seg button.on{background:var(--acbg);color:var(--ac2);box-shadow:inset 0 0 0 1.5px var(--ac)}
#bParar{background:var(--rd);color:#fff;font-weight:800;min-height:44px;padding:0 20px;border-radius:12px;letter-spacing:.04em}
#bParar.on{background:var(--am);color:#1A1204}
.main{flex:1;display:flex;align-items:center;justify-content:space-between;gap:14px;min-height:0}
.joyw{display:flex;flex-direction:column;align-items:center;gap:6px;flex:none}
.joyw .t{font-size:13px;font-weight:700}.joyw .s{font-size:12px;color:var(--mu)}
.joy{width:min(46vh,200px);height:min(46vh,200px);border-radius:50%;background:radial-gradient(circle,#1B232C 0,#141A20 70%);border:2px solid var(--ln);position:relative;touch-action:none}
.joy:before,.joy:after{content:"";position:absolute;background:var(--ln)}.joy:before{left:50%;top:12%;bottom:12%;width:1px}.joy:after{top:50%;left:12%;right:12%;height:1px}
.knob{position:absolute;left:31%;top:31%;width:38%;height:38%;border-radius:50%;background:var(--k);box-shadow:0 6px 18px rgba(0,0,0,.45);z-index:1;pointer-events:none}
.mid{flex:1;max-width:440px;display:flex;flex-direction:column;gap:8px;min-width:0}
.dist .bar{height:10px;display:flex;gap:3px;background:none}.dist .bar div{flex:1;border-radius:3px;background:var(--ln)}
.mini{display:flex;justify-content:space-between;font-size:12px;color:var(--mu);margin-top:8px;gap:8px}
.cmds{display:grid;grid-template-columns:repeat(6,1fr);gap:6px}
.cmds button{min-height:52px;border-radius:12px;background:var(--c1);border:1px solid var(--ln);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;font-size:12px;font-weight:600;color:#C9D3DC;padding:4px}
.cmds button:disabled{opacity:.4;cursor:default}
.cmds button.on{background:var(--acbg);border:1.5px solid var(--ac);color:var(--ac2)}
.cmds button.sf{border-color:#2B5A54}
.hint{font-size:11px;color:var(--mu2);text-align:center}
#aviso{font-size:13px;color:var(--am2);text-align:center;min-height:17px}
@media (orientation:portrait){#ctl{overflow:auto;height:auto;min-height:100vh}.main{flex-wrap:wrap;justify-content:space-around}.mid{order:-1;max-width:none;width:100%;flex:none}}
/* folhas */
.dim{position:fixed;inset:0;background:rgba(5,8,11,.65);display:none;z-index:5}.dim.on{display:block}
.sheet{position:fixed;left:50%;bottom:0;transform:translateX(-50%);width:min(760px,100%);max-height:92vh;overflow:auto;background:#121820;border-radius:20px 20px 0 0;padding:16px 18px 22px;display:none;z-index:6;flex-direction:column;gap:12px}
.sheet.on{display:flex}
.cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px}
.sec .lbl{margin-bottom:8px}
/* passos */
.stp{display:flex;align-items:center;gap:12px;background:var(--c1);border-radius:14px;padding:12px 14px;min-height:60px;text-align:left;width:100%}
.dot{width:28px;height:28px;border-radius:50%;border:2px solid var(--ln2);display:flex;align-items:center;justify-content:center;flex:none;font-size:13px;font-weight:700;color:var(--mu)}
.dot.ok{background:var(--ac);border-color:var(--ac);color:#04201C}
.kv{display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--ln);font-size:14px;gap:10px}.kv:last-child{border:0}.kv span:first-child{color:var(--mu)}.kv span:last-child{font-weight:600;text-align:right}
.ev{font-size:13px;padding:7px 0;border-bottom:1px solid var(--ln);display:flex;gap:10px}.ev span{color:var(--mu);font-variant-numeric:tabular-nums;flex:none;width:92px}
.tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.tiles div{background:var(--c1);border-radius:12px;padding:10px}.tiles b{display:block;font-size:20px;margin-top:2px}
.foot{margin-top:auto;display:flex;flex-direction:column;gap:10px}
</style></head><body>

<!-- ============ CONTROLE ============ -->
<div id="ctl" class="vw on">
 <div class="top">
  <div class="net" id="net"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19.5" r="1"/></svg><span>…</span></div>
  <span class="badge" id="modo">Manual</span>
  <button class="badge" id="bat" style="display:none;border:0" onclick="cmd('/bat?mostra=1')" aria-label="Mostrar bateria na matriz"></button>
  <div class="seg" id="cond" role="radiogroup" aria-label="Modo de condução"><button data-v="0">Eco</button><button data-v="1">Normal</button><button data-v="2">Drive</button></div>
  <div class="seg"><button id="bBebe" aria-pressed="false">Bebê</button></div>
  <div class="sp"></div>
  <button id="bParar">PARAR</button>
  <div class="sp"></div>
  <button class="ic" onclick="abre('sCmd')" aria-label="Mais comandos"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="4" width="6" height="6" rx="1.5"/><rect x="14" y="4" width="6" height="6" rx="1.5"/><rect x="4" y="14" width="6" height="6" rx="1.5"/><rect x="14" y="14" width="6" height="6" rx="1.5"/></svg></button>
  <button class="ic" onclick="go('home')" aria-label="Calibração e ajustes"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg></button>
 </div>
 <div class="main">
  <div class="joyw"><div class="t">Motores</div><div class="s" id="jmSub">Normal · até 60%</div><div class="joy" id="jm" style="--k:var(--ac)"><div class="knob"></div></div></div>
  <div class="mid">
   <div class="card dist">
    <div class="row" style="margin-bottom:8px"><span style="font-size:13px;color:var(--mu)">Obstáculo à frente</span><span class="sp"></span><b id="dTxt" style="font-size:18px">—</b></div>
    <div class="bar" id="dBar"><div></div><div></div><div></div><div></div><div></div></div>
    <div class="mini"><span id="pwmTxt">E 0% · D 0%</span><span id="srvTxt">Cabeça 90° · Antena 90°</span></div>
   </div>
   <div id="aviso"></div>
   <div class="cmds">
    <button class="sf" id="bBrincar" onclick="modo(S.m==6?0:6)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><circle cx="9" cy="10" r="1"/><circle cx="15" cy="10" r="1"/><path d="M8 14.5a5 5 0 0 0 8 0"/></svg>Brincar</button>
    <button class="sf" id="bSiga"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/></svg><span>Siga</span></button>
    <button class="sf" id="bFuja"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg><span>Fuja</span></button>
    <button onclick="man(1)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M7 20V9a5 5 0 0 1 10 0v4M14 10l3 3 3-3"/></svg>Meia-volta</button>
    <button onclick="man(2)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M20 12a8 8 0 1 1-3-6.2M20 4v5h-5"/></svg>Volta 360°</button>
    <button id="bTurbo"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg>Turbo</button>
    <button onclick="abre('sCmd')"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0"/></svg>Rosto</button>
    <button id="bLuz"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9V16h7v-2.1A6 6 0 0 0 12 3z"/></svg>Lanterna</button>
    <button onclick="abreJk()"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M7 11V6a1.5 1.5 0 0 1 3 0v4M10 10V4.5a1.5 1.5 0 0 1 3 0V10M13 10V5.5a1.5 1.5 0 0 1 3 0V12M16 11.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1a6 6 0 0 1-5.2-3L5 14.5a1.5 1.5 0 0 1 2.4-1.7L9 14"/></svg>Jokenpô</button>
    <button onclick="man(4)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>Dancinha</button>
    <button onclick="cmd('/cen')"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="2"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/></svg>Centralizar</button>
   </div>
   <div class="hint">Segure Siga ou Fuja para ajustar · segure Lanterna para as cores</div>
  </div>
  <div class="joyw"><div class="t" id="jhT">Cabeça e antena</div><div class="s" id="jhS">↕ cabeça · ↔ antena</div><div class="joy" id="jh" style="--k:var(--am)"><div class="knob"></div></div></div>
 </div>
</div>

<div class="dim" id="dim" onclick="fecha()"></div>
<!-- Mais comandos -->
<div class="sheet" id="sCmd" role="dialog" aria-label="Mais comandos">
 <div class="row"><h2>Mais comandos</h2><span class="sp"></span><button class="ic" onclick="fecha()" aria-label="Fechar">✕</button></div>
 <div class="cols">
  <div class="sec"><div class="lbl">Modos</div><div class="chips" id="cModos"></div></div>
  <div class="sec"><div class="lbl">Condução</div><div class="chips" id="cCond"></div></div>
  <div class="sec"><div class="lbl">Manobras</div><div class="chips" id="cMan"></div></div>
  <div class="sec"><div class="lbl">Rosto</div><div id="cOnde"></div><div class="chips" id="cEmo"></div>
   <p style="font-size:12px">No celular da cabeça, abra <b>192.168.4.1/rosto</b> (mesma rede "Tanque").</p><p style="font-size:12px">A expressão escolhida dura 10 s; depois ele volta a reagir sozinho.</p></div>
  <div class="sec"><div class="lbl">Luzes da matriz</div><div id="cLuz"></div><div class="chips" id="cCor" style="margin-top:6px"></div></div>
  <div class="sec"><div class="lbl">Brincar</div><div class="chips"><button class="chip" onclick="cmd('/bat?mostra=1');fecha()">Mostrar bateria</button><button class="chip" onclick="fecha();abreJk()">Jokenpô</button><button class="chip" onclick="man(4)">Dancinha</button></div></div>
 </div>
 <p style="font-size:13px">Manobras usam o tempo da calibração de giro. <b>Eco</b>: partida suave. <b>Normal</b>: padrão. <b>Drive</b>: resposta rápida e Turbo liberado. O modo bebê trava em Eco e no máximo 45%.</p>
</div>
<!-- Siga / Fuja -->
<div class="sheet" id="sSF" role="dialog" aria-label="Ajustes do Siga e do Fuja">
 <div class="row"><div class="tabs" style="width:180px"><button id="tSiga" onclick="abreSF(2)">Siga</button><button id="tFuja" onclick="abreSF(5)">Fuja</button></div><span class="sp"></span>
  <button class="bt pri" id="sfIni">Iniciar</button><button class="ic" onclick="fecha()" aria-label="Fechar">✕</button></div>
 <p id="sfTxt" style="margin:0;font-size:13px"></p>
 <div class="cols" id="sfCampos"></div>
</div>

<!-- Jokenpo -->
<div class="sheet" id="sJk" role="dialog" aria-label="Jokenpô">
 <div class="row"><h2>Jokenpô</h2><span class="sp"></span><span id="jkPl" class="badge">Você 0 × 0 Tanque</span><button class="ic" onclick="fecha()" aria-label="Fechar">✕</button></div>
 <div class="tabs"><button id="jkM1" onclick="jkModo(1)">Eu escolho a jogada dele</button><button id="jkM2" onclick="jkModo(2)">Ele sorteia</button></div>
 <div class="card" style="text-align:center;padding:16px"><div class="big" id="jkTxt" style="font-size:24px">Escolha a jogada do tanque</div><div class="sub" id="jkSub" style="margin-top:6px"></div></div>
 <div id="jkIni"></div>
 <div id="jkRes" style="display:none"><div class="lbl" style="margin-bottom:8px">O que o outro jogador mostrou?</div><div class="grid3" id="jkResB"></div></div>
 <div class="cols" id="jkCfg"></div>
 <div class="grid2"><button class="bt" onclick="cmd('/jk?x=1')">Cancelar rodada</button><button class="bt" onclick="cmd('/jk?z=1')">Zerar placar</button></div>
</div>

<!-- ============ CALIBRACAO: INICIO ============ -->
<div id="home" class="vw pg">
 <div class="row"><button class="ic" onclick="go('ctl')" aria-label="Voltar">‹</button><h1>Calibração</h1></div>
 <p style="margin:0">7 etapas curtas. Cada etapa salva sozinha no tanque quando termina, e continua valendo ao religar.</p>
 <div class="card"><div class="row"><span class="lbl">Progresso</span><span class="sp"></span><b id="hPct">0 de 7</b></div><div class="bar" style="margin-top:8px"><div id="hBar" style="width:0"></div></div></div>
 <div id="hLista" style="display:flex;flex-direction:column;gap:8px"></div>
 <button class="bt pri" id="hGo" onclick="continua()">Começar</button>
 <div class="grid2"><button class="bt" onclick="go('adv')">Ajustes avançados</button><button class="bt" onclick="go('rel')">Relatório</button></div>
 <button class="bt" onclick="exporta()">Baixar ajustes que deram certo</button>
 <button class="bt" onclick="location.href='/wifi'">Wi-Fi de casa (internet)</button>
 <button class="bt" onclick="if(confirm('Marcar todas as etapas como não feitas?'))cmd('/cal?a=zera')">Refazer a calibração do zero</button>
</div>

<!-- 1 Sentido -->
<div id="w1" class="vw pg">
 <div class="hdr"></div>
 <div><h1>As esteiras giraram para frente?</h1><p>Cada esteira gira 1 segundo. Diga para onde foi: se foi para trás, o app inverte sozinho.</p></div>
 <div class="msg">Tanque suspenso, esteiras sem tocar em nada.</div>
 <div class="card" id="se1"></div>
 <div class="card" id="se2"></div>
 <div class="ok" id="seOk" style="display:none"></div>
 <div class="foot"><button class="bt pri" onclick="okEtapa(0,'w2')">Confirmar e salvar</button></div>
</div>

<!-- 2 Forca -->
<div id="w2" class="vw pg">
 <div class="hdr"></div>
 <div><h1>Força mínima automática</h1><p>No chão, de frente para uma parede a uns 50 cm. A força sobe devagar e o sensor percebe sozinho quando o tanque começa a se mexer (ele gira um pouco sobre uma esteira).</p></div>
 <div class="tabs"><button id="fT1" onclick="fLado(1)">Esquerda</button><button id="fT2" onclick="fLado(2)">Direita</button></div>
 <div class="card row" style="gap:18px">
  <div style="position:relative;width:150px;height:150px;flex:none">
   <svg width="150" height="150" viewBox="0 0 176 176"><circle cx="88" cy="88" r="76" fill="none" stroke="#232C36" stroke-width="14"/><circle id="fRing" cx="88" cy="88" r="76" fill="none" stroke="#2DD4BF" stroke-width="14" stroke-linecap="round" stroke-dasharray="477.5" stroke-dashoffset="477.5" transform="rotate(-90 88 88)"/></svg>
   <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center"><span class="big" id="fPct">0%</span><span id="fFase" style="font-size:12px;color:var(--mu)">pronto</span></div>
  </div>
  <div style="display:flex;flex-direction:column;gap:12px"><div><div class="lbl">Parede</div><b id="fDist">—</b></div><div><div class="lbl">Início</div><b id="fD0">—</b></div></div>
 </div>
 <div class="card"><div class="kv"><span>Esquerda: partir · manter</span><span id="fRE">—</span></div><div class="kv"><span>Direita: partir · manter</span><span id="fRD">—</span></div></div>
 <div class="msg" id="fMsg"></div>
 <button class="bt" id="fManual" onclick="fToque()" style="display:none"></button>
 <div class="foot"><div class="grid2"><button class="bt rd" onclick="cmd('/cal?a=parar')">Parar</button><button class="bt pri" id="fGo" onclick="cmd('/cal?a=forca&b='+FL)">Medir</button></div>
 <button class="bt" onclick="go('w3')">Próxima etapa</button></div>
</div>

<!-- 3 Velocidade -->
<div id="w3" class="vw pg">
 <div class="hdr"></div>
 <div><h1>Quanto ele anda</h1><p>De frente para uma parede, a uns 30 cm. Em cada força ele se afasta de ré e volta, e o sensor mede quantos cm anda por segundo.</p></div>
 <div class="grid3"><div class="card"><div class="lbl">Força</div><b id="vPct">—</b></div><div class="card"><div class="lbl">Parede</div><b id="vDist">—</b></div><div class="card"><div class="lbl">Indo</div><b id="vInd">parado</b></div></div>
 <div class="card"><div class="lbl" style="margin-bottom:8px">Velocidade (cm/s) por força</div><svg id="vGraf" width="100%" height="190" viewBox="0 0 350 190" role="img"></svg></div>
 <div class="msg">Deixe 1,5 m livres atrás do tanque. Ele para sozinho perto da parede.</div>
 <div class="msg" id="vMsg"></div>
 <div class="foot"><div class="grid2"><button class="bt rd" onclick="cmd('/cal?a=parar')">Parar</button><button class="bt pri" onclick="cmd('/cal?a=vel')">Medir</button></div>
 <button class="bt" onclick="go('w4')">Próxima etapa</button></div>
</div>

<!-- 4 Reto -->
<div id="w4" class="vw pg">
 <div class="hdr"></div>
 <div><h1>Ele andou reto?</h1><p>Ele anda 3 s para frente (proteção ligada). Toque para onde ele puxou e repita até sair reto.</p></div>
 <button class="bt pri" onclick="cmd('/reto?s=3')">Andar 3 s</button>
 <div class="grid3"><button class="bt" onclick="trimMais(2)">◀ Esquerda</button><button class="bt on" onclick="okEtapa(3,'w5')">Reto ✓</button><button class="bt" onclick="trimMais(-2)">Direita ▶</button></div>
 <div class="card"><div class="row"><span class="lbl">Ajuste fino</span><span class="sp"></span><b id="rTxt">0</b></div>
  <div style="position:relative;height:10px;background:var(--ln);border-radius:999px;margin:12px 0 6px"><div style="position:absolute;left:50%;top:-3px;width:2px;height:16px;background:var(--mu2)"></div><div id="rMk" style="position:absolute;top:-4px;width:18px;height:18px;border-radius:50%;background:var(--ac);left:calc(50% - 9px)"></div></div>
  <div class="mini" style="margin-top:4px"><span>esquerda mais fraca</span><span>direita mais fraca</span></div></div>
 <div class="ok">✓ Cada toque já fica salvo no tanque</div>
 <div class="foot"><button class="bt" onclick="go('w5')">Pular</button></div>
</div>

<!-- 5 Giro -->
<div id="w5" class="vw pg">
 <div class="hdr"></div>
 <div><h1>Giro automático</h1><p>Ponha uma caixa a uns 40 cm na frente. Ele gira 360° e para quando reencontra a caixa na mesma distância. Faz 3 vezes e usa a média (mais vezes se variar muito).</p></div>
 <div class="tabs"><button id="gP0" onclick="setK('piso',0)">Piso</button><button id="gP1" onclick="setK('piso',1)">Tapete</button></div>
 <div class="grid2"><div class="card"><div class="lbl">Caixa antes do giro</div><b id="gD0">—</b></div><div class="card"><div class="lbl">Sensor agora</div><b id="gDb">—</b><div class="sub" id="gFx"></div></div></div>
 <div class="card" id="gRuns"></div>
 <div class="msg" id="gMsg"></div>
 <div class="foot"><div class="grid2"><button class="bt rd" onclick="cmd('/cal?a=parar')">Parar</button><button class="bt pri" onclick="cmd('/cal?a=giro&piso='+(C.piso||0))">Começar</button></div>
 <button class="bt" onclick="go('w6')">Próxima etapa</button></div>
</div>

<!-- 6 Cabeca e antena -->
<div id="w6" class="vw pg">
 <div class="hdr"></div>
 <div><h1>Limites da cabeça</h1><p>Escolha o ponto, leve a cabeça até o limite sem encostar em nada e marque. No limite de baixo, confira se a matriz não tampa o sensor (a distância no controle não pode mudar). Se o servo zumbir ou tremer, volte 5°.</p></div>
 <div class="chips" id="cbAlvos"></div>
 <div class="card row"><div><div class="lbl">Ângulo agora</div><div class="big" id="cbAng">90°</div><div class="sub" id="cbQual"></div></div></div>
 <div class="grid2" style="grid-template-columns:repeat(4,1fr)"><button class="bt" onclick="cbMove(-5)">−5°</button><button class="bt" onclick="cbMove(-1)">−1°</button><button class="bt" onclick="cbMove(1)">+1°</button><button class="bt" onclick="cbMove(5)">+5°</button></div>
 <div class="card" id="cbVals"></div>
 <button class="bt pri" id="cbMarca" onclick="cbMarca()">Marcar</button>
 <div class="foot"><button class="bt" onclick="okEtapa(5,'w7')">Próxima etapa</button></div>
</div>

<!-- 7 Matriz -->
<div id="w7" class="vw pg">
 <div class="hdr"></div>
 <div><h1>Matriz de LEDs</h1><p>Olhando o tanque de frente, confira se o desenho aparece certo na cabeça. Cada ajuste já fica salvo.</p></div>
 <button class="bt pri" onclick="mtz(1)">Mostrar a seta de teste</button>
 <div class="card"><b>1. A seta verde aponta para cima?</b><p style="font-size:13px">Se não, gire até ela apontar para cima.</p><div id="mGira"></div></div>
 <div class="card"><b>2. O LED vermelho está no canto de cima, à esquerda?</b><p style="font-size:13px">Se estiver à direita, ligue o espelho.</p><div id="mEsp"></div></div>
 <div class="card"><b>3. A seta saiu inteira?</b><p style="font-size:13px">Se saiu embaralhada, ligue o zigue-zague. Para ver a ordem da ligação, acenda um por um.</p><div id="mZig"></div><button class="bt" style="width:100%;margin-top:8px" onclick="mtz(2)">Acender um por um</button></div>
 <div class="card"><div id="mBri"></div></div>
 <div class="grid2"><button class="bt" onclick="verRostos()">Ver todas as expressões</button><button class="bt" onclick="mtz(0);setK('ledModo',2)">Testar lanterna</button></div>
 <div class="foot"><button class="bt pri" onclick="mtz(0);setK('ledModo',0);okEtapa(6,'pronto')">Terminar calibração</button></div>
</div>

<!-- Pronto -->
<div id="pronto" class="vw pg">
 <div style="text-align:center;margin-top:20px"><div style="width:72px;height:72px;border-radius:50%;background:var(--acbg);color:var(--ac);display:inline-flex;align-items:center;justify-content:center;font-size:36px">✓</div>
 <h1 style="margin-top:12px">Tanque calibrado</h1><p>Tudo ficou salvo no próprio tanque e continua valendo quando ele for religado.</p></div>
 <div class="card" id="pRes"></div>
 <div class="foot"><button class="bt pri" onclick="go('ctl')">Ir dirigir</button><button class="bt" onclick="exporta()">Baixar ajustes (mande na conversa)</button><button class="bt" onclick="go('adv')">Ver ajustes avançados</button></div>
</div>

<!-- Avancado -->
<div id="adv" class="vw pg">
 <div class="row"><button class="ic" onclick="go('home')" aria-label="Voltar">‹</button><h1>Ajustes avançados</h1></div>
 <div class="ok">✓ Cada mudança é salva no tanque na hora</div>
 <div class="srch">⌕<input id="busca" placeholder="Buscar ajuste" oninput="busca(this.value)"></div>
 <div id="advG" style="display:flex;flex-direction:column;gap:10px"></div>
 <div class="card"><b>Ajustar a leitura da bateria</b><p style="font-size:13px">Meça a bateria com o multímetro e digite a tensão. O tanque corrige o divisor sozinho.</p>
  <div class="row" style="margin-top:8px"><input id="batReal" type="number" step="0.01" placeholder="ex.: 15,80" style="flex:1;min-height:46px;border-radius:12px;border:1px solid var(--ln2);background:var(--c2);color:var(--tx);padding:0 12px;font:inherit"><button class="bt pri" onclick="ajBat()">Ajustar</button></div><div class="sub" id="batLeit" style="margin-top:6px"></div></div>
 <div class="card"><b>Deu certo?</b><p style="font-size:13px">Baixe os ajustes atuais e mande o arquivo na conversa para virarem o padrão do código.</p><div class="grid2" style="margin-top:10px"><button class="bt pri" onclick="exporta()">Baixar ajustes</button><button class="bt" onclick="copiaAj()">Copiar ajustes</button></div></div>
 <button class="bt rd" onclick="padrao()">Voltar ao padrão</button>
</div>

<!-- Relatorio -->
<div id="rel" class="vw pg">
 <div class="row"><button class="ic" onclick="go('home')" aria-label="Voltar">‹</button><h1>Relatório</h1><span class="sp"></span><button class="bt" onclick="relCarrega()">Atualizar</button></div>
 <div class="tiles" id="rT"></div>
 <div class="card" id="rInfo"></div>
 <div class="card"><div class="lbl" style="margin-bottom:6px">Eventos (mais novo primeiro)</div><div id="rEv"></div></div>
 <div class="grid2"><button class="bt" onclick="copiaRel()">Copiar</button><button class="bt rd" onclick="fetch('/zera').then(relCarrega)">Zerar contadores</button></div>
</div>

<script>
const $=id=>document.getElementById(id);
let S={},C={},view='ctl',busy=0,last=0,J={x:0,y:0,hx:0,hy:0,t:0},jFim=0,REL=null;
const MODOS=['Manual','Explorar','Siga','Vai e volta','Radar','Fuja','Brincar','Manobra'];
const COND=['Eco','Normal','Drive'];
const NOME_ET=['Sentido dos motores','Força mínima','Quanto ele anda','Andar reto','Giro 360°','Limites da cabeça','Matriz de LEDs'];
const TELA_ET=['w1','w2','w3','w4','w5','w6','w7'];

// ---------- rede ----------
function fx(u){const c=new AbortController();const t=setTimeout(()=>c.abort(),1800);return fetch(u,{signal:c.signal}).finally(()=>clearTimeout(t))}
function get(u){busy=1;last=Date.now();return fx(u).then(r=>r.json()).then(st).catch(()=>net(0)).finally(()=>busy=0)}
function cmd(u){return fx(u).then(r=>r.json()).then(j=>{if('velMax' in j)cfg(j);else st(j)}).catch(()=>net(0))}
function setK(k,v){C[k]=v;bindAll(k);return cmd('/set?k='+k+'&v='+v).then(()=>{if(view=='w7'&&mtzAt&&k.startsWith('matriz'))fx('/mtz?t='+mtzAt).catch(()=>{})})}
function carregaCfg(){return fx('/cfg').then(r=>r.json()).then(cfg).catch(()=>{})}
function net(ok){const n=$('net');n.classList.toggle('off',!ok);n.lastChild.textContent=ok?'Conectado':'Sem sinal'}
const r=v=>Math.round(v*100);
setInterval(()=>{if(busy)return;const now=Date.now();const ativo=J.x||J.y||J.hx||J.hy||J.t;
 if(view=='ctl'&&(ativo||now<jFim)){if(now-last<70)return;if(ativo)jFim=now+300;get(`/j?x=${r(J.x)}&y=${r(J.y)}&hx=${r(J.hx)}&hy=${r(J.hy)}&t=${J.t}`)}
 else if(now-last>=250)get('/st')},30);

// ---------- joysticks (cada um segue o seu dedo) ----------
function joy(id,cb){const b=$(id),k=b.querySelector('.knob');let pid=null;
 const mv=e=>{const q=b.getBoundingClientRect(),R=q.width/2;let x=(e.clientX-q.left-R)/R,y=(e.clientY-q.top-R)/R;const m=Math.hypot(x,y);if(m>1){x/=m;y/=m}
  k.style.transform=`translate(${x*R*.62}px,${y*R*.62}px)`;const dz=v=>Math.abs(v)<.08?0:v;cb(dz(x),dz(-y))};
 b.addEventListener('pointerdown',e=>{if(pid!==null)return;pid=e.pointerId;b.setPointerCapture(pid);mv(e);e.preventDefault()});
 b.addEventListener('pointermove',e=>{if(e.pointerId===pid)mv(e)});
 const up=e=>{if(e.pointerId!==pid)return;pid=null;k.style.transform='';cb(0,0);jFim=Date.now()+300};
 b.addEventListener('pointerup',up);b.addEventListener('pointercancel',up)}
joy('jm',(x,y)=>{J.x=x;J.y=y});joy('jh',(x,y)=>{J.hx=x;J.hy=y});
document.addEventListener('contextmenu',e=>e.preventDefault());

// ---------- botoes do controle ----------
$('cond').querySelectorAll('button').forEach(b=>b.onclick=()=>setK('conducao',+b.dataset.v));
$('bBebe').onclick=()=>setK('modoBebe',C.modoBebe?0:1);
$('bParar').onclick=()=>cmd('/p?v='+(S.p?0:1));
const tb=$('bTurbo');tb.onpointerdown=e=>{J.t=1;tb.setPointerCapture(e.pointerId)};tb.onpointerup=tb.onpointercancel=()=>{J.t=0};
function man(i){cmd('/man?v='+i);fecha()}
const EMOS=[[-1,'Automático'],[0,'Normal'],[1,'Feliz'],[8,'Rindo'],[9,'Piscadinha'],[10,'Cansado'],[6,'Amor'],[3,'Surpresa'],[2,'Triste'],[4,'Bravo'],[5,'Sono'],[7,'Assustado']];
const JK=['','Pedra ✊','Papel ✋','Tesoura ✌️'];
let JKM=1;const MAO=(n,v,fn)=>`<button class="bt" style="min-height:76px;font-size:16px;flex-direction:column;gap:2px" onclick="${fn}(${v})"><span style="font-size:30px">${['','✊','✋','✌️'][v]}</span>${n}</button>`;
function jkModo(m){JKM=m;$('jkM1').classList.toggle('on',m==1);$('jkM2').classList.toggle('on',m==2);
 $('jkIni').innerHTML=m==1?`<div class="grid3">${MAO('Pedra',1,'jk')}${MAO('Papel',2,'jk')}${MAO('Tesoura',3,'jk')}</div>`:`<button class="bt pri" style="width:100%;min-height:60px" onclick="jk(0)">Começar · ele sorteia</button>`;
 if(!S.jk)$('jkTxt').textContent=m==1?'Escolha a jogada do tanque':'O tanque vai sortear';$('jkSub').textContent='Ele conta 3, 2, 1 balançando a cabeça e só mostra a jogada quando o sensor vê a mão do outro jogador a uns '+(C.jkMao||35)+' cm.'}
function abreJk(){fecha();if(!$('jkCfg').children.length){$('jkCfg').append(campo(['jkMao','Distância da mão',' cm',10,80,'o sensor precisa ver a mão mais perto que isso']),campo(['jkEspera','Esperar a mão até',' s',3,30,'depois mostra assim mesmo']));$('jkResB').innerHTML=MAO('Pedra',1,'jkR')+MAO('Papel',2,'jkR')+MAO('Tesoura',3,'jkR')}jkModo(JKM);abre('sJk')}
function jk(v){cmd('/jk?v='+v)}
function jkR(v){cmd('/jk?r='+v)}
function corFixa(r,g,b){setK('ledR',r).then(()=>setK('ledG',g)).then(()=>setK('ledB',b)).then(()=>{if(C.ledModo!=3&&C.ledModo!=5)setK('ledModo',3)})}
function modo(m){cmd('/m?v='+m)}
function segura(id,m){const b=$(id);let tm=null,longo=false;
 b.onpointerdown=e=>{longo=false;tm=setTimeout(()=>{longo=true;abreSF(m)},500)};
 b.onpointerup=()=>{clearTimeout(tm);if(!longo)modo(S.m==m?0:m)};b.onpointerleave=b.onpointercancel=()=>clearTimeout(tm)}
segura('bSiga',2);segura('bFuja',5);
let ledAntes=0;{const b=$('bLuz');let tm=null,longo=false;
 b.onpointerdown=()=>{longo=false;tm=setTimeout(()=>{longo=true;abre('sCmd')},500)};
 b.onpointerup=()=>{clearTimeout(tm);if(longo)return;if(C.ledModo==2)setK('ledModo',ledAntes==2?0:ledAntes);else{ledAntes=C.ledModo||0;setK('ledModo',2)}};
 b.onpointerleave=b.onpointercancel=()=>clearTimeout(tm)}

// ---------- folhas ----------
function abre(id){$('dim').classList.add('on');$(id).classList.add('on')}
function fecha(){document.querySelectorAll('.sheet,.dim').forEach(e=>e.classList.remove('on'))}
let sfModo=2;const SFC={};
function abreSF(m){sfModo=m;$('tSiga').classList.toggle('on',m==2);$('tFuja').classList.toggle('on',m==5);
 const c=$('sfCampos');if(!SFC[m]){const L=m==2?SIGA:FUJA,a=document.createElement('div'),b=document.createElement('div');
  L.forEach((f,i)=>(i<Math.ceil(L.length/2)?a:b).appendChild(campo(f)));SFC[m]=[a,b]}
 c.innerHTML='';c.append(...SFC[m]);
 $('sfTxt').textContent=m==2?'Trava no objeto mais perto dentro do alcance e segue. Se perder, para e procura girando de 15 em 15°: primeiro para o lado onde ele sumiu, depois o outro, depois 360°.':'Vigia parado. Se algo chegar mais perto que a distância mínima (3 médias seguidas), vira, foge, vira de volta e continua vigiando.';
 $('sfIni').onclick=()=>{modo(m);fecha()};abre('sSF')}
function montaCmd(){
 $('cModos').innerHTML=MODOS.slice(0,7).map((n,i)=>`<button class="chip" data-m="${i}" onclick="modo(${i});fecha()">${n}</button>`).join('');
 $('cCond').innerHTML=COND.map((n,i)=>`<button class="chip" data-c="${i}" onclick="setK('conducao',${i})">${n} <span data-cv="${i}"></span></button>`).join('')+`<button class="chip" id="cBebe" onclick="setK('modoBebe',C.modoBebe?0:1)">Modo bebê</button>`;
 $('cEmo').innerHTML=EMOS.map(e=>`<button class="chip" data-e="${e[0]}" onclick="cmd('/emo?v=${e[0]}')">${e[1]}</button>`).join('');
 $('cOnde').append(campo(['rostoOnde','Mostrar o rosto em','r',[[0,'Matriz'],[1,'Celular'],[2,'Os dois']]]));
 $('cLuz').append(campo(LUZ_MODO),campo(['ledBrilho','Brilho','%',2,30,'limitado para não puxar corrente demais']));
 $('cCor').innerHTML=[[45,212,191],[255,140,0],[255,0,0],[0,80,255],[160,0,255],[255,255,255],[255,60,160]].map(c=>`<button class="chip" aria-label="Cor" style="width:40px;background:rgb(${c})" onclick="corFixa(${c})"></button>`).join('');
 $('cMan').innerHTML=['Meia-volta ◀','Meia-volta ▶','Volta 360°','Zigue-zague','Dancinha'].map((n,i)=>`<button class="chip" onclick="man(${i})">${n}</button>`).join('')}


// ---------- campos de ajuste ----------
const LUZ_MODO=['ledModo','Mostrar na matriz','r',[[0,'Rosto'],[1,'Cor do modo'],[2,'Lanterna'],[3,'Cor fixa'],[4,'Arco-íris'],[5,'Respiração'],[6,'Apagada']]];
const SIGA=[['sigaDist','Distância para ficar',' cm',15,150],['sigaMin','Distância mínima',' cm',10,100,'nunca chega mais perto'],['sigaAlc','Alcance para travar no alvo',' cm',30,250],['sigaVel','Velocidade máxima','%',10,80],['sigaProc','Procurar se perder o alvo','b',0,1,'gira para o lado onde ele sumiu'],['sigaAng','Ângulo da procura','°',15,180,'depois tenta 360°'],['sigaBal','Balanço de rastreio','b',0,1,'vira um pouco para cada lado enquanto segue'],['sigaTempo','Tempo de procura',' s',2,30,'depois para e avisa'],['filtroN','Filtro do sensor',' leituras',3,9,'descarta a maior e a menor e faz a média']];
const FUJA=[['fujaMin','Distância mínima',' cm',15,150,'foge se algo chegar mais perto'],['fujaDist','Distância da fuga',' cm',10,250,'calculada pela velocidade medida'],['fujaModo','Como fugir','r',[[0,'Vira e anda'],[1,'Só ré']],0,'de ré ele não enxerga atrás'],['fujaVel','Velocidade da fuga','%',10,80],['fujaVigia','Virar de volta e vigiar','b',0,1,'olha de novo para o objeto e continua monitorando'],['fujaCaminho','Olhar o caminho na fuga','b',0,1,'para se algo aparecer na frente'],['fujaEspera','Espera antes de fugir de novo',' s',0,20],['filtroN','Filtro do sensor',' leituras',3,9,'descarta a maior e a menor e faz a média']];
const GRUPOS=[
['Segurança',[['modoBebe','Modo bebê','b',0,1,'Teto de 45%, sempre Eco e sem turbo'],['ecoMax','Eco: velocidade máxima','%',10,80],['normalMax','Normal: velocidade máxima','%',10,80],['driveMax','Drive: velocidade máxima','%',10,100,'nada passa de 80% fora do turbo'],['velRe','Ré máxima','%',10,100],['distPara','Distância de parada',' cm',10,100],['distLento','Distância para desacelerar',' cm',20,200]]],
['Motores',[['pwmMinE','Força mínima · esquerda','%',0,90],['pwmMinD','Força mínima · direita','%',0,90],['kickPct','Arranque','%',0,100,'empurrão curto para a esteira começar a girar'],['kickMs','Tempo do arranque',' ms',0,500],['rampaMs','Rampa de partida',' ms',100,3000,'Eco ×1,6 · Drive ×0,6'],['freioMs','Rampa de freio',' ms',50,1500],['pwmFreq','Frequência do PWM','r',[[50,'50 Hz'],[100,'100 Hz'],[200,'200 Hz'],[500,'500 Hz'],[1000,'1 kHz']]],['invEsq','Inverter esquerda','b',0,1],['invDir','Inverter direita','b',0,1],['trocaLados','Trocar os lados','b',0,1]]],
['Andar reto',[['trim','Ajuste fino','%',-30,30,'+ direita mais fraca · − esquerda mais fraca']]],
['Sensor e filtro',[['filtroN','Filtro do sensor',' leituras',3,9,'descarta a maior e a menor e faz a média']]],
['Velocidade × força',[['vel0','A 30% anda',' cm/s',0,120],['vel1','A 50% anda',' cm/s',0,120],['vel2','A 70% anda',' cm/s',0,150],['vel3','A 90% anda',' cm/s',0,200]]],
['Giro 180° e 360°',[['piso','Chão agora','r',[[0,'Piso'],[1,'Tapete']]],['g360p','360° no piso',' ms',0,8000,'0 = não calibrado'],['g360t','360° no tapete',' ms',0,8000],['aj180','Ajuste do 180°',' ms',-500,500,'somado à metade do 360°'],['velGiro','Força do giro','%',10,100],['giro180ms','Meia-volta sem calibração',' ms',300,4000]]],
['Cabeça e antena',[['cabBaixo','Cabeça · baixo','°',0,180],['cabCentro','Cabeça · centro','°',0,180],['cabCima','Cabeça · cima','°',0,180],['antEsq','Antena · esquerda','°',0,180],['antCentro','Antena · centro','°',0,180],['antDir','Antena · direita','°',0,180],['cabVel','Velocidade dos servos','°/s',10,250]]],
['Rosto e luzes',[['rostoOnde','Rosto em','r',[[0,'Matriz'],[1,'Celular'],[2,'Os dois']],0,'celular: abra 192.168.4.1/rosto no celular da cabeça'],['telaLiga','Rosto na telinha','b',0,1],LUZ_MODO,['ledBrilho','Intensidade da luz da matriz','%',2,30,'30% no máximo: 25 LEDs puxam até 1,5 A no 100%'],['rostoSono','Cochilar sem brincar',' s',0,255,'0 = nunca dorme'],['matrizGira','Girar o desenho da matriz','r',[[0,'0°'],[1,'90°'],[2,'180°'],[3,'270°']],0,'use se o rosto sair de lado no pan-tilt'],['matrizZigue','Matriz ligada em zigue-zague','b',0,1,'ligue se o desenho sair embaralhado'],['matrizEspelho','Espelhar a matriz','b',0,1]]],
['Bateria',[['batLiga','Medir a bateria','b',0,1,'ligue só depois de montar o divisor 100k/22k no D32'],['batCheia','Bateria cheia','dV',100,200,'4S: 16,8 V'],['batVazia','Bateria vazia','dV',90,160,'4S: 12,8 V (3,2 V por célula)'],['batFraca','Fica cansado abaixo de','%',5,60,'e anda no máximo a 35%']]],
['Jokenpô',[['jkMao','Distância da mão',' cm',10,80,'o sensor precisa ver a mão mais perto que isso'],['jkEspera','Esperar a mão até',' s',3,30,'depois mostra assim mesmo']]],
['Turbo',[['turboVel','Força do turbo','%',50,100,'só no Drive, nunca no modo bebê'],['turboSeg','Duração do turbo',' s',1,10]]],
['Modos automáticos',[['velAuto','Velocidade do Explorar e Vai e volta','%',10,80]]],
['Siga',SIGA],['Fuja',FUJA]];
const BIND={};let mexendo=0;
function bind(k,fn){(BIND[k]=BIND[k]||[]).push(fn)}
function bindAll(k){(BIND[k]||[]).forEach(f=>f(C[k]))}
function campo(f){const[k,l,u,a,b,sub]=f;const d=document.createElement('div');d.className='fl';d.dataset.s=(l+' '+(sub||'')).toLowerCase();
 const sb=sub?`<div class="sub">${sub}</div>`:'';
 if(u=='b'){d.innerHTML=`<div class="row"><div class="sp"><div style="font-weight:600;font-size:14px">${l}</div>${sb}</div><button class="sw" role="switch" aria-checked="false" aria-label="${l}"><span></span></button></div>`;
  const s=d.querySelector('.sw');s.onclick=()=>setK(k,C[k]?0:1);bind(k,v=>s.setAttribute('aria-checked',v?'true':'false'))}
 else if(u=='r'){d.innerHTML=`<div style="font-weight:600;font-size:14px;margin-bottom:8px">${l}</div><div class="chips">${a.map(o=>`<button class="chip" data-v="${o[0]}">${o[1]}</button>`).join('')}</div>${sb}`;
  const bs=d.querySelectorAll('.chip');bs.forEach(x=>x.onclick=()=>setK(k,+x.dataset.v));bind(k,v=>bs.forEach(x=>x.classList.toggle('on',+x.dataset.v==v)))}
 else{d.innerHTML=`<div class="fh"><label>${l}</label><b></b></div>${sb}<input type="range" min="${a}" max="${b}" aria-label="${l}">`;
  const i=d.querySelector('input'),o=d.querySelector('b');let tm=null;
  const fm=v=>u=='dV'?(v/10).toFixed(1).replace('.',',')+' V':v+u;
  i.oninput=()=>{o.textContent=fm(i.value);mexendo=Date.now();clearTimeout(tm);tm=setTimeout(()=>setK(k,i.value),250)};
  bind(k,v=>{if(v===undefined)return;o.textContent=fm(v);if(document.activeElement!==i||Date.now()-mexendo>1500)i.value=v})}
 bindAll(k);return d}
function montaAdv(){const g=$('advG');g.innerHTML='';GRUPOS.forEach((G,n)=>{const s=document.createElement('section');s.className='gr'+(n<2?' open':'');
 const h=document.createElement('button');h.innerHTML=`${G[0]}<span style="color:var(--mu)">▾</span>`;h.onclick=()=>s.classList.toggle('open');
 const c=document.createElement('div');G[1].forEach(f=>c.appendChild(campo(f)));s.append(h,c);g.appendChild(s)})}
function busca(q){q=q.trim().toLowerCase();document.querySelectorAll('#advG section').forEach(s=>{let n=0;s.querySelectorAll('.fl').forEach(f=>{const v=!q||f.dataset.s.includes(q)||s.firstChild.textContent.toLowerCase().includes(q);f.style.display=v?'':'none';if(v)n++});
 s.style.display=n?'':'none';if(q)s.classList.add('open')})}
function cfg(j){const pend=C[CB[cbAtual][0]]==null;C=j;Object.keys(BIND).forEach(bindAll);if(view=='w6'&&pend)cbSel(cbAtual);atualizaCfgUI()}
function ajBat(){const v=parseFloat(($('batReal').value||'').replace(',','.'));if(!(v>5&&v<30))return alert('Digite a tensão, ex.: 15,8');cmd('/bat?real='+Math.round(v*100))}
function exporta(){const a=document.createElement('a');a.href='/baixar';a.download='ajustes_tanque_v4.json';document.body.appendChild(a);a.click();a.remove()}
function copiaAj(){fx('/cfg').then(r=>r.text()).then(t=>{(navigator.clipboard&&isSecureContext?navigator.clipboard.writeText(t):Promise.reject()).then(()=>alert('Ajustes copiados! Cole na conversa.')).catch(()=>prompt('Copie os ajustes e cole na conversa:',t))})}
function padrao(){if(confirm('Voltar todos os ajustes ao padrão? A calibração vai precisar ser refeita.'))cmd('/padrao')}

// ---------- navegacao ----------
function go(v){view=v;fecha();document.querySelectorAll('.vw').forEach(e=>e.classList.toggle('on',e.id==v));scrollTo(0,0);
 if(v=='adv'&&!$('advG').children.length)montaAdv();if(v=='rel')relCarrega();if(v=='w6')cbSel(cbAtual);if(v!='ctl')carregaCfg();atualizaCfgUI()}
function okEtapa(b,prox){cmd('/cal?a=ok&b='+b).then(()=>go(prox))}
function continua(){const cb=S.cb||0;for(let i=0;i<7;i++)if(!(cb>>i&1))return go(TELA_ET[i]);go('pronto')}
document.querySelectorAll('.hdr').forEach((h,i)=>{h.className='row';h.innerHTML=`<button class="ic" onclick="go('home')" aria-label="Voltar">‹</button><div class="sp"><div class="lbl">Etapa ${i+1} de 7 · ${NOME_ET[i]}</div><div class="bar" style="margin-top:6px"><div style="width:${(i+1)/7*100}%"></div></div></div>`});

// ---------- etapa 1: sentido ----------
function montaSentido(){[1,2].forEach(l=>{const n=l==1?'esquerda':'direita',k=l==1?'invEsq':'invDir';
 $('se'+l).innerHTML=`<div class="row" style="margin-bottom:10px"><b>Esteira ${n}</b><span class="sp"></span><button class="bt" style="min-height:40px" onclick="cmd('/cal?a=sentido&b=${l}')">Girar 1 s</button></div>
 <div class="grid2"><button class="bt" onclick="sentido(${l},1)">▲ Frente</button><button class="bt" onclick="sentido(${l},0)">▼ Trás</button></div>`})}
function sentido(l,frente){const k=l==1?'invEsq':'invDir',n=l==1?'Esquerda':'Direita';const e=$('seOk');e.style.display='flex';
 if(frente){e.textContent='✓ '+n+' certa'}else{setK(k,C[k]?0:1);e.textContent='✓ '+n+' invertida automaticamente. Gire de novo para conferir.'}}
montaSentido();

// ---------- etapa 2: forca ----------
let FL=1;function fLado(l){FL=l;$('fT1').classList.toggle('on',l==1);$('fT2').classList.toggle('on',l==2);$('fGo').textContent='Medir '+(l==1?'esquerda':'direita')}fLado(1);
function fToque(){cmd('/cal?a='+(S.cf==1?'girou':'parou'))}

// ---------- etapa 3: grafico ----------
function grafico(){const v=[C.vel0,C.vel1,C.vel2,C.vel3].map(x=>x||0),P=[30,50,70,90],mx=Math.max(20,...v)*1.15,H=140;let s='';
 [.25,.5,.75].forEach(f=>{const y=10+H-f*H;s+=`<line x1="10" x2="340" y1="${y}" y2="${y}" stroke="#232C36"/>`});s+=`<line x1="10" x2="340" y1="${10+H}" y2="${10+H}" stroke="#3A4552"/>`;
 v.forEach((c,i)=>{const x=28+i*80,med=S.ct==3&&S.ci==i;if(c&&!med){const h=Math.max(4,c/mx*H),y=10+H-h;s+=`<path d="M${x} ${10+H}V${y+4}a4 4 0 0 1 4-4h40a4 4 0 0 1 4 4V${10+H}Z" fill="#2DD4BF"><title>${P[i]}%: ${c} cm/s</title></path><text x="${x+24}" y="${y-6}" text-anchor="middle" fill="#E6EDF3" font-size="13" font-weight="600">${c}</text>`}
 else s+=`<rect x="${x}" y="${10+H-34}" width="48" height="34" rx="4" fill="none" stroke="${med?'#2DD4BF':'#3A4552'}" stroke-dasharray="4 4"/><text x="${x+24}" y="${H-30}" text-anchor="middle" fill="${med?'#99F6E4':'#6B7885'}" font-size="12">${med?'medindo':'—'}</text>`;
 s+=`<text x="${x+24}" y="${H+30}" text-anchor="middle" fill="#8B98A5" font-size="12">${P[i]}%</text>`});$('vGraf').innerHTML=s}

// ---------- etapa 4: reto ----------
function trimMais(d){setK('trim',Math.max(-30,Math.min(30,(C.trim||0)+d)))}

// ---------- etapa 6: cabeca e antena ----------
const CB=[['cabBaixo','Cabeça · baixo','cab'],['cabCentro','Cabeça · centro','cab'],['cabCima','Cabeça · cima','cab'],['antEsq','Antena · esquerda','ant'],['antCentro','Antena · centro','ant'],['antDir','Antena · direita','ant']];
let cbAtual=2,cbG=90;
function cbSel(i){if(!C.antenaLiga&&i>2)i=2;cbAtual=i;cbG=C[CB[i][0]]??90;$('cbAlvos').innerHTML=CB.slice(0,C.antenaLiga?6:3).map((c,n)=>`<button class="chip${n==i?' on':''}" onclick="cbSel(${n})">${c[1]}</button>`).join('');cbMove(0)}
function cbMove(d){cbG=Math.max(0,Math.min(180,cbG+d));$('cbAng').textContent=cbG+'°';$('cbQual').textContent=CB[cbAtual][1];$('cbMarca').textContent=`Marcar ${cbG}° como ${CB[cbAtual][1].toLowerCase()}`;fx('/'+CB[cbAtual][2]+'?g='+cbG).catch(()=>{})}
function cbMarca(){setK(CB[cbAtual][0],cbG).then(cbVals)}
let mtzAt=0,verTm=null;
function mtz(t){mtzAt=t;clearInterval(verTm);fx('/mtz?t='+t).catch(()=>{})}
function verRostos(){mtz(0);if(C.ledModo!=0)setK('ledModo',0);let i=0;const L=[0,1,8,9,6,3,2,4,5,7];clearInterval(verTm);
 const f=()=>{if(i>=L.length){clearInterval(verTm);cmd('/emo?v=-1');return}cmd('/emo?v='+L[i++])};f();verTm=setInterval(f,1500)}
function montaMatriz(){$('mGira').append(campo(['matrizGira','Girar o desenho','r',[[0,'0°'],[1,'90°'],[2,'180°'],[3,'270°']]]));
 $('mEsp').append(campo(['matrizEspelho','Espelhar (esquerda ↔ direita)','b',0,1]));$('mZig').append(campo(['matrizZigue','Ligada em zigue-zague','b',0,1]));
 $('mBri').append(campo(['ledBrilho','Intensidade da luz','%',2,30,'30% no máximo para não puxar corrente demais']))}
function cbVals(){$('cbVals').innerHTML=CB.slice(0,C.antenaLiga?6:3).map(c=>`<div class="kv"><span>${c[1]}</span><span>${C[c[0]]??'—'}°</span></div>`).join('')}

// ---------- atualiza telas ----------
function atualizaCfgUI(){
 const cd=C.conducao??1,mx=[C.ecoMax,C.normalMax,C.driveMax][cd];
 $('cond').querySelectorAll('button').forEach(b=>b.classList.toggle('on',+b.dataset.v==cd));
 $('bBebe').classList.toggle('on',!!C.modoBebe);
 $('jmSub').textContent=(C.modoBebe?'Bebê · até '+Math.min(C.ecoMax,45):COND[cd]+' · até '+mx)+'%';
 document.querySelectorAll('[data-c]').forEach(b=>b.classList.toggle('on',+b.dataset.c==cd));
 document.querySelectorAll('[data-cv]').forEach(b=>b.textContent=[C.ecoMax,C.normalMax,C.driveMax][+b.dataset.cv]+'%');
 if($('cBebe'))$('cBebe').classList.toggle('on',!!C.modoBebe);
 $('bSiga').querySelector('span').textContent='Siga · '+(C.sigaDist??'');$('bFuja').querySelector('span').textContent='Fuja · '+(C.fujaMin??'');
 tb.disabled=!(cd==2&&!C.modoBebe);
 $('bLuz').classList.toggle('on',C.ledModo==2);
 $('jhT').textContent=C.antenaLiga?'Cabeça e antena':'Cabeça e olhos';$('jhS').textContent=C.antenaLiga?'↕ cabeça · ↔ antena':'↕ cabeça · ↔ olhos';
 // calibracao
 $('rTxt').textContent=!C.trim?'0 (reto)':(C.trim>0?'direita '+C.trim+'% mais fraca':'esquerda '+(-C.trim)+'% mais fraca');
 $('rMk').style.left=`calc(${50+(C.trim||0)/30*50}% - 9px)`;
 $('gP0').classList.toggle('on',!C.piso);$('gP1').classList.toggle('on',!!C.piso);
 if(view=='w3')grafico();if(view=='w6')cbVals();if(view=='pronto')pronto()}
function st(s){const ant=S.ct;S=s;net(1);
 if(ant&&!s.ct)carregaCfg();   // terminou uma etapa automatica: busca os valores salvos
 if(view=='ctl'){const d=s.s?s.d:null;$('dTxt').textContent=d==null?'sensor?':(d>=400?'livre':d+' cm');
  const segs=$('dBar').children,frac=d==null?0:Math.max(0,Math.min(1,1-(d-s.dp)/(Math.max(s.dl*2,120)-s.dp)));const n=Math.ceil(frac*5),cor=d!=null&&d<=s.dl?(d<=s.dp?'#EF4444':'#F59E0B'):'#2DD4BF';
  for(let i=0;i<5;i++)segs[i].style.background=i<n?cor:'#232C36';
  $('pwmTxt').textContent=`E ${Math.round(s.de/2.55)}% · D ${Math.round(s.dd/2.55)}%`;$('srvTxt').textContent=`Cabeça ${s.ca}°`+(C.antenaLiga?` · Antena ${s.an}°`:'');
  $('modo').textContent=MODOS[s.m]+(s.sub?' · '+s.sub:'')+(s.tb?' · TURBO':'');$('aviso').textContent=s.a||'';
  $('bParar').textContent=s.p?'LIBERAR':'PARAR';$('bParar').classList.toggle('on',!!s.p);
  $('bSiga').classList.toggle('on',s.m==2);$('bBrincar').classList.toggle('on',s.m==6);$('bFuja').classList.toggle('on',s.m==5);
  const bt=$('bat');bt.style.display=s.bp>=0?'':'none';if(s.bp>=0){bt.textContent=(s.bb2==2?'🪫 ':'🔋 ')+s.bp+'% · '+s.bv.toFixed(1).replace('.',',')+' V';bt.style.color=s.bb2?'#FCA5A5':'#86EFAC'}
  document.querySelectorAll('[data-m]').forEach(b=>b.classList.toggle('on',+b.dataset.m==s.m));
  document.querySelectorAll('[data-e]').forEach(b=>b.classList.toggle('on',+b.dataset.e==(s.ep??-1)));
  const jt=$('jkTxt'),js=$('jkSub');$('jkPl').textContent=`Você ${s.jv||0} × ${s.jt||0} Tanque`;
  $('jkRes').style.display=s.jk==2?'':'none';$('jkIni').style.display=s.jk?'none':'';
  if(s.jk==1){jt.textContent='3… 2… 1…';js.textContent=s.je?'O tanque vai jogar '+JK[s.je]+' (segredo!)':'O tanque está sorteando…'}
  else if(s.jk==4){jt.textContent='Mostre a mão! ✋';js.textContent=`Coloque a mão na frente do sensor, a menos de ${C.jkMao||35} cm. Sensor agora: ${s.db>=400?'livre':s.db+' cm'}`}
  else if(s.jk==2){jt.textContent='Tanque: '+JK[s.jr];js.textContent='Toque no que o outro jogador mostrou'}
  else if(s.jk==3){jt.textContent=!s.jj?'Tanque: '+JK[s.jr]:(s.jres==2?'Você ganhou! 🎉':s.jres==1?'O tanque ganhou!':'Empate!');js.textContent=s.jj?'Tanque: '+JK[s.jr]+' · você: '+JK[s.jj]:''}}
 if(view=='adv'){$('batLeit').textContent=s.bp>=0?`Leitura agora: ${s.bv.toFixed(2).replace('.',',')} V (${s.bp}%)`:'Medição desligada ou divisor sem sinal.'}
 if(view=='home'){const cb=s.cb||0;let n=0;$('hLista').innerHTML=NOME_ET.map((e,i)=>{const ok=cb>>i&1;n+=ok;return`<button class="stp" onclick="go('${TELA_ET[i]}')"><div class="dot${ok?' ok':''}">${ok?'✓':i+1}</div><div class="sp"><b>${e}</b><div class="sub">${ok?'feito e salvo':'a fazer'}</div></div><span style="color:var(--mu)">›</span></button>`}).join('');
  $('hPct').textContent=n+' de 7';$('hBar').style.width=n/7*100+'%';$('hGo').textContent=n==0?'Começar':(n==7?'Ver resumo':'Continuar')}
 if(view=='w2'){const at=s.ct==2,p=at?s.cp:0;$('fRing').setAttribute('stroke-dashoffset',477.5*(1-p/100));$('fPct').textContent=p+'%';
  $('fFase').textContent=at?(s.cf==0?'medindo a parede':s.cf==1?'subindo':'descendo'):'pronto';$('fDist').textContent=s.s?s.db+' cm':'sem sensor';$('fD0').textContent=at&&s.cd0?s.cd0+' cm':'—';
  $('fRE').textContent=s.pe?s.pe+'% · '+s.me+'%':(C.pwmMinE!=null?'mínima atual '+C.pwmMinE+'%':'—');$('fRD').textContent=s.pd?s.pd+'% · '+s.md+'%':(C.pwmMinD!=null?'mínima atual '+C.pwmMinD+'%':'—');
  $('fMsg').textContent=s.cm||'';const fm=$('fManual');fm.style.display=at&&s.cf>0?'':'none';fm.textContent=s.cf==1?'O sensor não percebeu? Toque quando ele andar':'Toque quando ele parar'}
 if(view=='w3'){const at=s.ct==3;$('vPct').textContent=at?[30,50,70,90][s.ci]+'%':'—';$('vDist').textContent=s.s?s.db+' cm':'sem sensor';
  $('vInd').textContent=at?['parado','de ré ↓','parado','voltando ↑'][s.cf]||'':'parado';$('vMsg').textContent=s.cm||'';grafico()}
 if(view=='w5'){const at=s.ct==4,cr=s.cr||[];$('gD0').textContent=at&&s.cd0?s.cd0+' cm':'—';$('gDb').textContent=s.s?(s.db>=400?'livre':s.db+' cm'):'sem sensor';
  $('gFx').textContent=at&&s.cd0?`aceita ${s.cd0-5} a ${+s.cd0+5} cm`:'';
  let h='';cr.forEach((t,i)=>h+=`<div class="kv"><span>Giro ${i+1}</span><span>${(t/1000).toFixed(2).replace('.',',')} s</span></div>`);
  if(at&&s.cf<2)h+=`<div class="kv"><span>Giro ${cr.length+1}</span><span style="color:var(--ac2)">${s.cf==0?'medindo a caixa…':'girando…'}</span></div>`;
  const t360=cr.length?cr.reduce((a,b)=>a+b)/cr.length:(C.piso?C.g360t:C.g360p);
  if(t360){const sp=cr.length>1?(Math.max(...cr)-Math.min(...cr)):0;h+=`<div class="kv"><span>Média 360°</span><span>${(t360/1000).toFixed(2).replace('.',',')} s${cr.length>1?` <small style="color:var(--mu)">±${(sp/2000).toFixed(2).replace('.',',')}</small>`:''}</span></div><div class="kv"><span>180° (metade + ajuste)</span><span>${((t360/2+(C.aj180||0))/1000).toFixed(2).replace('.',',')} s</span></div>`}
  $('gRuns').innerHTML=h||'<p style="margin:0">Ainda não calibrado neste chão.</p>';$('gMsg').textContent=s.cm||''}}
function pronto(){const R=(k,v)=>`<div class="kv"><span>${k}</span><span>${v}</span></div>`,f=t=>(t/1000).toFixed(2).replace('.',',')+' s',t=C.piso?C.g360t:C.g360p;
 $('pRes').innerHTML=R('Sentido',(C.invEsq?'esquerda invertida':'')+(C.invEsq&&C.invDir?' · ':'')+(C.invDir?'direita invertida':'')||'normal')+R('Força mínima',`esq. ${C.pwmMinE}% · dir. ${C.pwmMinD}%`)+R('Arranque',`${C.kickPct}% por ${C.kickMs} ms`)+R('Velocidade',C.vel1?`50% ≈ ${C.vel1} cm/s`:'não medida')
 +R('Andar reto',$('rTxt').textContent)+R('Giro',t?`180° ${f(t/2+(C.aj180||0))} · 360° ${f(t)}`:'não calibrado')+R('Cabeça',`${C.cabBaixo}° · ${C.cabCentro}° · ${C.cabCima}°`)+(C.antenaLiga?R('Antena',`${C.antEsq}° · ${C.antCentro}° · ${C.antDir}°`):'')+R('Matriz',`${['0°','90°','180°','270°'][C.matrizGira||0]}${C.matrizEspelho?' · espelhada':''}${C.matrizZigue?' · zigue-zague':''} · luz ${C.ledBrilho}%`)+R('Modo bebê',C.modoBebe?'ligado':'desligado')}

// ---------- relatorio ----------
function tempo(ms){const s=Math.round(ms/1000);return s<60?s+' s':s<3600?Math.floor(s/60)+' min '+s%60+' s':Math.floor(s/3600)+' h '+Math.floor(s%3600/60)+' min'}
function relCarrega(){fx('/rel').then(r=>r.json()).then(j=>{REL=j;const T=(k,v)=>`<div><span class="lbl">${k}</span><b>${v}</b></div>`;
 $('rT').innerHTML=T('Ligado há',tempo(j.up))+T('Andando',tempo(j.and))+T('Obstáculos',j.obst)+T('Sem sinal',j.morto)+T('Sensor falhou',j.sens)+T('Turbos',j.turbo)+T('Arranques',j.kick)+T('Mais perto',j.dmin+' cm')+T('Reinícios',j.boots);
 const R=(k,v)=>`<div class="kv"><span>${k}</span><span>${v}</span></div>`;
 $('rInfo').innerHTML=R('Último motivo de religar',j.rr)+R('Quedas de tensão',j.brown)+R('Leituras do sensor',j.leit)+R('Loop mais lento',j.loop+' ms')+R('Memória livre',j.heap+' bytes')+R('Comandos recebidos',j.cmd)+MODOS.map((m,i)=>R('Tempo em '+m,tempo(j.tm[i]||0))).join('');
 $('rEv').innerHTML=j.ev.map(e=>`<div class="ev"><span>${tempo(e[0])}</span>${e[1]}</div>`).join('')||'<p>Nenhum evento.</p>'}).catch(()=>{})}
function copiaRel(){if(!REL)return;const t=JSON.stringify(REL,null,1);(navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).then(()=>alert('Relatório copiado')).catch(()=>prompt('Copie o relatório:',t))}

montaCmd();montaMatriz();carregaCfg();if(location.hash.length>1)go(location.hash.slice(1));
</script></body></html>
)HTML";
const char PAGINA_ROSTO[] PROGMEM = R"HTML(<!doctype html><html lang="pt-br"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<meta name="theme-color" content="#000"><title>Rosto do Tanque</title>
<style>
html,body{margin:0;height:100%;background:#000;overflow:hidden;touch-action:none;user-select:none;-webkit-user-select:none;font-family:system-ui,-apple-system,Roboto,sans-serif}
canvas{display:block;width:100vw;height:100vh;height:100dvh}
#ini{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:#0E1217;color:#E6EDF3;text-align:center;padding:24px;z-index:3}
#ini h1{margin:0;font-size:26px}#ini p{margin:0;color:#8B98A5;max-width:440px;line-height:1.45}
#ini button{min-height:56px;padding:0 26px;border-radius:16px;border:0;background:#2DD4BF;color:#04201C;font:700 18px system-ui}
#ini label{display:flex;gap:10px;align-items:center;color:#C9D3DC}
#st{position:fixed;left:10px;bottom:8px;color:#3A4552;font-size:12px;z-index:2}
</style></head><body>
<canvas id="c"></canvas>
<div id="st"></div>
<div id="ini">
 <h1>Rosto do Tanque</h1>
 <p>Prenda o celular na cabeça do tanque, com a tela para a frente. Deixe o brilho alto e o desligamento da tela no máximo.</p>
 <label><input type="checkbox" id="oFala" checked> Falar (boca)</label>
 <label><input type="checkbox" id="oOuve"> Ouvir comandos de voz (experimental)</label>
 <button id="bIni">Começar</button>
 <p style="font-size:13px">Toque duas vezes no rosto para voltar a esta tela.</p>
</div>
<script>
const cv=document.getElementById('c'),g=cv.getContext('2d');let W=0,H=0;
function tam(){const r=devicePixelRatio||1;W=innerWidth;H=innerHeight;cv.width=W*r;cv.height=H*r;g.setTransform(r,0,0,r,0,0)}addEventListener('resize',tam);tam();
// expressoes: altura e largura dos olhos, palpebra de dentro (bravo), de fora (triste), de baixo (sorrindo), boca (sorriso, abertura), cor
const E=[
 {h:1,w:1,pi:0,pe:0,pb:0,s:2,a:0,c:[0,150,255]},      // 0 normal
 {h:1,w:1.05,pi:0,pe:0,pb:.55,s:5,a:3,c:[90,190,255]}, // 1 feliz
 {h:.85,w:.95,pi:0,pe:.5,pb:0,s:-4,a:0,c:[40,90,200]}, // 2 triste
 {h:1.3,w:.85,pi:0,pe:0,pb:0,s:0,a:7,c:[0,220,255]},   // 3 surpresa
 {h:.8,w:1.05,pi:.6,pe:0,pb:0,s:-3,a:1,c:[255,40,0]},  // 4 bravo
 {h:.15,w:1.05,pi:0,pe:0,pb:0,s:0,a:1.5,c:[110,70,200]},// 5 sono
 {h:1,w:1,pi:0,pe:0,pb:0,s:5,a:2,c:[255,60,160]},      // 6 amor
 {h:1.25,w:.8,pi:0,pe:.2,pb:0,s:-2,a:4,c:[200,220,255]},// 7 assustado
 {h:.9,w:1.1,pi:0,pe:0,pb:.75,s:6,a:8,c:[255,200,0]},  // 8 rindo
 {h:1,w:1.05,pi:0,pe:0,pb:.55,s:5,a:3,c:[90,190,255]}, // 9 piscadinha
 {h:.4,w:1.05,pi:0,pe:.35,pb:0,s:-1.5,a:1.5,c:[255,150,40]}]; // 10 cansado
let S={e:1,ox:0,ov:0,jk:0},R=Object.assign({},E[1]),cor=[90,190,255].slice(),ox=0,oy=0,pis=1,proxPis=performance.now()+2500,piIni=0,ult=performance.now(),cliques=0;
const sv=(a,b,dt,t)=>a+(b-a)*(1-Math.exp(-dt/t));
function rr(x,y,w,h,r){g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath();g.fill()}
function cor$(a=1){return`rgba(${cor[0]|0},${cor[1]|0},${cor[2]|0},${a})`}
function tri(a,b,c,d,e,f){g.beginPath();g.moveTo(a,b);g.lineTo(c,d);g.lineTo(e,f);g.closePath();g.fill()}
function coracao(x,y,r){g.beginPath();g.arc(x-r*.5,y-r*.28,r*.55,0,7);g.arc(x+r*.5,y-r*.28,r*.55,0,7);g.fill();tri(x-r*1.02,y-r*.1,x+r*1.02,y-r*.1,x,y+r*.95)}
function texto(t,tam,c,y){g.fillStyle=c;g.font=`800 ${tam}px system-ui`;g.textAlign='center';g.textBaseline='middle';g.fillText(t,W/2,y??H/2)}
const JK=['','✊','✋','✌️'],JKN=['','Pedra','Papel','Tesoura'];
function quadro(agora){
 const dt=Math.min(.1,(agora-ult)/1000);ult=agora;const t=agora/1000;
 const al=E[S.e]||E[0],k=(S.e==3||S.e==7)?.06:.18;
 for(const p of['h','w','pi','pe','pb','s','a'])R[p]=sv(R[p],al[p],dt,k);
 for(let i=0;i<3;i++)cor[i]=sv(cor[i],al.c[i],dt,.25);
 ox=sv(ox,(S.ox||0),dt,.1);oy=sv(oy,(S.ov||0),dt,.12);
 if(agora>proxPis&&!piIni)piIni=agora;
 if(piIni){const d=agora-piIni;pis=d<80?1-d/80:d<200?(d-80)/120:1;if(d>=200){piIni=0;proxPis=agora+2000+Math.random()*4000}}
 g.fillStyle='#000';g.fillRect(0,0,W,H);
 const u=Math.min(W/160,H/80)*.95,cx0=W/2,cy0=H/2-u*8;   // mesmo desenho da telinha 160x80, ampliado
 // jokenpo e bateria tomam a tela
 if(S.bat>=0&&S.mb){const n=Math.max(1,Math.ceil(S.bat/20)),c=S.bat>50?'#22C55E':S.bat>20?'#FACC15':'#EF4444',bw=u*34,bh=u*50,x=W/2-bw/2,y=H/2-bh/2-u*8;
  g.fillStyle='#232C36';rr(x,y,bw,bh,u*6);rr(x+bw*.3,y-u*6,bw*.4,u*8,u*2);g.fillStyle=c;for(let i=0;i<n;i++)rr(x+u*4,y+bh-u*4-(i+1)*(bh-u*8)/5+u*2,bw-u*8,(bh-u*8)/5-u*3,u*2);
  texto(S.bat+'%',u*11,'#E6EDF3',y+bh+u*10);return}
 if(S.jk==1){texto(String(3-Math.min(2,Math.floor((Date.now()-jkT0)/700))),u*60,'#FBBF24');return}
 if(S.jk==4){if(Math.floor(t*2.5)%2)texto('?',u*60,'#FBBF24');texto('Mostre a mão!',u*10,'#E6EDF3',H-u*10);return}
 if(S.jk==2){texto(JK[S.jr]||'',u*50,'#fff',H/2-u*6);texto(JKN[S.jr]||'',u*12,'#E6EDF3',H-u*10);return}
 if(S.jk==3&&S.jj&&S.jres==0){texto('=',u*60,'#FBBF24');texto('Empate!',u*12,'#E6EDF3',H-u*10);return}
 g.fillStyle=cor$();
 const trem=S.e==7?1.2*Math.sin(t*45):0;
 for(const lado of[-1,1]){
  const cx=cx0+(lado*36+ox*18+trem)*u,cy=cy0+(oy*8+.6*Math.sin(t*1.3+lado))*u;
  let w=36*R.w*u,h=Math.max(3,30*R.h*pis)*u;
  if(S.e==6&&cor[0]>200){g.fillStyle=cor$();coracao(cx,cy,15*u*(1+.12*Math.sin(7*t)**2)*Math.max(pis,.2));continue}
  if(S.e==9&&lado>0)h=3*u;
  g.fillStyle=cor$();rr(cx-w/2,cy-h/2,w,h,Math.min(w,h)/3);
  const top=cy-h/2,li=cx-lado*w/2,le=cx+lado*w/2;g.fillStyle='#000';
  if(R.pi>.05)tri(li,top-1,le,top-1,li,top+h*R.pi);
  if(R.pe>.05)tri(li,top-1,le,top-1,le,top+h*R.pe);
  if(R.pb>.05){g.beginPath();g.arc(cx,cy+h/2+w*.55-h*R.pb,w*.62,0,7);g.fill()}
  if(h>12*u&&S.e!=4){g.fillStyle='#fff';g.beginPath();g.arc(cx+w*.22,cy-h*.2,3*u,0,7);g.fill()}
 }
 if(S.e==2){g.fillStyle='#78C8FF';g.beginPath();g.arc(cx0+(46+ox*18)*u,cy0+(16+(t*.6%1)*25)*u,2.2*u,0,7);g.fill()}
 if(S.e==5){g.fillStyle=cor$();g.font=`700 ${10*u}px system-ui`;g.fillText('z',cx0+60*u,cy0-(22+(t*4)%6)*u)}
 // boca
 g.fillStyle=cor$();const bx=cx0+ox*18*.4*u,by=cy0+(34+oy*8*.3)*u,larg=14+R.s*.6;let abre=R.a;if(S.e==10&&Math.floor(t)%7==0)abre=6;
 for(let i=-Math.floor(larg);i<=Math.floor(larg);i++){const q=i/larg,arc=Math.sqrt(Math.max(0,1-q*q)),yc=R.s*((1-q*q)-.5);const y0=yc-1-abre*.3*arc,y1=yc+1+abre*arc;g.fillRect(bx+i*u,by+y0*u,u+.5,(y1-y0+1)*u)}
}
function loop(a){quadro(a);requestAnimationFrame(loop)}requestAnimationFrame(loop);

// ---------- dados do tanque (nao conta como "homem-morto": so o controle mantem os modos automaticos) ----------
let jkT0=0,antes={},busy=0;
function le(){if(busy)return;busy=1;const c=new AbortController(),tm=setTimeout(()=>c.abort(),1500);
 fetch('/rs',{signal:c.signal}).then(r=>r.json()).then(j=>{eventos(antes,j);if(j.jk==1&&antes.jk!=1)jkT0=Date.now();antes=S=j;document.getElementById('st').textContent=''})
 .catch(()=>{document.getElementById('st').textContent='sem sinal do tanque'}).finally(()=>{clearTimeout(tm);busy=0})}
setInterval(le,120);

// ---------- boca: fala (voz do proprio celular, funciona sem internet) ----------
let fala=true,ultFala=0,voz=null;
function achaVoz(){const v=speechSynthesis.getVoices();voz=v.find(x=>/pt.BR/i.test(x.lang))||v.find(x=>/^pt/i.test(x.lang))||null}
if('speechSynthesis'in window){speechSynthesis.onvoiceschanged=achaVoz;achaVoz()}
function diz(t,forca){if(!fala||!('speechSynthesis'in window))return;const a=Date.now();if(!forca&&a-ultFala<3500)return;ultFala=a;
 speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(t);u.lang='pt-BR';if(voz)u.voice=voz;u.pitch=1.6;u.rate=1.05;speechSynthesis.speak(u)}
const FALA_EMO={6:'Eu gosto de você!',8:'Rá rá rá!',3:'Opa!',7:'Socorro!',5:'Que sono...',10:'Estou cansado. Preciso carregar.',2:'Não estou enxergando.',4:'Parei!'};
const FALA_MODO={6:'Vamos brincar!',2:'Vou te seguir!',5:'Não me pega!',1:'Vou explorar!'};
function eventos(a,b){
 if(b.jk!==a.jk){if(b.jk==1)return diz('Pedra, papel, tesoura!',1);if(b.jk==4)return diz('Mostre a mão!',1);if(b.jk==2)return diz('Eu joguei '+JKN[b.jr]+'!',1)}
 if(b.jk==3&&b.jj&&(a.jk!=3||!a.jj))return diz(b.jres==2?'Você ganhou! Parabéns!':b.jres==1?'Eu ganhei!':'Empate!',1);
 if(b.m!==a.m&&FALA_MODO[b.m])return diz(FALA_MODO[b.m],1);
 if(b.e!==a.e&&FALA_EMO[b.e]&&a.e!==undefined)diz(FALA_EMO[b.e]);
}

// ---------- ouvido: comandos de voz (precisa de um navegador que permita o microfone) ----------
const CMDS=[[/\bpar(a|e|ar)\b|\bchega\b/,'para'],[/jo\s?ken\s?p|pedra.*papel/,'jokenpo'],[/lanterna|luz/,'lanterna'],[/bateria/,'bateria'],[/bom dia|oi|ol[aá]/,'oi']];
function ouve(){const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(!SR||!isSecureContext){document.getElementById('st').textContent='ouvir: este navegador não libera o microfone aqui (veja as instruções no app)';return}
 const r=new SR();r.lang='pt-BR';r.continuous=true;r.interimResults=false;
 r.onresult=e=>{const t=e.results[e.results.length-1][0].transcript.toLowerCase();for(const[re,c]of CMDS)if(re.test(t)){if(c=='oi')diz('Oi! Vamos brincar?',1);else fetch('/voz?c='+c);break}};
 r.onend=()=>setTimeout(()=>{try{r.start()}catch(e){}},400);r.onerror=()=>{};try{r.start()}catch(e){}}

document.getElementById('bIni').onclick=()=>{fala=document.getElementById('oFala').checked;document.getElementById('ini').style.display='none';
 if(document.documentElement.requestFullscreen)document.documentElement.requestFullscreen().catch(()=>{});
 try{screen.orientation.lock('landscape').catch(()=>{})}catch(e){}
 if(navigator.wakeLock)navigator.wakeLock.request('screen').catch(()=>{});
 diz('Oi! Eu sou o tanque amiguinho!',1);if(document.getElementById('oOuve').checked)ouve()};
cv.addEventListener('dblclick',()=>{document.getElementById('ini').style.display='flex'});
</script></body></html>
)HTML";

// ---------------- giroscopio MPU-6050 / GY-521 (OPCIONAL) ----------------
// PADRAO: VCC -> 5V (R2), GND -> R1, SDA -> D21 (R3), SCL -> D22 (S3), como no mapa_placa_soldada_mpu6050.png. Liga em Ajustes do app (ou http://tanque/imu?liga=1).
// Soldado em cima do ESP32 na sequencia VIN-GND-D13-D12 (VCC-GND-SCL-SDA): SCL no D13 e SDA no D12. O programa acha sozinho.
// ATENCAO D12: e o pino que escolhe a tensao da memoria ao ligar. O resistor (pull-up) do SDA do GY-521 deixa ele em alto
// e o ESP32 NAO DA PARTIDA. Antes, tire o resistor do SDA do modulo OU grave o eFuse uma vez:
//   espefuse.py --port COMx set_flash_voltage 3.3V   (definitivo; ESP32-WROOM-32 usa memoria de 3,3 V)
// Outros pinos: http://tanque/imu?sda=21&scl=22 (fica gravado). D34..D39 so leem (nao servem para I2C).
// SCL no D32 desliga a medicao de bateria (que usa o D32).
// Desligado (padrao) o tanque funciona exatamente como antes: nem o I2C e iniciado.
// Ligado e achado: anda reto de verdade, giros medidos em graus, para se bater, travar, for levantado ou inclinar demais,
// e manda o rumo para o app (mapa e seguir).
#include <Wire.h>
uint8_t imuSda = 21, imuScl = 22;
bool imuPinoOk(int p) { return p == 13 || p == 12 || p == 32 || p == 21 || p == 22 || p == 18 || p == 4 || p == 5 || p == 15; }   // so os livres (D12: ver aviso acima)
bool wireIniciado = false;
void imuGuarda();
bool imuLiga = false, imuOk = false, imuSinalOk = false, imuRefOk = false;
int8_t imuSinal = 1; uint8_t imuEnd = 0x68;
float imuEscala = 1.0f;                     // ajuste fino da medida do giro (calibracao: girou demais / de menos)
float imuAc[3] = {0, 0, 1};                 // aceleracao crua da ultima leitura (calibracao do eixo da frente)
float imuGz = 0, imuYaw = 0, imuBias = 0, imuIncl = 0, imuG = 1;
float imuA[3] = {0, 0, 1}, imuRef[3] = {0, 0, 1}, imuRefSoma[3] = {0, 0, 0};
uint16_t imuBiasN = 0, imuRefN = 0; uint32_t imuUlt = 0, imuUs = 0, imuProcura = 0; uint16_t imuFalhas = 0;
float imuSinalAcc = 0;
const char* imuEv = ""; uint32_t imuEvSeq = 0, imuEvEm = 0;
uint32_t imuPausaAte = 0;                    // depois de bater/levantar: motores parados um instante
bool imuInclinado = false, imuLevantado = false;
float imuBateG = 1.6f, imuInclMax = 30;      // limites (mudam por /imu?bate=160&incl=30)
bool imuRetoTrava = false; float imuRetoYaw = 0;
bool imuGiroMede = false; float imuGiroAlvo = 0, imuGiroYaw0 = 0;
float imuGiroPedido = 0, imuGiroYawIni = 0; uint8_t imuGiroTent = 0; uint32_t imuGiroConfere = 0;   // giro pedido em graus: confere e corrige
uint32_t imuTravIni = 0;
// interacoes (pego no colo, de lado, sacudido, batidinha, tonto, queda, subida)
extern uint32_t ultAtividade;
void olha(float x, float v, uint32_t ms);
uint8_t imuEixo = 0;                          // qual eixo do sensor aponta para a FRENTE: 0 = +X (montagem do Caior), 1 = -X, 2 = +Y, 3 = -Y
int8_t imuPostura = 0, imuPosturaNova = 0; uint32_t imuPosturaDesde = 0;   // 0 em pe, 1 deitado na esquerda, 2 na direita, 3 nariz para baixo, 4 nariz para cima, 5 de cabeca para baixo
bool imuPego = false; uint32_t imuMexeDesde = 0, imuCalmoDesde = 0, imuMotorParouEm = 0;
float imuSacode = 0; uint32_t imuSacodeEm = 0;
uint8_t imuToques = 0; uint32_t imuToque1 = 0, imuToqueUlt = 0, imuToqueQuieto = 0;
float imuGiroJanela = 0; uint32_t imuTontoEm = 0;
uint32_t imuQuedaIni = 0, imuQuedaEm = 0, imuTrancoEm = 0, imuSubidaEm = 0;
int8_t imuEmoE = -1; uint32_t imuEmoAte = 0;
float imuCf = 0, imuCl = 0, imuCu = 1;           // gravidade nos eixos do robo (frente, esquerda, cima)
void imuEmo(int e, uint32_t ms) { imuEmoE = e; imuEmoAte = millis() + ms; }
bool imuNoPinoBateria() { return imuLiga && (imuSda == PINO_BATERIA || imuScl == PINO_BATERIA); }
bool imuUsa() { return imuLiga && imuOk && imuSinalOk && imuRefOk && imuBiasN >= 100; }

void imuEvento(const char* e, const char* txt, uint32_t agora) {
  imuEv = e; imuEvSeq++; imuEvEm = agora; avisa(txt); evento("Giroscopio: %s", txt);
}
bool imuEscreve(uint8_t r, uint8_t v) { Wire.beginTransmission(imuEnd); Wire.write(r); Wire.write(v); return Wire.endTransmission() == 0; }
bool imuLe(uint8_t r, uint8_t* b, uint8_t n) {
  Wire.beginTransmission(imuEnd); Wire.write(r);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom((int)imuEnd, (int)n) != n) return false;
  for (uint8_t i = 0; i < n; i++) b[i] = Wire.read();
  return true;
}
bool imuTentaPinos(uint8_t sda, uint8_t scl) {
  if (wireIniciado) { Wire.end(); wireIniciado = false; }
  uint32_t hz = (sda == 12 || scl == 12) ? 100000 : 400000;       // D12 (sem o resistor do modulo) vai mais devagar
  Wire.begin(sda, scl, hz); Wire.setTimeOut(5); wireIniciado = true;
  for (uint8_t e : {0x68, 0x69}) {
    imuEnd = e; uint8_t w = 0;
    if (!imuLe(0x75, &w, 1) || w == 0x00 || w == 0xFF) continue;   // WHO_AM_I (0x68 no original; clones respondem 0x70/0x72/0x98)
    if (!imuEscreve(0x6B, 0x01)) continue;                          // acorda, relogio do giroscopio
    delay(5);
    imuEscreve(0x1A, 0x03);                                         // filtro 44 Hz (menos vibracao dos motores)
    imuEscreve(0x1B, 0x08);                                         // giroscopio +-500 graus/s
    imuEscreve(0x1C, 0x08);                                         // acelerometro +-4 g
    imuOk = true; imuFalhas = 0; imuBiasN = 0; imuRefN = 0; imuUs = micros();
    imuRefSoma[0] = imuRefSoma[1] = imuRefSoma[2] = 0;
    bool mudou = sda != imuSda || scl != imuScl; imuSda = sda; imuScl = scl; if (mudou) imuGuarda();
    evento("Giroscopio MPU-6050 achado: SDA D%d, SCL D%d (0x%02X, id 0x%02X)", sda, scl, e, w);
    return true;
  }
  return false;
}
// procura o sensor: primeiro nos pinos gravados, depois nos jeitos de montar que combinamos
//   soldado em cima do ESP32 na sequencia VIN-GND-D13-D12 (VCC-GND-SCL-SDA do GY-521): SCL D13, SDA D12
//   padrao (mapa da placa soldada): SDA D21, SCL D22  |  com fios: SDA D13, SCL D32
void imuInicia() {
  imuOk = false;
  const uint8_t pares[][2] = {{imuSda, imuScl}, {21, 22}, {13, 32}, {12, 13}, {13, 12}};
  for (auto& pr : pares) { if (imuPinoOk(pr[0]) && imuPinoOk(pr[1]) && pr[0] != pr[1] && imuTentaPinos(pr[0], pr[1])) return; }
  if (wireIniciado) { Wire.end(); wireIniciado = false; }
  evento("Giroscopio ligado nos Ajustes mas nao achei o sensor (tentei D21/D22, D13/D32 e D12/D13)");
}
void imuCarrega() {
  Preferences p; p.begin("imu", true);
  imuLiga = p.getBool("liga", false); imuSinal = p.getChar("sinal", 0); imuSinalOk = imuSinal != 0; if (!imuSinalOk) imuSinal = 1;
  imuBateG = p.getUShort("bate", 160) / 100.0f; imuInclMax = p.getUChar("incl", 30);
  imuSda = p.getUChar("sda", 21); imuScl = p.getUChar("scl", 22);
  imuEixo = p.getUChar("eixo", 0) & 3;
  imuEscala = constrain(p.getUShort("esc", 1000), 700, 1300) / 1000.0f;
  if (p.getBytesLength("ref") == sizeof(imuRef)) { p.getBytes("ref", imuRef, sizeof(imuRef)); imuRefOk = true; }   // o "chao" fica gravado
  if (!imuPinoOk(imuSda) || !imuPinoOk(imuScl) || imuSda == imuScl) { imuSda = 21; imuScl = 22; }
  p.end();
}
void imuGuarda() {
  Preferences p; p.begin("imu", false);
  p.putBool("liga", imuLiga); p.putChar("sinal", imuSinalOk ? imuSinal : 0); p.putUShort("bate", (uint16_t)lroundf(imuBateG * 100)); p.putUChar("incl", (uint8_t)imuInclMax);
  p.putUChar("sda", imuSda); p.putUChar("scl", imuScl); p.putUChar("eixo", imuEixo); p.putUShort("esc", (uint16_t)lroundf(imuEscala * 1000));
  if (imuRefOk) p.putBytes("ref", imuRef, sizeof(imuRef)); else p.remove("ref");
  p.end();
}

void imuInteracoes(uint32_t agora, const float* gv, float salto, float g, bool motoresParados, float dt) {
  // eixos do robo no sensor: cima = chao gravado; frente = eixo escolhido (tirada a parte vertical); esquerda = cima x frente
  float f[3] = {0, 0, 0}; f[imuEixo < 2 ? 0 : 1] = (imuEixo & 1) ? -1 : 1;
  float u0 = f[0] * imuRef[0] + f[1] * imuRef[1] + f[2] * imuRef[2];
  for (int i = 0; i < 3; i++) f[i] -= u0 * imuRef[i];
  float nf = sqrtf(f[0] * f[0] + f[1] * f[1] + f[2] * f[2]); if (nf < 0.3f) return;   // eixo escolhido esta na vertical: configuracao errada
  for (int i = 0; i < 3; i++) f[i] /= nf;
  float l[3] = {imuRef[1] * f[2] - imuRef[2] * f[1], imuRef[2] * f[0] - imuRef[0] * f[2], imuRef[0] * f[1] - imuRef[1] * f[0]};
  float na = fmaxf(sqrtf(imuA[0] * imuA[0] + imuA[1] * imuA[1] + imuA[2] * imuA[2]), 0.01f);
  imuCu = (imuA[0] * imuRef[0] + imuA[1] * imuRef[1] + imuA[2] * imuRef[2]) / na;
  imuCf = (imuA[0] * f[0] + imuA[1] * f[1] + imuA[2] * f[2]) / na;     // + = nariz para cima
  imuCl = (imuA[0] * l[0] + imuA[1] * l[1] + imuA[2] * l[2]) / na;     // + = lado direito para baixo (a esquerda subiu)
  float gm = sqrtf(gv[0] * gv[0] + gv[1] * gv[1] + gv[2] * gv[2]);     // giro total (qualquer eixo)
  if (!motoresParados) imuMotorParouEm = agora;
  bool assentado = motoresParados && agora - imuMotorParouEm > 800;
  // ---- postura: de lado, nariz para cima/baixo, de cabeca para baixo (estavel por 0,4 s) ----
  int8_t pn = imuCu < -0.6f ? 5 : imuCl < -0.7f ? 2 : imuCl > 0.7f ? 1 : imuCf < -0.7f ? 3 : imuCf > 0.7f ? 4 : imuCu > 0.85f ? 0 : imuPostura;
  if (fabsf(g - 1) > 0.3f) pn = imuPostura;                            // sendo chacoalhado: nao decide
  if (pn != imuPosturaNova) { imuPosturaNova = pn; imuPosturaDesde = agora; }
  if (imuPosturaNova != imuPostura && agora - imuPosturaDesde > 400) {
    imuPostura = imuPosturaNova;
    static const char* EV[] = {"emPe", "deLadoEsq", "deLadoDir", "narizBaixo", "narizCima", "cabecaBaixo"};
    static const char* TX[] = {"De pe de novo", "Deitado do lado esquerdo", "Deitado do lado direito", "De nariz para baixo", "De nariz para cima", "De cabeca para baixo"};
    imuEvento(EV[imuPostura], TX[imuPostura], agora);
    if (imuPostura) imuEmo(ASSUSTADO, 4000); else imuEmo(FELIZ, 2500);
  }
  // ---- pego no colo: motores parados e o tanque mexendo (giro ou aceleracao) por 0,4 s; solto: quieto e em pe por 1,5 s ----
  bool mexe = assentado && (gm > 25 || fabsf(g - 1) > 0.12f);
  if (mexe) { if (!imuMexeDesde) imuMexeDesde = agora; } else if (imuMexeDesde && agora - imuMexeDesde < 400) imuMexeDesde = 0;
  bool calmo = gm < 5 && fabsf(g - 1) < 0.05f && imuPostura == 0;
  if (calmo) { if (!imuCalmoDesde) imuCalmoDesde = agora; } else imuCalmoDesde = 0;
  if (!imuPego && imuMexeDesde && agora - imuMexeDesde > 400) { imuPego = true; imuEvento("pego", "Me pegaram no colo", agora); imuEmo(SURPRESA, 2000); ultAtividade = agora; }
  if (imuPego && imuCalmoDesde && agora - imuCalmoDesde > 1500) { imuPego = false; imuMexeDesde = 0; imuEvento("solto", "De volta ao chao", agora); imuEmo(FELIZ, 2500); }
  if (imuPego && (int32_t)(agora - imuEmoAte) >= 0) imuEmo(AMOR, 600);   // no colo: olhos de coracao
  // olhos de "nivel de bolha": no colo ou inclinado, os olhos rolam para o lado que esta mais baixo
  if (imuPego || imuPostura) olha(clampf(-imuCl * 1.6f, -1, 1), clampf(-imuCf * 1.6f, -1, 1), 150);
  // ---- sacudido: muita aceleracao trocando de lado em pouco tempo ----
  imuSacode = motoresParados ? imuSacode * 0.97f + salto : 0;   // os proprios movimentos nao contam
  if (imuSacode > 9 && (assentado || imuPego) && agora - imuSacodeEm > 4000) { imuSacodeEm = agora; imuEvento("sacudido", "Me sacudiram!", agora); imuEmo(BRAVO, 5000); }
  // ---- queda livre e tranco ----
  if (g < 0.35f) { if (!imuQuedaIni) imuQuedaIni = agora; else if (agora - imuQuedaIni > 60 && agora - imuQuedaEm > 3000) { imuQuedaEm = agora; paraJa(); movPara(); imuEvento("queda", "Estou caindo!", agora); imuEmo(ASSUSTADO, 4000); } }
  else imuQuedaIni = 0;
  bool calmoAntes = imuSacode - salto < 1.5f;
  if (assentado && !imuPego && salto > 1.8f && agora - imuTrancoEm > 3000 && agora - imuSacodeEm > 2000) { imuTrancoEm = agora; imuEvento("tranco", "Levei um tranco!", agora); imuEmo(ASSUSTADO, 3000); }
  // ---- batidinha (toque): pico pequeno com o tanque parado e quieto; 2 seguidas = toque duplo ----
  bool pescocoParado = fabsf(cabAtual - cabAlvo) < 0.5f;               // o servo da cabeca mexendo tambem chacoalha um pouco
  if (assentado && !imuPego && !imuPostura && pescocoParado && fabsf(g - 1) < 0.08f && gm < 6) { if (!imuToqueQuieto) imuToqueQuieto = agora; }
  else if (!imuToques && salto <= 0.2f) imuToqueQuieto = 0;
  bool podeToque = imuToques ? (agora - imuToqueUlt < 450) : (imuToqueQuieto && agora - imuToqueQuieto > 500);
  if (podeToque && assentado && pescocoParado && !imuPego && salto > 0.2f && salto < 1.8f && calmoAntes && agora - imuToqueUlt > 150) {
    imuToqueUlt = agora; if (!imuToques) imuToque1 = agora; imuToques++; ultAtividade = agora;
  }
  if (imuToques && agora - imuToqueUlt > 450) {   // acabou a sequencia de batidinhas
    imuEvento(imuToques >= 2 ? "toque2" : "toque", imuToques >= 2 ? "Batidinhas: oi oi!" : "Batidinha: oi!", agora);
    imuEmo(imuToques >= 2 ? RINDO : FELIZ, 2500); imuToques = 0;
  }
  // ---- tonto: girou mais de 2 voltas em poucos segundos ----
  imuGiroJanela = imuGiroJanela * expf(-dt / 4.0f) + fabsf(gv[0] * imuRef[0] + gv[1] * imuRef[1] + gv[2] * imuRef[2]) * dt;
  if (imuGiroJanela > 540 && agora - imuTontoEm > 8000) { imuTontoEm = agora; imuGiroJanela = 0; imuEvento("tonto", "Fiquei tonto de tanto girar", agora); imuEmo(SURPRESA, 3000); }
  // ---- subida: andando para frente com o nariz para cima (mais de 15 graus) ----
  if (!motoresParados && frenteAtual > 0.1f && imuCf > 0.26f && imuCf < 0.7f && agora - imuSubidaEm > 30000) { imuSubidaEm = agora; imuEvento("subida", "Que subida!", agora); imuEmo(CANSADO, 2500); }
}

void imuAtualiza(uint32_t agora) {
  if (!imuLiga) { imuOk = false; return; }
  if (!imuOk) { if ((int32_t)(agora - imuProcura) >= 0) { imuProcura = agora + 10000; imuInicia(); } return; }
  if (agora - imuUlt < 10) return;                                  // 100 leituras por segundo
  imuUlt = agora;
  uint8_t b[14];
  if (!imuLe(0x3B, b, 14)) { if (++imuFalhas > 30) { imuOk = false; imuProcura = agora + 3000; evento("Giroscopio: parou de responder"); } return; }
  imuFalhas = 0;
  uint32_t us = micros(); float dt = clampf((us - imuUs) / 1e6f, 0.001f, 0.05f); imuUs = us;
  float a[3]; for (int i = 0; i < 3; i++) a[i] = (int16_t)(b[i * 2] << 8 | b[i * 2 + 1]) / 8192.0f;
  for (int i = 0; i < 3; i++) imuAc[i] = a[i];
  float gv[3]; for (int i = 0; i < 3; i++) gv[i] = (int16_t)(b[8 + i * 2] << 8 | b[9 + i * 2]) / 65.5f;   // graus/s nos 3 eixos
  // giro em volta da vertical de verdade (o sensor pode estar torto ou de lado no chassi)
  float gz = imuRefOk ? gv[0] * imuRef[0] + gv[1] * imuRef[1] + gv[2] * imuRef[2] : gv[2];
  float g = sqrtf(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
  // pancada: a aceleracao pula muito de uma leitura para outra
  float salto = sqrtf((a[0] - imuA[0]) * (a[0] - imuA[0]) + (a[1] - imuA[1]) * (a[1] - imuA[1]) + (a[2] - imuA[2]) * (a[2] - imuA[2]));
  for (int i = 0; i < 3; i++) imuA[i] += (a[i] - imuA[i]) * 0.15f;   // gravidade filtrada
  imuG += (g - imuG) * 0.1f;
  bool motoresParados = ladoE.duty == 0 && ladoD.duty == 0;
  bool quieto = motoresParados && fabsf(gz - imuBias) < 3 && fabsf(g - 1) < 0.06f;
  // zero do giroscopio: aprende parado (rapido no comeco, devagar depois)
  if (quieto) { if (imuBiasN < 100) { imuBias += (gz - imuBias) / (imuBiasN + 1); imuBiasN++; } else imuBias += (gz - imuBias) * 0.005f; }
  // "chao" de referencia: a gravidade parado logo que o sensor e achado (o sensor pode estar torto no chassi)
  if (!imuRefOk && quieto) {
    for (int i = 0; i < 3; i++) imuRefSoma[i] += a[i];
    if (++imuRefN >= 150) { float n = 0; for (int i = 0; i < 3; i++) n += imuRefSoma[i] * imuRefSoma[i]; n = sqrtf(n); for (int i = 0; i < 3; i++) imuRef[i] = imuRefSoma[i] / n; imuRefOk = true; imuBiasN = 0; imuBias = 0; imuGuarda(); evento("Giroscopio: chao de referencia gravado"); }
  }
  float taxa = gz - imuBias;
  if (imuRefOk) {   // inclinacao: angulo entre a gravidade agora e o chao de referencia
    float d = (imuA[0] * imuRef[0] + imuA[1] * imuRef[1] + imuA[2] * imuRef[2]) / fmaxf(sqrtf(imuA[0] * imuA[0] + imuA[1] * imuA[1] + imuA[2] * imuA[2]), 0.01f);
    imuIncl = acosf(clampf(d, -1, 1)) * 57.2958f;
  }
  // aprende o sinal: girando, quem manda e (motor esquerdo - motor direito)
  float cmdGiro = motEsq - motDir;
  if (!imuSinalOk && fabsf(cmdGiro) > 0.3f && fabsf(taxa) > 15) {
    imuSinalAcc += (cmdGiro > 0 ? 1 : -1) * (taxa > 0 ? 1 : -1) * dt;
    if (fabsf(imuSinalAcc) > 0.6f) { imuSinal = imuSinalAcc > 0 ? 1 : -1; imuSinalOk = true; imuGuarda(); evento("Giroscopio: aprendi o lado do giro (%d)", imuSinal); }
  }
  imuGz = taxa * imuSinal * imuEscala;                                          // + = virando para o lado do giro positivo da placa
  if (fabsf(imuGz) > 0.6f || !motoresParados) imuYaw += imuGz * dt;
  if (imuBiasN < 100 || !imuRefOk) return;
  imuInteracoes(agora, gv, salto, g, motoresParados, dt);
  // ---- protecoes ----
  bool andando = !motoresParados;
  if (andando && salto > imuBateG && (frenteAtual > 0.1f || frenteAtual < -0.1f || (diretoAtivo && diretoFrente))) {
    paraJa(); movPara(); if (modo != MANUAL) paraModo("Bati em algo"); imuPausaAte = agora + 1200;
    nObst++; imuEvento("bateu", "Bati em algo: parei", agora);
  }
  bool lev = imuIncl > 55 || imuG < 0.45f || imuPego || imuPostura != 0;
  if (lev && !imuLevantado) { paraJa(); movPara(); if (modo != MANUAL) paraModo("Me levantaram"); evento("Giroscopio: fora do chao, motores parados"); }
  imuLevantado = lev;
  if (imuLevantado) imuPausaAte = agora + 800;
  bool incl = imuRefOk && !lev && imuIncl > imuInclMax;
  if (incl && !imuInclinado) { if (modo != MANUAL) paraModo("Inclinado demais"); imuEvento("inclinado", "Inclinado demais: so deixo voltar de re", agora); }
  imuInclinado = incl;
  // travado: mandando girar e nao gira
  bool girando = fabsf(cmdGiro) > 0.5f && fabsf(motEsq + motDir) < 0.4f;
  if (girando && fabsf(imuGz) < 4) { if (!imuTravIni) imuTravIni = agora; else if (agora - imuTravIni > 1500) { imuTravIni = 0; paraJa(); movPara(); if (modo != MANUAL) paraModo("Travei"); imuPausaAte = agora + 800; imuEvento("travou", "Travei: as esteiras nao giram o tanque", agora); } }
  else imuTravIni = 0;
}
// anda reto: segura o rumo enquanto ninguem manda virar (soma ao giro dos motores)
float imuCorrigeReto(float frente, float giro) {
  if (!imuUsa() || fabsf(giro) > 0.03f || fabsf(frente) < 0.1f) { imuRetoTrava = false; return 0; }
  if (!imuRetoTrava) { imuRetoTrava = true; imuRetoYaw = imuYaw; }
  float err = imuYaw - imuRetoYaw;
  return clampf(-0.02f * err - 0.003f * imuGz, -0.25f, 0.25f);
}
String imuJson() {
  char b[340];
  snprintf(b, sizeof(b), "{\"liga\":%d,\"ok\":%d,\"sinal\":%d,\"pronto\":%d,\"yaw\":%.1f,\"gz\":%.1f,\"incl\":%.1f,\"g\":%.2f,\"bias\":%.2f,\"ref\":%d,\"ev\":\"%s\",\"es\":%lu,\"bate\":%.2f,\"inclMax\":%.0f,\"sda\":%d,\"scl\":%d,\"eixo\":%d,\"esc\":%.3f,\"sok\":%d}",
           imuLiga, imuOk, imuSinalOk ? imuSinal : 0, imuUsa(), imuYaw, imuGz, imuIncl, imuG, imuBias, imuRefOk, imuEv, (unsigned long)imuEvSeq, imuBateG, imuInclMax, imuSda, imuScl, imuEixo, imuEscala, imuSinalOk);
  return String(b);
}

// ---------------- movimentos medidos (giros e trechos com tempo calculado) ----------------
uint32_t movAte = 0, movFimEm = 0;
uint32_t movVivoAte = 0, movIniEm = 0;   // giro/sacudida pedidos: valem sem precisar de /j (o homem-morto de 0,6 s cortava a volta de 360)
float giroPctF = 0;                        // forca do giro ajustada pelo giroscopio
uint32_t tModo[N_MODOS];
uint32_t retoAte = 0;
const char* subTxt = "";             // o que o modo automatico esta fazendo (aparece no app)

void movGira(float graus, uint32_t agora) {
  diretoAtivo = true; diretoFrente = 0; diretoGiro = graus >= 0 ? 1 : -1; diretoPct = giroPct();
  movAte = agora + tempoGraus(graus);
  imuGiroMede = imuUsa();                         // com o giroscopio: para quando girou os graus de verdade
  if (imuGiroMede) { imuGiroAlvo = fabsf(graus); imuGiroYaw0 = imuYaw; movAte = agora + tempoGraus(graus) * 2 + 1500; if (fabsf(graus) < 20) diretoPct = (uint8_t)max(20, (int)diretoPct * 3 / 4); }
  giroPctF = diretoPct; movIniEm = agora;
}
// giro pedido (voz/app): com o giroscopio confere depois de parar e corrige ate 3 vezes (erro <= 2 graus)
void giraGraus(float graus, uint32_t agora) {
  imuGiroPedido = graus; imuGiroYawIni = imuYaw; imuGiroTent = 0; imuGiroConfere = 0;
  movGira(graus, agora);
  if (imuGiroMede) imuGiroConfere = 1;            // marca: conferir quando terminar
}
// sacudida de cachorrinho: giros rapidos esquerda/direita (n meias-sacudidas de ms cada, forca f%)
uint8_t sacodeN = 0, sacodePct = 70; uint16_t sacodeMs = 90; int8_t sacodeLado = 1; uint32_t sacodePausaAte = 0;
void sacode(uint8_t n, uint8_t pct, uint16_t ms) { sacodeN = n; sacodePct = pct; sacodeMs = ms; sacodeLado = random(2) ? 1 : -1; sacodePausaAte = 0; imuGiroConfere = 0; }
void rodaSacode(uint32_t agora) {
  if (!sacodeN || diretoAtivo) return;
  if (parado || modo != MANUAL) { sacodeN = 0; return; }
  if (!sacodePausaAte) { sacodePausaAte = agora + 25; return; }    // pausinha entre um lado e o outro
  if ((int32_t)(agora - sacodePausaAte) < 0) return;
  sacodePausaAte = 0;
  imuGiroMede = false; diretoAtivo = true; diretoFrente = 0; diretoGiro = sacodeLado; diretoPct = sacodePct; movAte = agora + sacodeMs;
  sacodeLado = -sacodeLado; sacodeN--;
}
void conferirGiro(uint32_t agora) {
  if (!imuGiroConfere || diretoAtivo) return;
  if (parado || modo != MANUAL) { imuGiroConfere = 0; return; }
  if (imuGiroConfere == 1) { imuGiroConfere = agora + 350; return; }   // espera o embalo acabar
  if ((int32_t)(agora - imuGiroConfere) < 0) return;
  imuGiroConfere = 0;
  if (!imuUsa()) return;
  float err = imuGiroPedido - (imuYaw - imuGiroYawIni);
  if (fabsf(err) > 2.0f && imuGiroTent < 3) {
    imuGiroTent++;
    diretoAtivo = true; diretoFrente = 0; diretoGiro = err >= 0 ? 1 : -1; diretoPct = (uint8_t)max(20, (int)giroPct() * (fabsf(err) < 15 ? 2 : 3) / 4);
    imuGiroMede = true; imuGiroAlvo = fabsf(err); imuGiroYaw0 = imuYaw; movAte = agora + tempoGraus(err) * 2 + 1000; imuGiroConfere = 1;
    giroPctF = diretoPct; movIniEm = agora; movVivoAte = max(movVivoAte, agora + 4000);
  } else evento("Giro de %.0f graus: girei %.1f", imuGiroPedido, imuYaw - imuGiroYawIni);
}
void movGiraMs(int8_t lado, uint32_t ms, uint32_t agora) {
  imuGiroMede = false; diretoAtivo = true; diretoFrente = 0; diretoGiro = lado; diretoPct = giroPct(); movAte = agora + ms;
}
void movAnda(int8_t s, uint8_t pct, uint32_t ms, uint32_t agora) {
  imuGiroMede = false;
  pct = (uint8_t)min((int)pct, (int)lroundf(teto() * 100));
  diretoAtivo = true; diretoGiro = 0; diretoFrente = s; diretoPct = pct; movAte = agora + ms;
}
void movAndaCm(float cm, int8_t s, uint8_t pct, uint32_t agora) {
  pct = (uint8_t)min((int)pct, (int)lroundf(teto() * 100));
  float v = fmaxf(cmPorSeg(pct), 3);
  movAnda(s, pct, (uint32_t)(cm / v * 1000.0f), agora);
}
void movPara() { if (diretoAtivo) movFimEm = millis(); diretoAtivo = false; imuGiroMede = false; }
bool movLivre(uint32_t agora, uint32_t pausa) { return !diretoAtivo && (agora - movFimEm) >= pausa; }

// ---------------- calibracao automatica ----------------
struct Cal {
  uint8_t tipo, fase, lado, pct, i, n, conta, partida;
  bool saiu;
  uint32_t ini, passo, t0, ultN, tPrim;
  float d0, ref, sx, sy, sxx, sxy; uint16_t ns;
  uint16_t giros[6];
  char msg[64];
};
Cal cal;
uint8_t partE = 0, partD = 0, mantE = 0, mantD = 0, forcaFeita = 0;
const char* NOME_CAL[] = {"", "sentido", "forca", "velocidade", "giro", "frente do giroscopio"};

void calMsg(const char* fmt, ...) {
  va_list a; va_start(a, fmt); vsnprintf(cal.msg, sizeof(cal.msg), fmt, a); va_end(a);
  evento("Calibracao: %s", cal.msg);
}
void calPara(const char* porque) {
  if (cal.tipo) { calMsg("%s parou (%s)", NOME_CAL[cal.tipo], porque); }
  cal.tipo = 0; cal.fase = 0; paraJa();
}
void calInicia(uint8_t tipo, uint8_t lado, uint32_t agora) {
  if (modo != MANUAL) { modo = MANUAL; }
  retoAte = 0; joyX = joyY = 0; paraJa();
  memset(&cal, 0, sizeof(cal));
  cal.tipo = tipo; cal.lado = lado; cal.ini = cal.passo = cal.t0 = agora; cal.ultN = nLeituras;
  ultComando = agora;
}
const char* nomeLado(uint8_t l) { return l == 1 ? "esquerda" : "direita"; }

void calForcaFim(uint8_t manter) {
  uint8_t mn = constrain(manter + 2, 0, 90);
  if (cal.lado == 1) { aj.pwmMinE = mn; partE = cal.partida; mantE = manter; }
  else { aj.pwmMinD = mn; partD = cal.partida; mantD = manter; }
  forcaFeita |= cal.lado;
  aj.kickPct = constrain(max(partE, partD) + 10, 0, 100);
  if (aj.kickMs < 150) aj.kickMs = 150;
  if (forcaFeita == 3) aj.calib |= 2;
  marcaMudou();
  calMsg("%s: parte com %d%%, mantem com %d%%", nomeLado(cal.lado), cal.partida, manter);
  cal.tipo = 0; cal.fase = 9; paraJa();
}

void rodaCal(uint32_t agora) {
  if (parado) { calPara("botao PARAR"); return; }
  if ((int32_t)(agora - ultComando) > (int32_t)HOMEM_MORTO_AUTO_MS) { calPara("sem sinal do celular"); return; }
  bool novo = nLeituras != cal.ultN; cal.ultN = nLeituras;
  uint32_t t = agora - cal.ini;

  switch (cal.tipo) {
    case 1:   // sentido: gira um lado 1 s (tanque suspenso)
      if (t < 1000) motorUmLado(cal.lado, 1, 50, agora, true);
      else { paraJa(); cal.tipo = 0; cal.fase = 9; }
      break;

    case 2:   // forca minima: sobe ate o sensor ver o tanque se mexer, depois desce ate parar
      if (cal.fase == 0) {
        paraJa();
        if (t < 700) break;
        cal.d0 = dist;
        if (!sensorOk || cal.d0 > 200) { calPara("nao vejo a parede: deixe 30 a 80 cm na frente"); return; }
        cal.fase = 1; cal.pct = 0; cal.passo = agora; cal.conta = 0;
        break;
      }
      if (sensorOk && dist <= aj.distPara) { calPara("chegou perto demais da parede"); return; }
      if (cal.fase == 1) {
        if (agora - cal.passo >= 150) { cal.passo = agora; if (cal.pct >= 100) { calPara("nao andou nem com 100%"); return; } cal.pct++; }
        motorUmLado(cal.lado, 1, cal.pct, agora, false);
        if (novo && distBruta < 300) {
          if (fabsf(distBruta - cal.d0) >= 2) cal.conta++; else cal.conta = 0;
          if (cal.conta >= 2) {   // 2 leituras seguidas confirmam: andou
            cal.partida = cal.pct > 1 ? cal.pct - 1 : cal.pct;
            cal.fase = 2; cal.passo = cal.t0 = agora; cal.ref = distBruta;
          }
        }
      } else if (cal.fase == 2) {
        if (agora - cal.passo >= 200) { cal.passo = agora; if (cal.pct == 0) { calForcaFim(0); return; } cal.pct--; }
        motorUmLado(cal.lado, 1, cal.pct, agora, false);
        if (novo && distBruta < 300 && fabsf(distBruta - cal.ref) > 1.0f) { cal.ref = distBruta; cal.t0 = agora; }
        if (agora - cal.t0 >= 800) {   // distancia parada ha 0,8 s: o motor parou ~4 degraus atras
          calForcaFim((uint8_t)min((int)cal.pct + 4, (int)cal.partida));
          return;
        }
      }
      break;

    case 3:   // velocidade: de re se afastando da parede em 30/50/70/90 % e volta
      if (cal.fase == 0) {
        paraJa();
        if (t < 600) break;
        cal.d0 = dist;
        if (!sensorOk || cal.d0 > 120) { calPara("fique de frente para a parede (30 a 60 cm)"); return; }
        cal.fase = 1; cal.ini = agora; cal.sx = cal.sy = cal.sxx = cal.sxy = 0; cal.ns = 0;
        break;
      }
      if (cal.fase == 1) {
        uint8_t pct = VEL_PCT[cal.i];
        cal.pct = pct;
        motorDireto(-1, -1, pct, agora, true, true);
        if (novo && distBruta < 250) {
          int32_t tr = (int32_t)(tBruta - cal.ini);
          if (tr >= 400) { float x = tr / 1000.0f, y = distBruta; cal.sx += x; cal.sy += y; cal.sxx += x * x; cal.sxy += x * y; cal.ns++; }
        }
        if (t > 1900 || distBruta >= 250 || dist > cal.d0 + 100) {
          paraJa();
          float den = cal.ns * cal.sxx - cal.sx * cal.sx;
          if (cal.ns >= 4 && den > 1e-6f) {
            float v = (cal.ns * cal.sxy - cal.sx * cal.sy) / den;
            aj.vel[cal.i] = (uint8_t)constrain((int)lroundf(v), 0, 255);
            calMsg("%d%% anda %d cm/s", pct, aj.vel[cal.i]);
          } else { aj.vel[cal.i] = 0; calMsg("%d%%: poucas leituras", pct); }
          cal.fase = 2; cal.ini = agora;
        }
      } else if (cal.fase == 2) {
        paraJa();
        if (t >= 400) { cal.fase = 3; cal.ini = agora; }
      } else if (cal.fase == 3) {   // volta devagar para perto da parede
        float alvo = fmaxf(cal.d0, aj.distPara + 10);
        motorDireto(1, 1, 40, agora, true, true);
        if ((novo && distBruta <= alvo) || dist <= aj.distPara + 5 || t > 8000) {
          paraJa(); cal.i++;
          if (cal.i >= 4) { aj.calib |= 4; marcaMudou(); calMsg("velocidade medida: %d/%d/%d/%d cm/s", aj.vel[0], aj.vel[1], aj.vel[2], aj.vel[3]); cal.tipo = 0; cal.fase = 9; }
          else { cal.fase = 0; cal.ini = agora; }
        }
      }
      break;

    case 4: { // giro 360: gira ate reencontrar o objeto na mesma distancia; 3 giros e media
      if (cal.fase == 0) {
        paraJa();
        if (t < 800) break;
        cal.d0 = dist;
        if (!sensorOk || cal.d0 > 150) { calPara("ponha um objeto a uns 40 cm na frente"); return; }
        cal.fase = 1; cal.ini = agora; cal.saiu = false; cal.conta = 0; cal.tPrim = 0;
        break;
      }
      if (cal.fase == 1) {
        motorDireto(1, -1, giroPct(), agora, true, false);
        float est;
        if (cal.n > 0) { float s = 0; for (int k = 0; k < cal.n; k++) s += cal.giros[k]; est = 0.75f * s / cal.n; }
        else est = 0.6f * tempo360();
        uint32_t tMin = (uint32_t)fmaxf(700, est);
        if (novo) {
          int32_t tr = (int32_t)(tBruta - cal.ini);
          bool dentro = fabsf(distBruta - cal.d0) <= 5;
          if (!cal.saiu) { if (!dentro && tr > 200) { if (++cal.conta >= 2) { cal.saiu = true; cal.conta = 0; } } else cal.conta = 0; }
          else if (tr >= (int32_t)tMin) {
            if (dentro) { if (cal.conta == 0) cal.tPrim = tr; if (++cal.conta >= 2) { paraJa(); cal.fase = 2; cal.ini = agora; break; } }
            else cal.conta = 0;
          }
        }
        if (t > 15000) { calPara("nao reencontrei o objeto em 15 s"); return; }
      } else if (cal.fase == 2) {
        paraJa();
        if (t < 900) break;
        cal.giros[cal.n++] = (uint16_t)cal.tPrim;
        calMsg("giro %d: %lu ms", cal.n, (unsigned long)cal.tPrim);
        if (cal.n >= 3) {
          uint16_t mn = 65535, mx = 0; uint32_t s = 0;
          for (int k = 0; k < cal.n; k++) { s += cal.giros[k]; mn = min(mn, cal.giros[k]); mx = max(mx, cal.giros[k]); }
          uint16_t media = s / cal.n;
          if ((mx - mn) <= media * 0.08f || cal.n >= 5) {
            aj.g360[aj.piso ? 1 : 0] = media; aj.calib |= 16; marcaMudou();
            calMsg("360 = %u ms (%s), variacao %u ms", media, aj.piso ? "tapete" : "piso", mx - mn);
            cal.tipo = 0; cal.fase = 9; break;
          }
        }
        cal.fase = 0; cal.ini = agora;
      }
      break;
    }
    case 5: { // frente do giroscopio: anda um pouco para a frente e ve para que eixo do sensor o arranque empurra
      if (cal.fase == 0) { paraJa(); if (t < 600) break; cal.sx = cal.sy = 0; cal.ns = 0; cal.fase = 1; cal.ini = agora; break; }
      if (cal.fase == 1) {
        motorDireto(1, 1, 55, agora, true, true);
        if (t < 350) {   // so o arranque (depois a velocidade fica constante e nao empurra)
          float ag = imuAc[0] * imuRef[0] + imuAc[1] * imuRef[1] + imuAc[2] * imuRef[2];
          cal.sx += imuAc[0] - ag * imuRef[0]; cal.sy += imuAc[1] - ag * imuRef[1]; cal.ns++;
        }
        if (t > 700 || (sensorOk && dist <= aj.distPara)) { paraJa(); cal.fase = 2; cal.ini = agora; }
        break;
      }
      if (cal.fase == 2) {
        paraJa(); if (t < 400) break;
        float ax = cal.ns ? cal.sx / cal.ns : 0, ay = cal.ns ? cal.sy / cal.ns : 0;
        if (fmaxf(fabsf(ax), fabsf(ay)) < 0.02f) calMsg("nao senti o arranque: tente de novo num piso liso");
        else {
          imuEixo = fabsf(ax) >= fabsf(ay) ? (ax > 0 ? 0 : 1) : (ay > 0 ? 2 : 3); imuGuarda();
          static const char* EIXO[] = {"+X", "-X", "+Y", "-Y"};
          calMsg("a frente do giroscopio e o eixo %s (%.2f g x %.2f g)", EIXO[imuEixo], ax, ay);
        }
        cal.fase = 3; cal.ini = agora; break;
      }
      if (cal.fase == 3) {   // volta para onde estava
        motorDireto(-1, -1, 55, agora, true, true);
        if (t > 650) { paraJa(); cal.tipo = 0; cal.fase = 9; }
      }
      break;
    }
    default: break;
  }
}

// ---------------- modos automaticos ----------------
void mudaEtapa(Etapa e, uint32_t dur) { etapa = e; etapaAte = millis() + dur; }

// Siga
uint8_t sgEst = 0;              // 1 segue, 2 olha (pausa na procura), 3 gira (procura), 4 espera
float alvoD = 0, sgCorr = 0, sgSomaE = 0, sgSomaD = 0;
bool alvoOk = false;
uint32_t sgPerdeuEm = 0, sgProcIni = 0, sgPausaAte = 0, sgBalT = 0, sgUltN = 0;
int8_t sgBalLado = 1, sgLadoPerda = 1;
uint8_t sgNE = 0, sgND = 0;
int sgPasso = 0, sgPassos = 0, sgN = 1;

// Fuja
uint8_t fjEst = 0;              // 0 vigia, 1 vira, 2 foge, 3 vira de volta, 4 varre, 5 re
uint8_t fjConta = 0, fjVarre = 0;
uint32_t fjProx = 0, fjUltN = 0;
const int8_t FJ_VARRE[] = {20, -40, 20};

// Manobras: tipo 0 anda (valor = % com sinal, ms), 1 gira (valor = graus, + direita), 2 pausa (ms)
const Passo MAN_MEIA_E[] = {{1, -180, 0}};
const Passo MAN_MEIA_D[] = {{1, 180, 0}};
const Passo MAN_360[]    = {{1, 360, 0}};
const Passo MAN_ZIGUE[]  = {{1, -30, 0}, {0, 40, 700}, {1, 60, 0}, {0, 40, 700}, {1, -60, 0}, {0, 40, 700}, {1, 30, 0}};
const Passo MAN_DANCA[]  = {{1, 30, 0}, {1, -60, 0}, {1, 30, 0}, {0, 40, 300}, {0, -40, 300}, {2, 0, 200}, {1, 360, 0}, {1, -30, 0}, {1, 30, 0}};
const Passo* MANOBRAS[] = {MAN_MEIA_E, MAN_MEIA_D, MAN_360, MAN_ZIGUE, MAN_DANCA};
const uint8_t N_PASSOS[] = {1, 1, 1, 7, 9};
const char* NOME_MAN[] = {"Meia-volta esquerda", "Meia-volta direita", "Volta 360", "Zigue-zague", "Dancinha"};
uint8_t manAtual = 0;

// executor de planos (manobras e brincadeiras): antes de girar, os olhos olham para o lado
const Passo* plano = nullptr; uint8_t planoN = 0, planoIdx = 0; bool planoRodando = false, planoOlhou = false; uint32_t planoPausaAte = 0;
float olharPedido = 0, olharPedidoV = 0; uint32_t olharPedidoAte = 0;
void olha(float x, float v, uint32_t ms) { olharPedido = x; olharPedidoV = v; olharPedidoAte = millis() + ms; }
void iniciaPlano(const Passo* p, uint8_t n) { plano = p; planoN = n; planoIdx = 0; planoRodando = false; planoOlhou = false; planoPausaAte = millis(); }
bool rodaPlano(uint32_t agora) {   // true quando terminou
  if (!plano) return true;
  if (planoRodando) {
    if (diretoAtivo || (int32_t)(agora - planoPausaAte) < 0) return false;
    planoRodando = false; planoOlhou = false; planoIdx++; planoPausaAte = agora + 150;
  }
  if ((int32_t)(agora - planoPausaAte) < 0) return false;
  if (planoIdx >= planoN) { plano = nullptr; return true; }
  const Passo& p = plano[planoIdx];
  if (p.tipo == 1 && !planoOlhou) {            // olha primeiro, depois vira (como se fosse a cabeca do robo)
    planoOlhou = true; olha(p.valor >= 0 ? 1 : -1, 0, 300 + tempoGraus(p.valor)); planoPausaAte = agora + 300; return false;
  }
  if (p.tipo == 0) { movAnda(p.valor >= 0 ? 1 : -1, (uint8_t)abs(p.valor), p.ms, agora); if (p.valor < 0) olha(0, 1, p.ms); }
  else if (p.tipo == 1) movGira(p.valor, agora);
  else planoPausaAte = agora + p.ms;
  planoRodando = true;
  return false;
}

// jokenpo (o desenho fica na parte do rosto)
uint8_t jkEst = 0, jkJog = 0, jkRob = 0, jkRes = 0, jkEsc = 0, jkConta = 0;   // jkEsc: jogada escolhida no app (0 = sorteio); jkJog: mao do outro jogador; jkRes: 0 empate, 1 tanque, 2 voce
uint32_t jkUltN = 0;
uint16_t jkPtsT = 0, jkPtsV = 0;
uint32_t jkIni = 0;

// ---------------- modo Brincar: passeia e faz brincadeiras ----------------
const Passo BR_REBOLA[] = {{1, 20, 0}, {1, -40, 0}, {1, 40, 0}, {1, -20, 0}};
const Passo BR_RE_VIRA_E[] = {{0, -40, 400}, {1, -120, 0}};
const Passo BR_RE_VIRA_D[] = {{0, -40, 400}, {1, 120, 0}};
uint8_t brEst = 0;           // 0 passeia, 1 susto (obstaculo), 2 plano, 3 olha em volta, 4 cochilo, 5 achei voce
Emocao brEmo = FELIZ;
uint32_t brAte = 0, brIni = 0; float brFase = 0;
const char* NOME_BR[] = {"passeando", "opa, obstaculo", "brincando", "olhando em volta", "cochilando", "achei voce!", "jokenpo"};
void brPasseia(uint32_t agora) { brEst = 0; brEmo = FELIZ; brIni = agora; brAte = agora + 5000 + random(5000); brFase = random(628) / 100.0f; }
void brEscolhe(uint32_t agora) {
  brIni = agora;
  if (sensorOk && dist < 70 && dist > aj.distPara + 10 && random(2)) { brEst = 5; brEmo = AMOR; brAte = agora + 4000; evento("Brincar: achei voce"); return; }
  switch (random(7)) {
    case 6: jkEsc = 0; jkJog = 0; jkRob = 0; jkRes = 0; jkConta = 0; jkEst = 1; jkIni = agora; brEst = 6; evento("Brincar: jokenpo (mostre a mao!)"); break;
    case 0: iniciaPlano(MAN_DANCA, 9); brEst = 2; brEmo = RINDO; evento("Brincar: dancinha"); break;
    case 1: iniciaPlano(MAN_360, 1); brEst = 2; brEmo = RINDO; evento("Brincar: giro"); break;
    case 2: iniciaPlano(MAN_ZIGUE, 7); brEst = 2; brEmo = FELIZ; evento("Brincar: zigue-zague"); break;
    case 3: case 4: brEst = 3; brEmo = NORMAL; brAte = agora + 4000; evento("Brincar: olhando em volta"); break;
    default: brEst = 4; brEmo = SONO; brAte = agora + 4000; evento("Brincar: cochilo"); break;
  }
}
void rodaBrincar(uint32_t agora, float& frente, float& giro) {
  float va = aj.velAuto / 100.0f, t = (agora - brIni) / 1000.0f;
  subTxt = NOME_BR[brEst];
  switch (brEst) {
    case 0:   // passeia em curvas suaves; os olhos olham para onde ele vai
      frente = va * 0.8f;
      giro = 0.3f * sinf(t * 0.7f + brFase);
      brEmo = (dist < aj.distLento) ? SURPRESA : FELIZ;
      if (dist <= aj.distPara + 12) { brEst = 1; brIni = agora; brEmo = SURPRESA; movPara(); break; }
      if ((int32_t)(agora - brAte) >= 0) brEscolhe(agora);
      break;
    case 1:   // susto: para, olha, da re e vira para o lado livre
      if (agora - brIni < 700) { brEmo = SURPRESA; olha(0, 0, 200); break; }
      if (!plano) { bool esq = random(2); iniciaPlano(esq ? BR_RE_VIRA_E : BR_RE_VIRA_D, 2); brEst = 2; brEmo = ASSUSTADO; }
      break;
    case 2:   // executando um plano (danca, giro, zigue-zague, desvio)
      if (rodaPlano(agora)) brPasseia(agora);
      break;
    case 3:   // parado olhando em volta: olhos para os lados e cabeca sobe e desce
      olha(sinf(t * 2.4f), 0, 200);
      cabAlvo = aj.cabCentro + (aj.cabCima - aj.cabCentro) * 0.6f * (0.5f + 0.5f * sinf(t * 1.6f));
      if (t > 3.3f) brEmo = PISCADINHA;
      if ((int32_t)(agora - brAte) >= 0) { cabAlvo = aj.cabCentro; brPasseia(agora); }
      break;
    case 4:   // cochilo e acorda assustado
      brEmo = t < 3.2f ? SONO : SURPRESA;
      cabAlvo = t < 3.2f ? aj.cabCentro + (aj.cabBaixo - aj.cabCentro) * 0.4f : aj.cabCentro;
      if ((int32_t)(agora - brAte) >= 0) { cabAlvo = aj.cabCentro; brPasseia(agora); }
      break;
    case 5:   // chega perto de quem esta na frente e fica todo bobo
      if (dist > 38 && dist < 90 && t < 4) { frente = clampf((dist - 35) * 0.02f, 0, va); break; }
      iniciaPlano(BR_REBOLA, 4); brEst = 2; brEmo = AMOR;
      break;
    case 6:   // jokenpo: o tanque conta e mostra a jogada; a crianca mostra a mao
      if (!jkEst) brPasseia(agora);
      break;
  }
}

void paraModo(const char* porque) {
  if (modo != MANUAL) evento("%s: %s", NOME_MODO[modo], porque);
  modo = MANUAL; movPara(); subTxt = ""; avisa(porque);
}

void sigaProcura(uint32_t agora) {
  sgProcIni = agora;
  sgLadoPerda = sgCorr > 0.02f ? 1 : (sgCorr < -0.02f ? -1 : sgBalLado);
  if (!aj.sigaProc) { sgEst = 4; return; }
  sgEst = 2; sgPausaAte = agora + 400; sgPasso = 0;
  sgN = max(1, aj.sigaAng / 15); sgPassos = 3 * sgN + 24;   // um lado, o outro, depois 360
}

void entraModo(Modo m) {
  uint32_t agora = millis();
  if (cal.tipo) calPara("mudou de modo");
  if (m != modo) evento("Modo: %s", NOME_MODO[m]);
  movPara(); retoAte = 0;
  modo = m; subTxt = "";
  joyX = joyY = 0; turboPedido = false;
  ladoGiro = (random(2) == 0) ? 1 : -1;
  if (m == RADAR) { mudaEtapa(VARRE, 0); melhorDist = 0; melhorT = 0; varreIni = 0; }
  else mudaEtapa(ANDA, 0);
  if (m == SIGA) {
    sgCorr = 0; sgBalLado = 1; sgBalT = agora; sgSomaE = sgSomaD = 0; sgNE = sgND = 0; sgUltN = nLeituras;
    if (sensorOk && dist < aj.sigaAlc) { alvoD = dist; alvoOk = true; sgEst = 1; sgPerdeuEm = agora; evento("Siga: travei no alvo a %.0f cm", dist); }
    else { alvoOk = false; sigaProcura(agora); }
  }
  if (m == FUJA) { fjEst = 0; fjConta = 0; fjProx = agora + 1000; fjUltN = nLeituras; }
  plano = nullptr;
  if (m == BRINCAR) brPasseia(agora);
  if (m != BRINCAR) cabAlvo = aj.cabCentro;
}

void iniciaManobra(uint8_t i) {
  if (i >= 5) return;
  entraModo(MANOBRA);
  manAtual = i; iniciaPlano(MANOBRAS[i], N_PASSOS[i]);
  evento("Manobra: %s", NOME_MAN[i]); subTxt = NOME_MAN[i];
}

void rodaSiga(uint32_t agora, float& frente, float& giro) {
  bool novo = nLeituras != sgUltN; sgUltN = nLeituras;
  if (sgEst != 1 && (int32_t)(agora - sgProcIni) > (int32_t)(aj.sigaTempo * 1000UL)) { movPara(); paraModo("Siga: perdi o alvo"); return; }
  switch (sgEst) {
    case 1: {   // seguindo
      subTxt = "seguindo";
      bool visto = sensorOk && dist < aj.sigaAlc && fabsf(dist - alvoD) <= 25;
      if (visto) { alvoD = dist; sgPerdeuEm = agora; }
      else if (agora - sgPerdeuEm > 500) { evento("Siga: perdi o alvo, procurando"); sigaProcura(agora); return; }
      float alvoDist = max(aj.sigaDist, (uint8_t)(aj.sigaMin + 5));
      float vmax = aj.sigaVel / 100.0f;
      float erro = alvoD - alvoDist;
      if (alvoD < aj.sigaMin) frente = -fminf(vmax, aj.velRe / 100.0f) * 0.7f;   // nunca fica mais perto que o minimo
      else if (fabsf(erro) < 4) frente = 0;
      else frente = clampf(erro * 0.03f, -vmax, vmax);
      // balanco de rastreio: vira um pouco para cada lado e puxa para o lado onde o alvo esta mais perto
      if (aj.sigaBal) {
        if (novo && distBruta < aj.sigaAlc && fabsf(distBruta - alvoD) <= 25) {
          if (sgBalLado > 0) { sgSomaD += distBruta; sgND++; } else { sgSomaE += distBruta; sgNE++; }
        }
        if (agora - sgBalT >= 300) {
          sgBalT = agora;
          if (sgBalLado < 0) {   // fechou um ciclo (direita e esquerda)
            if (sgNE && sgND) {
              float dE = sgSomaE / sgNE, dD = sgSomaD / sgND;
              if (dD < dE - 2) sgCorr = fminf(sgCorr + 0.05f, 0.3f);
              else if (dE < dD - 2) sgCorr = fmaxf(sgCorr - 0.05f, -0.3f);
              else sgCorr *= 0.5f;
            }
            sgSomaE = sgSomaD = 0; sgNE = sgND = 0;
          }
          sgBalLado = -sgBalLado;
        }
        giro = sgBalLado * 0.12f + sgCorr;
      }
      break;
    }
    case 2:     // olhando (parado) durante a procura
      subTxt = "procurando";
      if ((int32_t)(agora - sgPausaAte) < 0) break;
      if (sensorOk && dist < aj.sigaAlc && (!alvoOk || fabsf(dist - alvoD) <= 35)) {
        alvoD = dist; alvoOk = true; sgEst = 1; sgPerdeuEm = agora; sgCorr = 0;
        evento("Siga: achei o alvo a %.0f cm", dist); break;
      }
      if (sgPasso >= sgPassos) { paraModo("Siga: nao achei o alvo"); return; }
      movGira(15.0f * (sgPasso < sgN ? sgLadoPerda : -sgLadoPerda), agora);
      sgPasso++; sgEst = 3;
      break;
    case 3:     // girando 15 graus
      if (!diretoAtivo) { sgEst = 2; sgPausaAte = agora + 400; }
      break;
    case 4:     // sem procura: espera parado o alvo voltar
      subTxt = "esperando o alvo";
      if (sensorOk && dist < aj.sigaAlc && (!alvoOk || fabsf(dist - alvoD) <= 35)) { alvoD = dist; alvoOk = true; sgEst = 1; sgPerdeuEm = agora; }
      break;
  }
}

void rodaFuja(uint32_t agora) {
  bool novo = nLeituras != fjUltN; fjUltN = nLeituras;
  switch (fjEst) {
    case 0:   // vigiando parado
      subTxt = (int32_t)(agora - fjProx) < 0 ? "esperando" : "vigiando";
      if (novo) fjConta = (sensorOk && dist < aj.fujaMin) ? fjConta + 1 : 0;   // 3 medias seguidas precisam concordar
      if (fjConta >= 3 && (int32_t)(agora - fjProx) >= 0) {
        evento("Fuja: algo a %.0f cm", dist); fjConta = 0;
        if (aj.fujaModo == 1) { movAndaCm(aj.fujaDist, -1, aj.fujaVel, agora); fjEst = 5; }
        else { movGira(180.0f * ladoGiro, agora); fjEst = 1; }
      }
      break;
    case 1:   // virou: agora foge
      subTxt = "virando";
      if (movLivre(agora, 250)) { movAndaCm(aj.fujaDist, 1, aj.fujaVel, agora); fjEst = 2; }
      break;
    case 2:   // fugindo e olhando o caminho
      subTxt = "fugindo";
      if (diretoAtivo && aj.fujaCaminho && sensorOk && dist < aj.distPara + 15) { movPara(); avisa("Fuja: caminho bloqueado"); evento("Fuja: caminho bloqueado a %.0f cm", dist); }
      if (movLivre(agora, 250)) {
        if (aj.fujaVigia) { movGira(-180.0f * ladoGiro, agora); fjEst = 3; }
        else { fjEst = 0; fjProx = agora + aj.fujaEspera * 1000UL; }
      }
      break;
    case 3:   // virou de volta: pequena varredura
      subTxt = "virando de volta";
      if (movLivre(agora, 250)) { fjEst = 4; fjVarre = 0; }
      break;
    case 4:
      subTxt = "olhando";
      if (movLivre(agora, 300)) {
        if (fjVarre < 3) { movGira(FJ_VARRE[fjVarre], agora); fjVarre++; }
        else { fjEst = 0; fjProx = agora + aj.fujaEspera * 1000UL; fjConta = 0; }
      }
      break;
    case 5:   // so re
      subTxt = "fugindo de re";
      if (movLivre(agora, 250)) { fjEst = 0; fjProx = agora + aj.fujaEspera * 1000UL; fjConta = 0; }
      break;
  }
}

void rodaManobra(uint32_t agora) {
  if (rodaPlano(agora)) { evento("Manobra terminou"); modo = MANUAL; subTxt = ""; }
}

void pilotoAutomatico(uint32_t agora, float& frente, float& giro) {
  float va = aj.velAuto / 100.0f, vr = aj.velRe / 100.0f;
  bool acabou = (int32_t)(agora - etapaAte) >= 0;
  float pertoDemais = aj.distPara + 8;
  switch (modo) {
    case EXPLORAR:
      subTxt = "explorando";
      if (etapa == ANDA) { frente = va; if (dist <= pertoDemais) mudaEtapa(RE, 450); }
      else if (etapa == RE) { frente = -vr * 0.7f; if (acabou) { ladoGiro = (random(3) == 0) ? -ladoGiro : ladoGiro; mudaEtapa(GIRA, 2500); } }
      else if (etapa == GIRA) {
        giro = 0.8f * ladoGiro;
        if (dist > aj.distLento * 1.3f) mudaEtapa(ANDA, 0);
        else if (acabou) { ladoGiro = -ladoGiro; mudaEtapa(GIRA, 2500); }
      }
      break;
    case VAI_VOLTA:
      if (etapa == ANDA) { subTxt = "indo"; frente = va; if (dist <= pertoDemais) { movGira(180, agora); etapa = MEIA_VOLTA; } }
      else if (movLivre(agora, 250)) etapa = ANDA;
      break;
    case RADAR:
      subTxt = "procurando o lado livre";
      if (etapa == VARRE) {
        if (varreIni == 0) { varreIni = agora; movGiraMs(1, tempo360(), agora); }
        else if (diretoAtivo) { if (dist > melhorDist) { melhorDist = dist; melhorT = agora - varreIni; } }
        else if (movLivre(agora, 300)) { etapa = APONTA; if (melhorT > 50) movGiraMs(1, melhorT, agora); }
      } else if (etapa == APONTA && movLivre(agora, 100)) {
        modo = MANUAL; subTxt = ""; avisa("Radar: apontei para o lado mais livre"); evento("Radar: lado mais livre com %.0f cm", melhorDist);
      }
      break;
    case SIGA: rodaSiga(agora, frente, giro); break;
    case FUJA: rodaFuja(agora); break;
    case MANOBRA: rodaManobra(agora); break;
    case BRINCAR: rodaBrincar(agora, frente, giro); break;
    default: break;
  }
}

// ---------------- controle principal ----------------
void atualizaMotores(float dt, uint32_t agora) {
  if ((int32_t)(agora - avisoAte) >= 0) aviso = "";
  if (cal.tipo) { rodaCal(agora); return; }
  conferirGiro(agora);
  rodaSacode(agora);

  static bool vivoAntes = true, obstAtivo = false, turboAntes = false;
  float frente = 0, giro = 0;
  bool auto_ = modo != MANUAL;
  bool medido = modo == MANUAL && (diretoAtivo || imuGiroConfere || sacodeN) && (int32_t)(agora - movVivoAte) < 0;
  bool vivo = medido || (int32_t)(agora - ultComando) < (int32_t)(auto_ || retoAte ? HOMEM_MORTO_AUTO_MS : HOMEM_MORTO_MANUAL_MS);
  bool andando = fabsf(frenteAtual) > 0.05f || fabsf(giroAtual) > 0.05f || diretoAtivo;
  if (vivoAntes && !vivo && (andando || auto_)) { nMorto++; evento("Sem sinal do celular: parei"); }
  vivoAntes = vivo;
  if (!vivo) { retoAte = 0; headX = headY = 0; }
  if (!vivo && auto_) { modo = MANUAL; auto_ = false; movPara(); subTxt = ""; avisa("Sem sinal do celular: parei"); }
  if (auto_ && !sensorOk && modo != MANOBRA) { paraModo("Sensor sem resposta: modo automatico desligado"); auto_ = false; }
  if (parado || !vivo) movPara();

  if (!parado && vivo) {
    if (modo == MANUAL && retoAte) {
      if ((int32_t)(agora - retoAte) < 0) frente = 1;
      else { retoAte = 0; avisa("Andar reto: terminou. Puxou para algum lado?"); }
    }
    else if (modo == MANUAL) { float k = padVel / 100.0f; frente = joyY * k; giro = joyX * k; }   // velocidade escolhida (R1/R2)
    else pilotoAutomatico(agora, frente, giro);
  }

  // ---- movimento medido (giros, fuga, manobras): forca fixa, sem rampa ----
  if (diretoAtivo) {
    bool fim = (int32_t)(agora - movAte) >= 0;
    if (!fim && diretoFrente > 0 && sensorOk && dist <= aj.distPara) { fim = true; avisa("Obstaculo: parei"); nObst++; evento("Parada por obstaculo a %.0f cm", dist); }
    if (!fim && imuGiroMede && fabsf(imuYaw - imuGiroYaw0) >= imuGiroAlvo - fminf(fabsf(imuGz) * 0.08f, 15)) fim = true;   // girou os graus (desconta o embalo)
    if (!fim && (int32_t)(agora - imuPausaAte) < 0) fim = true;
    if (!fim && imuInclinado && diretoFrente > 0) fim = true;
    if (fim) { movPara(); paraJa(); }
    else {
      if (imuGiroMede && diretoFrente == 0 && diretoGiro != 0 && agora - movIniEm > 200) {
        // giro com o giroscopio: mira uma velocidade de giro (mais devagar perto do fim) e ajusta a forca
        float falta = imuGiroAlvo - fabsf(imuYaw - imuGiroYaw0);
        float rMax = 50 + giroPct() * 1.5f;                       // 60 % -> 140 graus/s
        float alvo = clampf(falta * 3.0f, 35, rMax);
        giroPctF = clampf(giroPctF + (alvo - fabsf(imuGz)) * 0.3f * dt, 18, 100);
        diretoPct = (uint8_t)lroundf(giroPctF);
      }
      motorDireto(diretoFrente + diretoGiro, diretoFrente - diretoGiro, diretoPct, agora, true, diretoGiro == 0);
      frenteAtual = giroAtual = 0;
    }
    return;
  }

  // ---- limites: modo de conducao, bebe, re e giro ----
  float tt = teto();
  float limFrente = tt;
  float limRe = fminf(aj.velRe / 100.0f, tt);
  float limGiro = fminf(aj.velGiro / 100.0f, aj.modoBebe ? LIMITE_BEBE : 1.0f);

  // ---- turbo: so no Drive e nunca no modo bebe ----
  bool podeTurbo = !aj.modoBebe && aj.conducao == 2 && modo == MANUAL && frente > 0.5f && sensorOk && (int32_t)(agora - turboFrioAte) >= 0;
  if (turboPedido && podeTurbo) {
    if (!turboAtivo) { turboAtivo = true; turboIni = agora; }
    if (agora - turboIni > aj.turboSeg * 1000UL) { turboAtivo = false; turboFrioAte = agora + 5000; avisa("Turbo esfriando (5 s)"); }
  } else if (turboAtivo) { turboAtivo = false; turboFrioAte = agora + 2000; }
  if (turboAtivo && !turboAntes) { nTurbo++; evento("Turbo ligado (%d%%)", aj.turboVel); }
  turboAntes = turboAtivo;
  if (turboAtivo) limFrente = aj.turboVel / 100.0f;

  if (!sensorOk) { limFrente = fminf(limFrente, 0.25f); limRe = fminf(limRe, 0.25f); }
  if (modo == SIGA) frente = clampf(frente, -limRe, limFrente);   // o Siga ja calcula a forca: so respeita o teto
  else frente *= (frente > 0) ? limFrente : limRe;
  giro *= limGiro;

  // ---- protecao de colisao ----
  float vel = fmaxf(frenteAtual, 0);
  float distParaEf = aj.distPara + 40.0f * vel * vel;
  float distLentoEf = fmaxf(aj.distLento, distParaEf + 15) + 40.0f * vel * vel;
  if (frente > 0) {
    if (dist <= distParaEf) {
      frente = 0; if (modo == MANUAL) avisa("Obstaculo: parei");
      if (!obstAtivo) { obstAtivo = true; nObst++; evento("Parada por obstaculo a %.0f cm (vel %d%%)", dist, (int)(vel * 100)); }
    }
    else if (dist < distLentoEf) frente *= clampf((dist - distParaEf) / (distLentoEf - distParaEf), 0.2f, 1);
  }
  if (frente <= 0 || dist > distParaEf + 10) obstAtivo = false;
  if (imuInclinado && frente > 0) frente = 0;                                  // giroscopio: inclinado demais, so de re
  if ((int32_t)(agora - imuPausaAte) < 0) { frente = giro = 0; frenteAtual = giroAtual = 0; }   // bateu/levantou: espera

  // ---- rampas: Eco mais suave, Drive mais rapido ----
  float fator = aj.conducao == 0 ? 1.6f : (aj.conducao == 2 ? 0.6f : 1.0f);
  if (aj.modoBebe) fator = fmaxf(fator, 1.6f);
  float acel = 1000.0f / max((int)(aj.rampaMs * fator), 50), freio = 1000.0f / max((int)aj.freioMs, 50);
  float pf = (fabsf(frente) > fabsf(frenteAtual) && frente * frenteAtual >= 0) ? acel : freio;
  float pg = (fabsf(giro) > fabsf(giroAtual) && giro * giroAtual >= 0) ? acel : freio;
  frenteAtual = aproxima(frenteAtual, frente, pf * dt);
  giroAtual = aproxima(giroAtual, giro, pg * dt);
  if (frenteAtual > 0 && dist <= aj.distPara) frenteAtual = 0;   // corte imediato

  float corr = imuCorrigeReto(frenteAtual, giroAtual);                  // giroscopio: anda reto de verdade
  motEsq = clampf(frenteAtual + giroAtual + corr, -1, 1);
  motDir = clampf(frenteAtual - giroAtual - corr, -1, 1);
  aplicaMotores(agora);
}


// ---------------- rosto (telinha ST7735 160x80) e matriz 5x5 ----------------
Adafruit_ST7735 tft(&SPI, PINO_TFT_CS, PINO_TFT_DC, PINO_TFT_RST);
GFXcanvas16* tela = nullptr;
bool telaAcesa = false;
Adafruit_NeoPixel leds(N_LEDS, PINO_LEDS, NEO_GRB + NEO_KHZ800);
const bool SWAP_RB = true;              // o painel troca vermelho e azul (igual ao amiguinho)
const uint32_t TELA_SPI_HZ = 10000000;

const Rosto ROSTOS[N_EMOCOES] = {
  // olhoH olhoW pInt pExt pInf  sorr  abre   r    g    b
  {  1.00, 1.00, 0.0, 0.0, 0.00,  2.0,  0.0,   0, 150, 255 },  // NORMAL
  {  1.00, 1.05, 0.0, 0.0, 0.55,  5.0,  3.0,  90, 190, 255 },  // FELIZ
  {  0.85, 0.95, 0.0, 0.5, 0.00, -4.0,  0.0,  40,  90, 200 },  // TRISTE
  {  1.30, 0.85, 0.0, 0.0, 0.00,  0.0,  7.0,   0, 170, 255 },  // SURPRESA
  {  0.80, 1.05, 0.6, 0.0, 0.00, -3.0,  1.0, 255,  40,   0 },  // BRAVO
  {  0.15, 1.05, 0.0, 0.0, 0.00,  0.0,  1.5,  30,  70, 170 },  // SONO
  {  1.00, 1.00, 0.0, 0.0, 0.00,  5.0,  2.0, 255,  80, 170 },  // AMOR (olhos de coracao)
  {  1.25, 0.80, 0.0, 0.2, 0.00, -2.0,  4.0, 200, 220, 255 },  // ASSUSTADO
  {  0.90, 1.10, 0.0, 0.0, 0.75,  6.0,  8.0, 255, 200,   0 },  // RINDO
  {  1.00, 1.05, 0.0, 0.0, 0.55,  5.0,  3.0,  90, 190, 255 },  // PISCADINHA (fecha o olho direito)
  {  0.40, 1.05, 0.0, 0.35, 0.00, -1.5,  1.5, 255, 150,  40 },  // CANSADO (olhos caidos)
};
const char* NOMES_EMO[] = {"normal", "feliz", "triste", "surpresa", "bravo", "sono", "amor", "assustado", "rindo", "piscadinha", "cansado"};
// mini-rostos 5x5 aprovados (cada linha: bits da esquerda para a direita; olhos em cima, boca embaixo)
const uint8_t MINI[N_EMOCOES][5] = {
  {0b00000, 0b01010, 0b00000, 0b01110, 0b00000},   // 1 normal
  {0b00000, 0b01010, 0b00000, 0b10001, 0b01110},   // 2 feliz
  {0b00000, 0b01010, 0b00000, 0b01110, 0b10001},   // 7 triste (+ lagrima)
  {0b01010, 0b00000, 0b01110, 0b01010, 0b01110},   // 6 surpresa
  {0b10001, 0b01010, 0b00000, 0b01110, 0b00000},   // 8 bravo
  {0b00000, 0b11011, 0b00000, 0b00100, 0b00000},   // 9 sono (+ z)
  {0b01010, 0b11111, 0b11111, 0b01110, 0b00100},   // 5 amor (coracao pulsando)
  {0b11011, 0b11011, 0b00000, 0b01010, 0b10101},   // 10 assustado
  {0b00000, 0b11011, 0b00000, 0b11111, 0b01110},   // 3 rindo
  {0b00000, 0b01011, 0b00000, 0b10001, 0b01110},   // 4 piscadinha
  {0b00000, 0b00000, 0b11011, 0b00000, 0b01110},   // cansado (olhos caidos; boceja de vez em quando)
};
const uint8_t MINI_COR[N_EMOCOES][3] = {
  {0, 150, 255}, {90, 190, 255}, {40, 90, 200}, {0, 220, 255}, {255, 40, 0},
  {110, 70, 200}, {255, 60, 160}, {200, 220, 255}, {255, 200, 0}, {90, 190, 255}, {255, 150, 40},
};
const uint8_t EMPATE[5] = {0b00000, 0b11111, 0b00000, 0b11111, 0b00000};
uint8_t mtzTeste = 0; uint32_t mtzTesteAte = 0;   // teste da calibracao da matriz
float olharM = 0, olharMV = 0;                     // para onde os olhos da matriz olham (-1 esq .. 1 dir; V 1 = baixo)
// jokenpo: 1 pedra, 2 papel, 3 tesoura
const uint8_t JK_ICONE[4][5] = {
  {0, 0, 0, 0, 0},
  {0b01110, 0b11111, 0b11111, 0b11111, 0b01110},   // pedra
  {0b11111, 0b10001, 0b10001, 0b10001, 0b11111},   // papel
  {0b10001, 0b01010, 0b00100, 0b01010, 0b10001},   // tesoura
};
const uint8_t DIGITO[4][5] = {
  {0, 0, 0, 0, 0},
  {0b00100, 0b01100, 0b00100, 0b00100, 0b01110},   // 1
  {0b01110, 0b00010, 0b01110, 0b01000, 0b01110},   // 2
  {0b01110, 0b00010, 0b01110, 0b00010, 0b01110},   // 3
};
const char* NOME_JK[] = {"", "Pedra", "Papel", "Tesoura"};

Emocao emoAtual = FELIZ, emoPedida = FELIZ;
uint32_t emoPedidaAte = 0, ultAtividade = 0;
Rosto rAtual = ROSTOS[FELIZ];
float olharX = 0, olharY = 0, pisca = 1;
uint32_t proxPisca = 0, piscaIni = 0, ultQuadro = 0, ultRefresco = 0, ultLed = 0;


float suaviza(float atual, float alvo, float dt, float tau) { return atual + (alvo - atual) * (1 - expf(-dt / tau)); }
uint16_t cor565(uint8_t r, uint8_t g, uint8_t b) {
  if (SWAP_RB) { uint8_t t = r; r = b; b = t; }
  return ((r & 0xF8) << 8) | ((g & 0xFC) << 3) | (b >> 3);
}

void jokenpoInicia(uint8_t jogada) {
  if (modo != MANUAL) entraModo(MANUAL);
  jkEsc = jogada <= 3 ? jogada : 0; jkJog = 0; jkRob = 0; jkRes = 0; jkConta = 0;
  jkEst = 1; jkIni = millis(); ultAtividade = jkIni;
  evento("Jokenpo: comecou (%s)", jkEsc ? "jogada escolhida no app" : "o tanque sorteia");
}
void rodaJokenpo(uint32_t agora) {
  if (!jkEst) return;
  uint32_t t = agora - jkIni;
  if (jkEst == 1) {                         // 3, 2, 1 balancando a cabeca
    uint32_t fase = t % 700;
    cabAlvo = fase < 250 ? aj.cabCentro + (aj.cabBaixo - aj.cabCentro) * 0.5f : aj.cabCentro;
    if (t >= 2100) {
      jkRob = jkEsc ? jkEsc : 1 + esp_random() % 3;   // ja decidiu, mas so mostra quando ver a mao
      cabAlvo = aj.cabCentro; jkEst = 4; jkIni = agora; jkConta = 0; jkUltN = nLeituras;
    }
  } else if (jkEst == 4) {                   // esperando a mao do outro jogador na frente do sensor
    if (nLeituras != jkUltN) { jkUltN = nLeituras; jkConta = (sensorOk && distBruta < aj.jkMao) ? jkConta + 1 : 0; }
    bool viu = jkConta >= 2;                 // 2 leituras seguidas confirmam a mao
    if (viu || t >= aj.jkEspera * 1000UL) {
      evento("Jokenpo: %s, tanque jogou %s", viu ? "vi a mao" : "nao vi a mao", NOME_JK[jkRob]);
      jkEst = 2; jkIni = agora;
    }
  } else if (jkEst == 2) { if (t >= 6000) { jkEst = 3; jkIni = agora; } }   // mostra a jogada (o app pode dizer o que o outro jogou)
  else if (jkEst == 3) { if (t >= 2500) jkEst = 0; }                         // reage ao resultado
}
// o outro jogador conta no app o que jogou: o tanque ve quem ganhou e reage
void jokenpoResultado(uint8_t mao) {
  if (jkEst != 2 || mao < 1 || mao > 3) return;
  jkJog = mao;
  if (jkJog == jkRob) jkRes = 0;
  else if ((jkRob == 1 && jkJog == 3) || (jkRob == 2 && jkJog == 1) || (jkRob == 3 && jkJog == 2)) { jkRes = 1; jkPtsT++; }
  else { jkRes = 2; jkPtsV++; }
  evento("Jokenpo: voce jogou %s -> %s", NOME_JK[jkJog], jkRes == 0 ? "empate" : (jkRes == 1 ? "tanque ganhou" : "voce ganhou"));
  jkEst = 3; jkIni = millis();
}
Emocao emoJokenpo() {
  if (jkEst == 1) return SURPRESA;
  if (jkEst == 4) return NORMAL;
  if (jkEst == 2 || !jkJog) return FELIZ;
  return jkRes == 2 ? AMOR : (jkRes == 1 ? RINDO : SURPRESA);   // se a crianca ganha, o tanque fica apaixonado
}

void decideEmocao(uint32_t agora) {
  bool andando = ladoE.duty != 0 || ladoD.duty != 0;
  if (andando || modo != MANUAL || cal.tipo) ultAtividade = agora;
  Emocao e;
  if (jkEst) e = emoJokenpo();
  else if (imuLiga && imuOk && imuEmoE >= 0 && (int32_t)(agora - imuEmoAte) < 0) e = (Emocao)imuEmoE;   // giroscopio: colo, sacudido, batidinha...
  else if ((int32_t)(agora - emoPedidaAte) < 0) e = emoPedida;           // escolhida no celular
  else if (parado) e = BRAVO;
  else if (!sensorOk) e = TRISTE;
  else if (batBaixa && modo != BRINCAR) e = CANSADO;
  else if (modo == BRINCAR) e = batBaixa ? CANSADO : brEmo;
  else if (aj.rostoSono && agora - ultAtividade > aj.rostoSono * 1000UL) e = SONO;
  else if (modo == FUJA) e = (fjEst == 1 || fjEst == 2 || fjEst == 5) ? ASSUSTADO : (fjEst == 0 ? NORMAL : SURPRESA);
  else if (modo == SIGA) e = sgEst == 1 ? AMOR : (sgEst == 4 ? NORMAL : SURPRESA);
  else if (modo == MANOBRA || modo == EXPLORAR || modo == VAI_VOLTA) e = FELIZ;
  else if (modo == MANUAL && dist < aj.distPara + 5 && joyY > 0.1f) e = ASSUSTADO;   // quer ir e nao pode
  else if (modo == MANUAL && andando && dist < aj.distLento) e = SURPRESA;
  else e = andando ? FELIZ : NORMAL;
  emoAtual = e;
}

void atualizaPisca(uint32_t agora) {
  if ((int32_t)(agora - proxPisca) >= 0 && piscaIni == 0) piscaIni = agora;
  if (piscaIni) {
    uint32_t d = agora - piscaIni;
    if (d < 80) pisca = 1 - d / 80.0f;
    else if (d < 200) pisca = (d - 80) / 120.0f;
    else { pisca = 1; piscaIni = 0; proxPisca = agora + random(2000, 6000); }
  }
}

void boca(float cx, float cy, float larg, float sorriso, float abre, uint16_t c) {
  for (int i = -(int)larg; i <= (int)larg; i++) {
    float u = i / larg, arc = sqrtf(fmaxf(0, 1 - u * u));
    float yc = cy + sorriso * ((1 - u * u) - 0.5f);
    int y0 = (int)lroundf(yc - 1 - abre * 0.3f * arc), y1 = (int)lroundf(yc + 1 + abre * arc);
    tela->drawFastVLine((int)cx + i, y0, y1 - y0 + 1, c);
  }
}
void coracao(float cx, float cy, float r, uint16_t c) {
  tela->fillCircle(cx - r * 0.5f, cy - r * 0.28f, r * 0.55f, c);
  tela->fillCircle(cx + r * 0.5f, cy - r * 0.28f, r * 0.55f, c);
  tela->fillTriangle(cx - r * 1.02f, cy - r * 0.1f, cx + r * 1.02f, cy - r * 0.1f, cx, cy + r * 0.95f, c);
}
void textoCentro(const char* s, uint8_t tam, uint16_t c) {
  tela->setTextSize(tam); tela->setTextColor(c);
  int w = strlen(s) * 6 * tam, h = 8 * tam;
  tela->setCursor((160 - w) / 2, (80 - h) / 2); tela->print(s);
}

void iniciaTela() {
#if !USA_TELA
  return;
#endif
  pinMode(PINO_TFT_BLK, OUTPUT); digitalWrite(PINO_TFT_BLK, HIGH);
  SPI.begin(PINO_TFT_SCLK, -1, PINO_TFT_MOSI, PINO_TFT_CS);
  tft.initR(INITR_MINI160x80);
  tft.setSPISpeed(TELA_SPI_HZ);
  tft.setRotation(3);
  tft.fillScreen(ST77XX_BLACK);
  tela = new GFXcanvas16(160, 80);
  if (!tela || !tela->getBuffer()) { tela = nullptr; evento("Sem memoria para o rosto"); }
  telaAcesa = true;
}

void desenhaRosto(uint32_t agora) {
  if (!aj.telaLiga || !USA_TELA) {
    if (telaAcesa && USA_TELA) { tft.fillScreen(ST77XX_BLACK); digitalWrite(PINO_TFT_BLK, LOW); telaAcesa = false; }
    rAtual = ROSTOS[emoAtual];   // a matriz usa a cor do rosto
    return;
  }
  if (!telaAcesa) { digitalWrite(PINO_TFT_BLK, HIGH); telaAcesa = true; }
  if (!tela || agora - ultQuadro < 66) return;   // ~15 quadros/s
  float dt = clampf((agora - ultQuadro) / 1000.0f, 0.001f, 0.1f);
  ultQuadro = agora;
  float t = agora / 1000.0f;

  const Rosto& alvo = ROSTOS[emoAtual];
  float k = (emoAtual == SURPRESA || emoAtual == ASSUSTADO) ? 0.06f : 0.18f;
  rAtual.olhoH = suaviza(rAtual.olhoH, alvo.olhoH, dt, k);
  rAtual.olhoW = suaviza(rAtual.olhoW, alvo.olhoW, dt, k);
  rAtual.palpInt = suaviza(rAtual.palpInt, alvo.palpInt, dt, k);
  rAtual.palpExt = suaviza(rAtual.palpExt, alvo.palpExt, dt, k);
  rAtual.palpInf = suaviza(rAtual.palpInf, alvo.palpInf, dt, k);
  rAtual.sorriso = suaviza(rAtual.sorriso, alvo.sorriso, dt, k);
  rAtual.abre = suaviza(rAtual.abre, alvo.abre, dt, k);
  rAtual.r = (uint8_t)suaviza(rAtual.r, alvo.r, dt, 0.25f);
  rAtual.g = (uint8_t)suaviza(rAtual.g, alvo.g, dt, 0.25f);
  rAtual.b = (uint8_t)suaviza(rAtual.b, alvo.b, dt, 0.25f);

  // olhar: segue o giro do tanque e a cabeca
  float ox = olharM * 18 + 1.5f * sinf(t * 0.7f);
  float oy = -(cabAtual - aj.cabCentro) * 0.12f * (aj.cabCima >= aj.cabBaixo ? 1 : -1);
  olharX = suaviza(olharX, clampf(ox, -18, 18), dt, 0.1f);
  olharY = suaviza(olharY, clampf(oy, -6, 6), dt, 0.1f);

  uint16_t c = cor565(rAtual.r, rAtual.g, rAtual.b), preto = cor565(0, 0, 0);
  tela->fillScreen(preto);

  if (jkEst == 1) { char d[2] = {(char)('3' - min(2, (int)((agora - jkIni) / 700))), 0}; textoCentro(d, 7, cor565(255, 200, 40)); }
  else if (jkEst == 4) textoCentro((agora / 400) % 2 ? "Mao?" : "", 4, cor565(255, 200, 40));
  else if (jkEst == 2) textoCentro(NOME_JK[jkRob], jkRob == 3 ? 3 : 4, cor565(255, 255, 255));
  else {
    float tremor = (emoAtual == ASSUSTADO) ? 1.2f * sinf(t * 45) : 0;
    for (int lado = -1; lado <= 1; lado += 2) {
      float cx = 80 + lado * 36 + olharX + tremor, cy = 32 + olharY + 0.6f * sinf(t * 1.3f + lado);
      float w = 36 * rAtual.olhoW, h = fmaxf(3, 30 * rAtual.olhoH * pisca);
      if (emoAtual == AMOR && rAtual.r > 200) {
        float pulso = 1 + 0.12f * powf(sinf(7 * t), 2);
        coracao(cx, cy, 15 * pulso * fmaxf(pisca, 0.2f), c);
        continue;
      }
      if (emoAtual == PISCADINHA && lado > 0) h = 3;   // piscadinha: fecha o olho direito
      int rr = (int)fminf(w, h) / 3;
      tela->fillRoundRect((int)(cx - w / 2), (int)(cy - h / 2), (int)w, (int)h, rr, c);
      float top = cy - h / 2;
      float ladoInt = cx - lado * w / 2, ladoExt = cx + lado * w / 2;
      if (rAtual.palpInt > 0.05f) tela->fillTriangle(ladoInt, top - 1, ladoExt, top - 1, ladoInt, top + h * rAtual.palpInt, preto);
      if (rAtual.palpExt > 0.05f) tela->fillTriangle(ladoInt, top - 1, ladoExt, top - 1, ladoExt, top + h * rAtual.palpExt, preto);
      if (rAtual.palpInf > 0.05f) tela->fillCircle(cx, cy + h / 2 + w * 0.55f - h * rAtual.palpInf, w * 0.62f, preto);
      if (h > 12 && emoAtual != BRAVO) tela->fillCircle(cx + w * 0.22f, cy - h * 0.2f, 3, cor565(255, 255, 255));
    }
    if (emoAtual == TRISTE) { float f = fmodf(t * 0.6f, 1); tela->fillCircle(80 + 36 + 10 + olharX, 48 + f * 25, 2, cor565(120, 200, 255)); }
    if (emoAtual == SONO) { tela->setTextColor(c); tela->setTextSize(1); tela->setCursor(140, 10 - (int)(fmodf(t * 4, 6))); tela->print("z"); }
    boca(80 + olharX * 0.4f, 66 + olharY * 0.3f, 14 + rAtual.sorriso * 0.6f, rAtual.sorriso, rAtual.abre, c);
  }
  tft.startWrite(); tft.setAddrWindow(0, 0, 160, 80); tft.writePixels(tela->getBuffer(), 160 * 80); tft.endWrite();
}

void refrescaTela(uint32_t agora) {   // se o ruido dos motores apagar a tela, ela volta sozinha
  if (!USA_TELA || !aj.telaLiga || agora - ultRefresco < 3000) return;
  ultRefresco = agora;
  uint8_t cm = 0x05;
  tft.sendCommand(ST77XX_SLPOUT); tft.sendCommand(ST77XX_NORON); tft.sendCommand(ST77XX_COLMOD, &cm, 1);
  tft.setRotation(3); tft.sendCommand(ST77XX_DISPON);
}

// ---- matriz 5x5 ----
uint8_t idxLed(int x, int y) {
  int a = x, b = y;
  switch (aj.matrizGira & 3) {
    case 1: a = 4 - y; b = x; break;
    case 2: a = 4 - x; b = 4 - y; break;
    case 3: a = y; b = 4 - x; break;
  }
  if (aj.matrizEspelho) a = 4 - a;
  if (aj.matrizZigue && (b & 1)) a = 4 - a;
  return b * 5 + a;
}
void desenhoLed(const uint8_t* linhas, uint32_t c) {
  leds.clear();
  for (int y = 0; y < 5; y++) for (int x = 0; x < 5; x++) if (linhas[y] & (0x10 >> x)) leds.setPixelColor(idxLed(x, y), c);
}
uint32_t corModo() {
  static const uint8_t C[N_MODOS][3] = {{45, 212, 191}, {59, 130, 246}, {34, 197, 94}, {168, 85, 247}, {250, 204, 21}, {249, 115, 22}, {255, 200, 0}, {236, 72, 153}};
  if (parado) return leds.Color(255, 0, 0);
  if (sensorOk && dist <= aj.distPara + 5 && (ladoE.duty || ladoD.duty)) return leds.Color(255, 30, 0);
  return leds.Color(C[modo][0], C[modo][1], C[modo][2]);
}

// para onde os olhos olham: pedido de um plano/brincadeira, joystick da cabeca, ou o proprio movimento
void atualizaOlhar(float dt, uint32_t agora) {
  float x, v = 0;
  if ((int32_t)(agora - olharPedidoAte) < 0) { x = olharPedido; v = olharPedidoV; }
  else if (fabsf(headX) > 0.1f) x = headX;
  else if (diretoAtivo && diretoGiro) x = diretoGiro;
  else {
    x = clampf((motEsq - motDir) * 1.5f, -1, 1);
    if (motEsq + motDir < -0.15f || (diretoAtivo && diretoFrente < 0)) v = 1;   // de re: olha para baixo
  }
  olharM = suaviza(olharM, x, dt, 0.12f);
  olharMV = suaviza(olharMV, v, dt, 0.15f);
}

void atualizaLeds(uint32_t agora) {
  if (agora - ultLed < 33) return;
  float dt = clampf((agora - ultLed) / 1000.0f, 0.001f, 0.1f);
  ultLed = agora;
  float t = agora / 1000.0f;
  atualizaOlhar(dt, agora);
  leds.setBrightness((uint8_t)(min((int)aj.ledBrilho, 30) * 255 / 100));
  if (mtzTeste && (int32_t)(agora - mtzTesteAte) >= 0) mtzTeste = 0;
  bool mostraBat = aj.batLiga && batPct >= 0 && (int32_t)(agora - batMostraAte) < 0 && !mtzTeste && !jkEst;
  if (mostraBat) {   // nivel da bateria: linhas acesas de baixo para cima (verde, amarelo, vermelho)
    uint8_t n = (uint8_t)constrain((batPct + 19) / 20, 1, 5);
    uint32_t c = batPct > 50 ? leds.Color(0, 255, 60) : (batPct > aj.batFraca ? leds.Color(255, 200, 0) : leds.Color(255, 30, 0));
    leds.clear();
    for (int y = 0; y < 5; y++) for (int x = 0; x < 5; x++) if (y >= 5 - n) leds.setPixelColor(idxLed(x, y), (batPct <= aj.batFraca && (agora / 300) % 2) ? 0 : c);
  } else if (mtzTeste == 1) {          // calibracao: seta para cima (verde) + canto de cima a esquerda (vermelho)
    static const uint8_t SETA[5] = {0b00100, 0b01110, 0b10101, 0b00100, 0b00100};
    desenhoLed(SETA, leds.Color(0, 255, 60));
    leds.setPixelColor(idxLed(0, 0), leds.Color(255, 0, 0));
  } else if (mtzTeste == 2) {   // calibracao: acende um por um na ordem da fiacao
    leds.clear(); leds.setPixelColor((agora / 300) % N_LEDS, leds.Color(255, 255, 255));
  } else if (aj.rostoOnde == 1 && (jkEst || aj.ledModo == 0)) { leds.clear();   // o rosto esta no celular
  } else if (jkEst == 4) {   // esperando a mao: interrogacao piscando
    static const uint8_t INTERROG[5] = {0b01110, 0b00010, 0b00100, 0b00000, 0b00100};
    desenhoLed(INTERROG, (agora / 400) % 2 ? leds.Color(255, 200, 40) : leds.Color(80, 60, 10));
  } else if (jkEst == 1) desenhoLed(DIGITO[3 - min(2, (int)((agora - jkIni) / 700))], leds.Color(255, 200, 40));
  else if (jkEst == 2) { static const uint32_t CJ[4] = {0, 0xFF8C00, 0xFFFFFF, 0x00E5FF}; desenhoLed(JK_ICONE[jkRob], CJ[jkRob]); }
  else if (jkEst == 3 && jkJog && jkRes == 0) desenhoLed(EMPATE, leds.Color(255, 200, 40));
  else if (jkEst == 3 || aj.ledModo == 0) {   // rosto
    Emocao e = emoAtual;
    uint8_t l[5]; memcpy(l, MINI[e], 5);
    bool olhosNaLinha1 = (e == NORMAL || e == FELIZ || e == TRISTE || e == BRAVO);
    if (pisca < 0.5f && olhosNaLinha1) l[1] = 0b11011;                       // piscada
    if (pisca < 0.5f && e == SURPRESA) { l[0] = 0; l[1] = 0b11011; }
    if (e != AMOR && e != SONO) {
      int lx = olharM > 0.35f ? 1 : (olharM < -0.35f ? -1 : 0);              // olhos seguem o movimento
      for (int y = 0; y < 2; y++) {
        if (lx > 0 && !(l[y] & 1)) l[y] >>= 1;
        if (lx < 0 && !(l[y] & 0x10)) l[y] = (l[y] << 1) & 0x1F;
      }
      if (olharMV > 0.5f && olhosNaLinha1 && l[2] == 0) { l[2] = l[1]; l[1] = l[0]; l[0] = 0; }   // de re: olha para baixo
    }
    const uint8_t* c = MINI_COR[e];
    float k = 1;
    if (e == AMOR) k = 0.55f + 0.45f * fabsf(sinf(t * 3.5f));                 // coracao pulsando
    desenhoLed(l, leds.Color(c[0] * k, c[1] * k, c[2] * k));
    if (e == TRISTE) leds.setPixelColor(idxLed(4, 2 + ((agora / 400) % 3)), leds.Color(120, 220, 255));   // lagrima caindo
    if (e == CANSADO && (agora / 1000) % 7 == 0) { l[3] = 0b01110; l[4] = 0b01010; }   // bocejo
    if (e == SONO && (agora / 600) % 2) leds.setPixelColor(idxLed(4, 0), leds.Color(200, 200, 255));     // z piscando
  }
  else switch (aj.ledModo) {
    case 1: for (int i = 0; i < N_LEDS; i++) leds.setPixelColor(i, corModo()); break;
    case 2: for (int i = 0; i < N_LEDS; i++) leds.setPixelColor(i, leds.Color(255, 255, 255)); break;   // lanterna
    case 3: for (int i = 0; i < N_LEDS; i++) leds.setPixelColor(i, leds.Color(aj.ledR, aj.ledG, aj.ledB)); break;
    case 4: for (int y = 0; y < 5; y++) for (int x = 0; x < 5; x++) leds.setPixelColor(idxLed(x, y), leds.gamma32(leds.ColorHSV((uint16_t)(t * 9000 + (x + y) * 6000)))); break;
    case 5: { float k = 0.15f + 0.85f * (0.5f + 0.5f * sinf(t * 2.2f));
              for (int i = 0; i < N_LEDS; i++) leds.setPixelColor(i, leds.Color(aj.ledR * k, aj.ledG * k, aj.ledB * k));
              break; }
    default: leds.clear();
  }
  leds.show();
}

// ---- bateria: le a tensao no D32 pelo divisor e calcula o nivel ----
uint32_t batUlt = 0, batAbaixoDesde = 0;
float batMv = 0;
void atualizaBateria(uint32_t agora) {
  if (!aj.batLiga || imuNoPinoBateria()) { batPct = -1; batBaixa = batCritica = false; return; }   // D32 com o giroscopio: sem bateria
  if (agora - batUlt < 250) return;
  batUlt = agora;
  float mv = analogReadMilliVolts(PINO_BATERIA);
  batMv = batMv < 1 ? mv : batMv * 0.95f + mv * 0.05f;          // media lenta (os motores derrubam a tensao na hora)
  batV = batMv * aj.batDiv / 1000000.0f;
  float cheia = aj.batCheia / 10.0f, vazia = aj.batVazia / 10.0f;
  int pct = (cheia > vazia) ? (int)lroundf((batV - vazia) / (cheia - vazia) * 100) : 0;
  int antes = batPct;
  batPct = constrain(pct, 0, 100);
  if (batV < 3) { batPct = -1; return; }                         // divisor solto: nao inventa nivel
  bool abaixo = batPct < aj.batFraca;
  if (abaixo) { if (!batAbaixoDesde) batAbaixoDesde = agora; } else batAbaixoDesde = 0;
  if (!batBaixa && abaixo && agora - batAbaixoDesde > 5000) { batBaixa = true; evento("Bateria baixa: %.1f V (%d%%)", batV, batPct); avisa("Bateria baixa: estou cansado"); batMostraAte = agora + 3000; }
  if (batBaixa && batPct > aj.batFraca + 5) batBaixa = false;
  bool crit = batPct <= 3 && batAbaixoDesde && agora - batAbaixoDesde > 5000;
  if (crit && !batCritica) { evento("Bateria acabando: %.1f V", batV); avisa("Bateria acabando: carregue!"); if (modo != MANUAL) paraModo("Bateria acabando: carregue!"); }
  batCritica = crit;
  if (antes < 0 && batPct >= 0) batMostraAte = agora + 3000;     // primeira leitura: mostra o nivel
}

void atualizaRostoELuzes(uint32_t agora) {
  atualizaBateria(agora);
  rodaJokenpo(agora);
  decideEmocao(agora);
  atualizaPisca(agora);
  desenhaRosto(agora);
  refrescaTela(agora);
  atualizaLeds(agora);
}
// ---------------- respostas ----------------
String estado() {
  char b[900];
  int n = snprintf(b, sizeof(b),
    "{\"d\":%.0f,\"db\":%.0f,\"s\":%d,\"m\":%d,\"p\":%d,\"tb\":%d,\"de\":%d,\"dd\":%d,\"dp\":%d,\"dl\":%d,\"ca\":%d,\"an\":%d,"
    "\"cd\":%d,\"bb\":%d,\"rt\":%d,\"sub\":\"%s\",\"a\":\"%s\",\"ct\":%d,\"cf\":%d,\"cl\":%d,\"cp\":%d,\"ci\":%d,\"cn\":%d,\"cd0\":%.0f,"
    "\"cpa\":%d,\"cm\":\"%s\",\"cb\":%d,\"pe\":%d,\"pd\":%d,\"me\":%d,\"md\":%d,\"trim\":%d,\"emo\":%d,\"ep\":%d,\"lm\":%d,\"bv\":%.2f,\"bp\":%d,\"bb2\":%d,\"jk\":%d,\"je\":%d,\"jj\":%d,\"jr\":%d,\"jres\":%d,\"jt\":%d,\"jv\":%d,\"cr\":[",
    dist, distBruta, sensorOk, (int)modo, parado, turboAtivo, ladoE.duty, ladoD.duty, aj.distPara, aj.distLento,
    (int)lroundf(cabAtual), (int)lroundf(antAtual), aj.conducao, aj.modoBebe, retoAte != 0, subTxt, aviso,
    cal.tipo, cal.fase, cal.lado, cal.pct, cal.i, cal.n, cal.d0, cal.partida, cal.msg, aj.calib, partE, partD, mantE, mantD, aj.trim, (int)emoAtual, (int32_t)(millis() - emoPedidaAte) < 0 ? (int)emoPedida : -1, aj.ledModo,
    batV, batPct, batBaixa ? (batCritica ? 2 : 1) : 0, jkEst, jkEsc, jkJog, (jkEst == 2 || jkEst == 3) ? jkRob : 0, jkRes, jkPtsT, jkPtsV);
  for (int k = 0; k < cal.n && n < (int)sizeof(b) - 16; k++) n += snprintf(b + n, sizeof(b) - n, "%s%u", k ? "," : "", cal.giros[k]);
  if (n < (int)sizeof(b) - 4) snprintf(b + n, sizeof(b) - n, "]}");
  return String(b);
}

String cfgJson() {
  String s; s.reserve(1400); s = "{";
  char b[40];
  for (int i = 0; i < N_CAMPOS; i++) { snprintf(b, sizeof(b), "%s\"%s\":%d", i ? "," : "", CAMPOS[i].k, leCampo(CAMPOS[i])); s += b; }
  snprintf(b, sizeof(b), ",\"t360\":%lu}", (unsigned long)tempo360());
  s += b;
  return s;
}

void rotaJoy() {
  nCmd++;
  joyX = clampf(server.arg("x").toInt() / 100.0f, -1, 1);
  joyY = clampf(server.arg("y").toInt() / 100.0f, -1, 1);
  headX = clampf(server.arg("hx").toInt() / 100.0f, -1, 1);
  headY = clampf(server.arg("hy").toInt() / 100.0f, -1, 1);
  turboPedido = server.arg("t") == "1";
  bool mexeu = fabsf(joyX) > 0.2f || fabsf(joyY) > 0.2f;
  if (mexeu || fabsf(headX) > 0.1f || fabsf(headY) > 0.1f) ultAtividade = millis();
  if (mexeu && cal.tipo) calPara("mexeu no joystick");
  if (mexeu && retoAte) retoAte = 0;
  if (mexeu) { imuGiroConfere = 0; sacodeN = 0; }
  if (mexeu && modo != MANUAL) { modo = MANUAL; movPara(); subTxt = ""; evento("Modo: Manual (joystick)"); }
  ultComando = millis();
  server.send(200, "application/json", estado());
}

void rotaEstado() {
  nCmd++;
  if (modo != MANUAL || cal.tipo || retoAte) ultComando = millis();   // pagina aberta = homem-morto nos automaticos e na calibracao
  else { joyX = joyY = 0; headX = headY = 0; turboPedido = false; }
  server.send(200, "application/json", estado());
}

void rotaCal() {
  nCmd++;
  String a = server.arg("a"); int b = server.arg("b").toInt();
  uint32_t agora = millis();
  if (a == "parar") calPara("botao Parar");
  else if (a == "ok") { if (b >= 0 && b < 8) { aj.calib |= (1 << b); marcaMudou(); evento("Calibracao: etapa %d concluida", b + 1); } }
  else if (a == "zera") { aj.calib = 0; forcaFeita = 0; marcaMudou(); }
  else if (parado) avisa("Solte o PARAR antes");
  else if (a == "sentido") { calInicia(1, b == 2 ? 2 : 1, agora); evento("Calibracao: sentido %s", nomeLado(cal.lado)); }
  else if (a == "forca") { calInicia(2, b == 2 ? 2 : 1, agora); evento("Calibracao: forca %s", nomeLado(cal.lado)); }
  else if (a == "vel") { calInicia(3, 0, agora); evento("Calibracao: velocidade"); }
  else if (a == "giro") { if (server.hasArg("piso")) aj.piso = server.arg("piso").toInt() ? 1 : 0; calInicia(4, 0, agora); evento("Calibracao: giro 360 (%s)", aj.piso ? "tapete" : "piso"); }
  else if (a == "girou" && cal.tipo == 2 && cal.fase == 1) { cal.partida = cal.pct; cal.fase = 2; cal.passo = cal.t0 = agora; cal.ref = distBruta; evento("Calibracao: andou (toque) com %d%%", cal.pct); }
  else if (a == "parou" && cal.tipo == 2 && cal.fase == 2) calForcaFim(cal.pct);
  server.send(200, "application/json", estado());
}

void rotaSet() {
  String k = server.arg("k"); int v = server.arg("v").toInt();
  for (int i = 0; i < N_CAMPOS; i++) {
    if (k != CAMPOS[i].k) continue;
    if (k == "pwmFreq") {
      for (uint16_t f : FREQS) if (f == v) { aj.pwmFreq = f; aplicaFreq(); evento("PWM em %d Hz", f); }
    } else gravaCampo(CAMPOS[i], v);
    if (k.startsWith("cab") && k != "cabVel") cabAlvo = leCampo(CAMPOS[i]);   // mostra a posicao marcada
    if (k.startsWith("ant")) antAlvo = leCampo(CAMPOS[i]);
    break;
  }
  if (aj.distLento < aj.distPara + 10) aj.distLento = aj.distPara + 10;
  marcaMudou();   // salva sozinho 1,5 s depois da ultima mudanca
  server.send(200, "application/json", cfgJson());
}

void rotaReto() {   // anda reto alguns segundos para ajustar o ajuste fino
  nCmd++;
  if (parado) { avisa("Solte o PARAR antes"); server.send(200, "application/json", estado()); return; }
  if (cal.tipo) calPara("andar reto");
  modo = MANUAL; movPara(); joyX = joyY = 0;
  int sgs = constrain(server.arg("s").toInt(), 2, 6);
  retoAte = millis() + sgs * 1000UL; ultComando = millis();
  evento("Andar reto %d s (ajuste fino %d%%)", sgs, aj.trim);
  server.send(200, "application/json", estado());
}

void rotaServo(bool cabeca) {   // g = graus direto (calibracao); v = 0..100 entre os limites
  nCmd++;
  float* alvo = cabeca ? &cabAlvo : &antAlvo;
  uint8_t a = cabeca ? aj.cabBaixo : aj.antEsq, z = cabeca ? aj.cabCima : aj.antDir;
  if (server.hasArg("g")) *alvo = constrain(server.arg("g").toInt(), 0, 180);
  else *alvo = a + (z - a) * constrain(server.arg("v").toInt(), 0, 100) / 100.0f;
  server.send(200, "application/json", estado());
}

void rotaRel() {
  String s; s.reserve(4200);
  char b[220];
  snprintf(b, sizeof(b), "{\"up\":%lu,\"rr\":\"%s\",\"boots\":%lu,\"brown\":%lu,\"and\":%lu,\"obst\":%lu,\"morto\":%lu,\"sens\":%lu,\"turbo\":%lu,\"kick\":%lu,",
           (unsigned long)millis(), resetTxt, (unsigned long)nBoots, (unsigned long)nBrown, (unsigned long)tAndando, (unsigned long)nObst,
           (unsigned long)nMorto, (unsigned long)nSensor, (unsigned long)nTurbo, (unsigned long)nKicks);
  s += b;
  snprintf(b, sizeof(b), "\"dmin\":%.0f,\"loop\":%lu,\"heap\":%lu,\"cmd\":%lu,\"leit\":%lu,\"tm\":[", distMin, (unsigned long)loopMax,
           (unsigned long)ESP.getFreeHeap(), (unsigned long)nCmd, (unsigned long)nLeituras);
  s += b;
  for (int i = 0; i < N_MODOS; i++) { s += String((unsigned long)tModo[i]); if (i < N_MODOS - 1) s += ","; }
  s += "],\"ev\":[";
  for (int n = 0; n < nEv; n++) {   // do mais novo para o mais velho
    int i = (iEv - 1 - n + N_EV) % N_EV;
    snprintf(b, sizeof(b), "%s[%lu,\"%s\"]", n ? "," : "", (unsigned long)evs[i].t, evs[i].txt);
    s += b;
  }
  s += "]}";
  server.send(200, "application/json", s);
}

void rotaZera() {
  nObst = nMorto = nSensor = nTurbo = nKicks = nCmd = tAndando = loopMax = 0;
  for (int i = 0; i < N_MODOS; i++) tModo[i] = 0;
  distMin = 400; nEv = iEv = 0;
  evento("Contadores zerados");
  server.send(200, "text/plain", "ok");
}

// ---------------- setup / loop ----------------
// ============================================================================ controle de PS3
// Os botoes que sao do celular (falar, foto, buzina...) viram eventos que o app le na rota /rs.
char padEv[48] = ""; uint16_t padSeq = 0;
void padEvento(const char* e);
void padLuzes();
// muda a velocidade do usuario (20..100 %), salva na placa e avisa o app e as luzes do controle
void mudaVel(int v) {
  padVel = constrain(v, 20, 100);
  Preferences p; p.begin("ps3", false); p.putUChar("vel", padVel); p.end();
#if USA_PS3
  padLuzes();
#endif
  evento("Velocidade %d%%", padVel);
  char e[16]; snprintf(e, sizeof(e), "vel:%d", padVel); padEvento(e);
}
void padEvento(const char* e) {
  padSeq++;
  size_t n = strlen(padEv);
  if (n + strlen(e) + 2 >= sizeof(padEv)) { padEv[0] = 0; n = 0; }
  if (n) strcat(padEv, ",");
  strcat(padEv, e);
}
#if USA_PS3
// ---- controle de PS3 pelo ESP32-CAM: ele recebe o controle por Bluetooth e manda tudo por um fio serial.
// Sem o ESP32-CAM (ou com o fio solto) nada acontece: so quadros com cabecalho e soma certos valem,
// e se os quadros pararem por 0,4 s o controle conta como desligado e os motores do controle param.
HardwareSerial Ponte(2);
int8_t padLX = 0, padLY = 0, padRX = 0, padRY = 0;
uint8_t padL2 = 0, padR2 = 0;
uint32_t padBotoes = 0, padSegura = 0;     // botoes que acabaram de ser apertados / que estao apertados
float padSacode = 0;                       // energia do sacolejo (acelerometro do controle)
int16_t padAx = 0, padAy = 0, padAz = 0;
bool padLigado = false; uint32_t padUlt = 0;
bool ponteViva = false, padNoCam = false; uint32_t ponteUlt = 0, ponteQuadros = 0, ponteErros = 0, ponteBytes = 0;
void ponteManda(const char* t) { if (ponteViva) { Ponte.print(t); Serial.printf("[PS3] mandei para o CAM: %s", t); } }
void padLuzes() { int n = padVel >= 90 ? 4 : padVel >= 70 ? 3 : padVel >= 50 ? 2 : 1; char b[8]; snprintf(b, sizeof(b), "P%d\n", n); ponteManda(b); }
void padVibra(int forca, int ms) { char b[20]; snprintf(b, sizeof(b), "V%d,%d\n", forca, ms); ponteManda(b); }
enum { B_X, B_O, B_QUAD, B_TRI, B_L1, B_R1, B_ESQ, B_DIR, B_CIMA, B_BAIXO, B_START, B_SELECT, B_PS, B_L3, B_R3, B_L2, B_R2 };
static const char* const NOME_BOTAO[] = {"X", "BOLA", "QUADRADO", "TRIANGULO", "L1", "R1", "ESQUERDA", "DIREITA", "CIMA", "BAIXO", "START", "SELECT", "PS", "L3", "R3", "L2", "R2"};
// quadro (20 bytes): A5 5A | estado | lx ly rx ry | l2 r2 | botoes (4) | ax ay az (2 cada) | soma
const int PONTE_TAM = 20;
void ponteQuadro(const uint8_t* q, uint32_t agora) {
  if (!ponteViva) { ponteViva = true; evento("ESP32-CAM do controle encontrado"); }
  ponteUlt = agora; ponteQuadros++;
  padNoCam = q[2] & 1;
  padLX = (int8_t)q[3]; padLY = (int8_t)q[4]; padRX = (int8_t)q[5]; padRY = (int8_t)q[6];
  padL2 = q[7]; padR2 = q[8];
  uint32_t seg = (uint32_t)q[9] | ((uint32_t)q[10] << 8) | ((uint32_t)q[11] << 16) | ((uint32_t)q[12] << 24);
  int16_t ax = (int16_t)(q[13] | (q[14] << 8)), ay = (int16_t)(q[15] | (q[16] << 8)), az = (int16_t)(q[17] | (q[18] << 8));
  if (!padNoCam) seg = 0;
  uint32_t novos = seg & ~padSegura;
  padBotoes |= novos; padSegura = seg;
  // mostra no Monitor Serial o que chegou do ESP32-CAM
  if (novos) { Serial.print("[PS3] recebi do CAM: apertou"); for (int i = 0; i < 17; i++) if ((novos >> i) & 1) { Serial.print(' '); Serial.print(NOME_BOTAO[i]); } Serial.println(); }
  static int8_t uLX = 0, uLY = 0, uRX = 0, uRY = 0; static uint32_t uAn = 0;
  if (agora - uAn > 250 && (abs(padLX - uLX) > 12 || abs(padLY - uLY) > 12 || abs(padRX - uRX) > 12 || abs(padRY - uRY) > 12)) {
    uAn = agora; uLX = padLX; uLY = padLY; uRX = padRX; uRY = padRY;
    Serial.printf("[PS3] recebi do CAM: analogico ESQ x=%d y=%d | DIR x=%d y=%d\n", padLX, padLY, padRX, padRY);
  }
  float da = abs(ax - padAx) + abs(ay - padAy) + abs(az - padAz);
  if (padAx || padAy || padAz) padSacode = padSacode * 0.92f + min(da, 400.0f);
  padAx = ax; padAy = ay; padAz = az;
}
void cuidaPonte(uint32_t agora) {
  static uint8_t q[PONTE_TAM]; static uint8_t n = 0;
  int lidos = 0;
  while (Ponte.available() && lidos++ < 400) {
    uint8_t c = Ponte.read(); ponteBytes++;
    if (n == 0) {
      if (c == 0xA5) { q[n++] = c; continue; }
      static char lin[40]; static uint8_t ln = 0;       // linhas de texto do CAM: "#MAC xx:xx:xx:xx:xx:xx"
      if (c == '\n') { lin[ln] = 0; if (ln == 22 && !strncmp(lin, "#MAC ", 5)) ps3Mac = String(lin + 5); ln = 0; }
      else if (c >= 32 && c < 127 && ln < sizeof(lin) - 1) lin[ln++] = c; else ln = 0;
      continue;
    }
    if (n == 1) { if (c == 0x5A) q[n++] = c; else n = (c == 0xA5) ? 1 : 0; continue; }
    q[n++] = c;
    if (n == PONTE_TAM) {
      n = 0;
      uint8_t soma = 0x33; for (int i = 2; i < PONTE_TAM - 1; i++) soma += q[i];
      if (soma == q[PONTE_TAM - 1]) ponteQuadro(q, agora); else ponteErros++;
    }
  }
  static uint32_t ultAviso = 0;
  if (agora - ultAviso > 10000) {
    ultAviso = agora;
    if (!ponteViva) Serial.printf("[PS3] ESP32-CAM NAO encontrado: %lu bytes recebidos no pino %d, %lu quadros certos, %lu com erro. %s\n",
                                  (unsigned long)ponteBytes, PINO_PONTE_RX, (unsigned long)ponteQuadros, (unsigned long)ponteErros,
                                  ponteBytes == 0 ? "Nao chega nada: confira IO14 do CAM -> pino 16 e GND com GND" : "Chega algo mas com erro: confira GND e se o CAM tem o programa receptor");
    else Serial.printf("[PS3] ESP32-CAM ok (%lu quadros), controle %s\n", (unsigned long)ponteQuadros, padNoCam ? "CONECTADO" : "nao conectado no CAM");
  }
  if (ponteViva && agora - ponteUlt > 400) {
    ponteViva = false; padNoCam = false; padSegura = 0; padBotoes = 0;
    padLX = padLY = padRX = padRY = 0; padSacode = 0;
    evento("ESP32-CAM do controle sumiu (fio ou alimentacao?)");
  }
}
void aoConectarPs3() { padLigado = true; padLuzes(); evento("Controle PS3 conectado"); padEvento("conectou"); }
float zonaMorta(int v) { float f = v / 128.0f; if (fabsf(f) < 0.12f) return 0; return clampf((f - (f > 0 ? 0.12f : -0.12f)) / 0.88f, -1, 1); }
void cuidaPs3(uint32_t agora) {
  cuidaPonte(agora);
  bool lig = ponteViva && padNoCam;
  if (lig && !padLigado) aoConectarPs3();
  if (padLigado && !lig) { padLigado = false; evento("Controle PS3 desconectado"); padEvento("desconectou"); joyX = joyY = headY = 0; turboPedido = false; }
  if (!lig) return;
  if (modo != MANUAL) ultComando = agora;     // controle ligado = alguem cuidando: os modos automaticos continuam
  // analogicos: so mandam quando estao fora do centro (ai o celular/app tambem pode dirigir)
  float x = zonaMorta(padRX), y = -zonaMorta(padRY), hy = -zonaMorta(padLY);   // direito anda, esquerdo mexe a cabeca
  // ---- reacoes: tonto (sacudir o controle / girar sem parar) e bravo (vai e volta)
  static uint32_t giraDesde = 0, pausaAte = 0, ultReacao = 0, sacodeDesde = 0;
  static uint32_t trocas[6] = {0}; static uint8_t ti = 0; static int8_t ultSinal = 0;
  if (padSacode > 900) { if (!sacodeDesde) sacodeDesde = agora; } else sacodeDesde = 0;
  bool girando = fabsf(x) > 0.6f && fabsf(y) < 0.35f;
  if (girando) { if (!giraDesde) giraDesde = agora; } else giraDesde = 0;
  int8_t sinal = y > 0.5f ? 1 : y < -0.5f ? -1 : 0;
  if (sinal && sinal != ultSinal) { if (ultSinal) { trocas[ti] = agora; ti = (ti + 1) % 6; } ultSinal = sinal; }
  int nTrocas = 0; for (uint32_t t : trocas) if (t && agora - t < 2000) nTrocas++;
  if (agora - ultReacao > 6000) {
    const char* r = nullptr;
    if ((sacodeDesde && agora - sacodeDesde > 600) || (giraDesde && agora - giraDesde > 3000)) r = "tonto";
    else if (nTrocas >= 4) r = "bravo";
    if (r) {
      ultReacao = agora; pausaAte = agora + (r[0] == 't' ? 2500 : 3000);
      giraDesde = 0; sacodeDesde = 0; memset(trocas, 0, sizeof(trocas)); padSacode = 0;
      emoPedida = r[0] == 't' ? ASSUSTADO : BRAVO; emoPedidaAte = agora + 3000;
      joyX = joyY = 0; movPara();
      padEvento(r); evento("Controle: ficou %s", r);
      padVibra(r[0] == 't' ? 60 : 100, 600);
    }
  }
  if ((int32_t)(agora - pausaAte) < 0) { x = y = 0; }                 // tonto/bravo: ignora a direcao um pouquinho
  if (aj.modoBebe && y > 0 && sensorOk && dist < 50) y = 0;           // modo bebe: nao avanca perto de ninguem
  bool usando = x != 0 || y != 0 || hy != 0;
  if (usando) {
    float f = 1.0f;                        // a velocidade escolhida e aplicada no movimento (vale para todos)
    if (modo != MANUAL && (fabsf(x) > 0.2f || fabsf(y) > 0.2f)) { modo = MANUAL; movPara(); subTxt = ""; evento("Modo: Manual (controle)"); }
    joyX = x * f; joyY = y * f; headY = hy; headX = 0;
    turboPedido = false;
    ultComando = agora; ultAtividade = agora; padUlt = agora;
  } else if (agora - padUlt < 300) { joyX = joyY = headY = 0; turboPedido = false; ultComando = agora; }
  uint32_t b = padBotoes; padBotoes = 0;
  if (!b) return;
  nCmd++; ultAtividade = agora; ultComando = agora;
  auto tem = [&](int k) { return (b >> k) & 1; };
  if (tem(B_O)) { jkEst = 0; if (cal.tipo) calPara("controle"); if (modo != MANUAL) paraModo("Controle: para"); movPara(); joyX = joyY = 0; evento("Controle: PARA"); }
  // L2: parada imediata (cancela modo, manobra, calibracao e joystick) e avisa o app (que cancela o que ele estava fazendo)
  if (tem(B_L2)) { jkEst = 0; if (cal.tipo) calPara("controle L2"); if (modo != MANUAL) paraModo("Controle: L2"); movPara(); paraJa(); joyX = joyY = 0; headX = headY = 0; evento("Controle: L2 PARA"); padEvento("parar"); }
  // L1: so pede para o app ouvir (para o que estiver fazendo e comeca a ouvir)
  if (tem(B_L1)) { evento("Controle: L1 ouvir"); padEvento("ouvir"); }
  // velocidade (R1 mais, R2 menos): vale para o controle e para os movimentos do app; fica salva
  if (tem(B_R1) || tem(B_R2)) mudaVel((int)padVel + (tem(B_R1) ? 10 : -10));
  // setas para os lados: nota para o que o amiguinho acabou de fazer (o app aprende)
  if (tem(B_ESQ)) { evento("Controle: reprovou"); padEvento("reprova"); }
  if (tem(B_DIR)) { evento("Controle: aprovou"); padEvento("aprova"); }
  if (parado) { if (b & ~((1u << B_O) | (1u << B_L1) | (1u << B_R1) | (1u << B_L2) | (1u << B_R2) | (1u << B_ESQ) | (1u << B_DIR))) avisa("Solte o PARAR antes"); }
  else {
    if (tem(B_CIMA)) iniciaManobra(4);      // dancinha
    if (tem(B_BAIXO)) iniciaManobra(3);     // zigue-zague
    if (tem(B_L3)) iniciaManobra(2);        // giro 360
    if (tem(B_START)) {
      static const Modo CICLO[] = {EXPLORAR, BRINCAR, SIGA, FUJA, RADAR, MANUAL};
      static uint8_t i = 0;
      Modo m = CICLO[i++ % 6];
      if (m == MANUAL) paraModo("Controle: manual"); else entraModo(m);
      char e[24]; snprintf(e, sizeof(e), "modo:%d", (int)m); padEvento(e);
    }
    if (tem(B_SELECT) && !jkEst) jokenpoInicia(0);
  }
  if (tem(B_R3)) centralizaServos();
  if (tem(B_X)) padEvento("falar");
  if (tem(B_QUAD)) padEvento("bebe");
  if (tem(B_TRI)) padEvento("buzina");
  if (tem(B_PS)) padEvento("segue");
}
#endif

// ============================================================================ Wi-Fi de casa
// A rede "Tanque" fica sempre ligada. Se houver uma rede de casa guardada, o tanque tambem entra nela.
String wifiSsid, wifiSenha;
bool wifiTentando = false, wifiAvisou = false;
uint32_t wifiDesde = 0, wifiProxima = 0;
uint8_t wifiFalhas = 0;

void wifiCarrega() { Preferences p; p.begin("wifi", true); wifiSsid = p.getString("s", ""); wifiSenha = p.getString("p", ""); p.end(); }
void wifiGuarda() { Preferences p; p.begin("wifi", false); p.putString("s", wifiSsid); p.putString("p", wifiSenha); p.end(); }

void wifiConecta() {
  WiFi.disconnect(false, false);
  wifiAvisou = false;
  if (!wifiSsid.length()) { wifiTentando = false; return; }
  WiFi.begin(wifiSsid.c_str(), wifiSenha.c_str());
  wifiTentando = true; wifiDesde = millis();
  evento("Wi-Fi: conectando em %s", wifiSsid.c_str());
}

void wifiCuida(uint32_t agora) {
  static uint32_t ult = 0;
  if (agora - ult < 500) return;
  ult = agora;
  bool ok = WiFi.status() == WL_CONNECTED;
  if (ok) {
    wifiFalhas = 0; wifiTentando = false;
    if (!wifiAvisou) { wifiAvisou = true; evento("Wi-Fi ok: %s  IP %s", wifiSsid.c_str(), WiFi.localIP().toString().c_str());
      Serial.printf("[TANQUE] na rede de casa: http://%s  (ou http://tanque.local)\n", WiFi.localIP().toString().c_str()); }
    return;
  }
  if (wifiAvisou) { wifiAvisou = false; evento("Wi-Fi: caiu a rede de casa"); wifiProxima = agora + 5000; }
  if (!wifiSsid.length()) return;
  // procurando o roteador o radio troca de canal e derruba quem esta na rede "Tanque":
  // desiste depois de 20 s e so tenta de novo quando ninguem estiver na rede "Tanque"
  if (wifiTentando && agora - wifiDesde > 20000) {
    wifiTentando = false; WiFi.disconnect(false, false);
    wifiFalhas = wifiFalhas < 10 ? wifiFalhas + 1 : 10;
    wifiProxima = agora + (wifiFalhas < 3 ? 15000UL : 60000UL);
    evento("Wi-Fi: nao achei %s (tento de novo)", wifiSsid.c_str());
  }
  if (!wifiTentando && (int32_t)(agora - wifiProxima) >= 0 && WiFi.softAPgetStationNum() == 0) wifiConecta();
}

String jsonTxt(const String& t) {
  String o; o.reserve(t.length() + 2);
  for (unsigned i = 0; i < t.length(); i++) { char c = t[i]; if (c == '"' || c == '\\') { o += '\\'; o += c; } else if ((uint8_t)c >= 32) o += c; }
  return o;
}

String wifiEstado() {
  bool ok = WiFi.status() == WL_CONNECTED;
  String j = "{\"fw\":\""; j += VERSAO_FW;
  j += "\",\"ap\":\"" + WiFi.softAPIP().toString() + "\",\"apNome\":\"" + String(WIFI_NOME);
  j += "\",\"salvo\":\"" + jsonTxt(wifiSsid) + "\",\"ok\":" + String(ok ? 1 : 0);
  j += ",\"tentando\":" + String(wifiTentando ? 1 : 0);
  j += ",\"ip\":\"" + (ok ? WiFi.localIP().toString() : String("")) + "\",\"rssi\":" + String(ok ? WiFi.RSSI() : 0);
  j += ",\"mac\":\"" + WiFi.macAddress() + "\"}";
  return j;
}

void rotaWifiScan() {
  int n = WiFi.scanComplete();
  if (n == WIFI_SCAN_FAILED || server.hasArg("nova")) { if (n >= 0) WiFi.scanDelete(); WiFi.scanNetworks(true); server.send(200, "application/json", "{\"busca\":1}"); return; }
  if (n == WIFI_SCAN_RUNNING) { server.send(200, "application/json", "{\"busca\":1}"); return; }
  String j = "{\"redes\":[";
  int k = 0;
  for (int i = 0; i < n && k < 25; i++) {
    String s = WiFi.SSID(i);
    if (!s.length()) continue;
    bool repetida = false;
    for (int a = 0; a < i; a++) if (WiFi.SSID(a) == s) { repetida = true; break; }
    if (repetida) continue;
    if (k++) j += ",";
    j += "{\"s\":\"" + jsonTxt(s) + "\",\"r\":" + String(WiFi.RSSI(i)) + ",\"a\":" + String(WiFi.encryptionType(i) == WIFI_AUTH_OPEN ? 0 : 1) + "}";
  }
  j += "]}";
  WiFi.scanDelete();
  server.send(200, "application/json", j);
}

void rotaWifiSet() {
  if (!server.hasArg("s")) { server.send(400, "application/json", "{\"erro\":\"falta a rede\"}"); return; }
  wifiSsid = server.arg("s"); wifiSenha = server.arg("p");
  wifiSsid.trim();
  wifiGuarda(); wifiFalhas = 0;
  server.send(200, "application/json", "{\"ok\":1}");
  delay(50);
  wifiConecta();                    // tenta ja, mesmo com o celular na rede "Tanque"
}

void cuidaAcha() {
  int n = udpAcha.parsePacket();
  if (n <= 0) return;
  char b[32]; int k = udpAcha.read(b, sizeof(b) - 1); b[k > 0 ? k : 0] = 0;
  if (strncmp(b, "TANQUE?", 7) != 0) return;
  IPAddress de = udpAcha.remoteIP(), ap = WiFi.softAPIP();
  bool pelaRedeTanque = de[0] == ap[0] && de[1] == ap[1] && de[2] == ap[2];
  String j = "{\"tanque\":\""; j += VERSAO_FW; j += "\",\"ip\":\"";
  j += pelaRedeTanque || WiFi.status() != WL_CONNECTED ? ap.toString() : WiFi.localIP().toString();
  j += "\",\"casa\":\"" + (WiFi.status() == WL_CONNECTED ? WiFi.localIP().toString() : String("")) + "\"}";
  udpAcha.beginPacket(de, udpAcha.remotePort());
  udpAcha.print(j);
  udpAcha.endPacket();
}

const char PAGINA_WIFI[] PROGMEM = R"HTML(<!doctype html><html lang="pt-br"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Wi-Fi do tanque</title>
<style>body{font-family:system-ui,sans-serif;background:#0b1220;color:#e5edf7;margin:0;padding:16px;max-width:520px}
h1{font-size:20px}.c{background:#152238;border-radius:12px;padding:12px;margin:10px 0}button,input{font-size:16px;border-radius:10px;border:0;padding:12px;width:100%;box-sizing:border-box;margin-top:8px}
button{background:#38bdf8;color:#04121f;font-weight:600}button.s{background:#24344f;color:#e5edf7}.r{display:flex;justify-content:space-between;padding:10px;border-radius:8px;background:#1c2c47;margin-top:6px}
.r.sel{outline:2px solid #38bdf8}small{opacity:.7}</style></head><body>
<h1>Wi-Fi de casa</h1><div class="c" id="st">...</div>
<div class="c"><button class="s" onclick="busca()">Procurar redes</button><div id="lista"></div>
<input id="s" placeholder="Nome da rede"><input id="p" type="password" placeholder="Senha"><button onclick="salva()">Conectar o tanque nesta rede</button>
<button class="s" onclick="if(confirm('Esquecer a rede de casa?'))fetch('/wifi/set?s=&p=').then(est)">Esquecer rede de casa</button></div>
<h1>Controle de PS3</h1><div class="c"><div id="ps">...</div><button class="s" id="psB" onclick="psTroca()">...</button>
<small>O controle chega pelo ESP32-CAM (fio no pino 16). Sem ele o tanque funciona normal.</small></div>
<p><small>A rede "Tanque" continua ligada. Depois de conectar, volte o celular para o Wi-Fi de casa: o app acha o tanque sozinho.</small></p>
<button class="s" onclick="location.href='/'">Voltar</button>
<script>const $=i=>document.getElementById(i);
function est(){fetch('/wifi/st').then(r=>r.json()).then(j=>{$('st').innerHTML=j.ok?'Conectado em <b>'+j.salvo+'</b><br>IP: <b>'+j.ip+'</b> (sinal '+j.rssi+' dBm)':(j.salvo?(j.tentando?'Conectando em <b>'+j.salvo+'</b>...':'Sem conexão com <b>'+j.salvo+'</b>'):'Nenhuma rede de casa guardada')})}
function busca(){$('lista').textContent='Procurando...';fetch('/wifi/scan?nova=1').then(()=>setTimeout(pega,2500))}
function pega(){fetch('/wifi/scan').then(r=>r.json()).then(j=>{if(j.busca)return setTimeout(pega,1000);$('lista').innerHTML='';j.redes.sort((a,b)=>b.r-a.r).forEach(n=>{const d=document.createElement('div');d.className='r';d.innerHTML='<span></span><small>'+(n.a?'🔒 ':'')+n.r+' dBm</small>';d.firstChild.textContent=n.s;d.onclick=()=>{$('s').value=n.s;document.querySelectorAll('.r').forEach(x=>x.classList.remove('sel'));d.classList.add('sel');$('p').focus()};$('lista').appendChild(d)})})}
function salva(){const s=$('s').value.trim();if(!s)return alert('Escolha a rede');fetch('/wifi/set?s='+encodeURIComponent(s)+'&p='+encodeURIComponent($('p').value)).then(()=>{$('st').textContent='Conectando...';setTimeout(est,6000)})}
function psVe(){fetch('/ps3').then(r=>r.json()).then(j=>{$('ps').innerHTML=!j.cam?'ESP32-CAM <b>não encontrado</b>':(j.ligado?'Controle <b>conectado</b>':'ESP32-CAM ok, aperte o PS do controle');$('psB').style.display='none'}).catch(()=>{$('ps').textContent='Este tanque não tem controle de PS3';$('psB').style.display='none'})}
est();psVe();setInterval(()=>{est();psVe()},4000)</script></body></html>)HTML";

void setup() {
  // motores parados antes de qualquer coisa
  pinMode(PINO_IN1, OUTPUT); pinMode(PINO_IN2, OUTPUT); pinMode(PINO_IN3, OUTPUT); pinMode(PINO_IN4, OUTPUT);
  digitalWrite(PINO_IN1, LOW); digitalWrite(PINO_IN2, LOW); digitalWrite(PINO_IN3, LOW); digitalWrite(PINO_IN4, LOW);
  pinMode(PINO_TRIG, OUTPUT); digitalWrite(PINO_TRIG, LOW);
  pinMode(PINO_ECHO, INPUT);

  Serial.begin(115200);
  delay(200);
  carregaAjustes();

  esp_reset_reason_t rr = esp_reset_reason();
  resetTxt = motivoReset(rr);
  nBoots++; if (rr == ESP_RST_BROWNOUT) nBrown++;
  mem.begin("tanque", false); mem.putUInt("boots", nBoots); mem.putUInt("brown", nBrown); mem.end();

  pwmInicia(PINO_IN1, 0, aj.pwmFreq, 12); pwmInicia(PINO_IN2, 1, aj.pwmFreq, 12);
  pwmInicia(PINO_IN3, 2, aj.pwmFreq, 12); pwmInicia(PINO_IN4, 3, aj.pwmFreq, 12);
  paraJa();
  pwmInicia(PINO_CABECA, CH_CABECA, 50, 14);
  pinMode(PINO_BATERIA, INPUT);
  analogSetPinAttenuation(PINO_BATERIA, ADC_11db);   // ate ~3,1 V no pino (16,8 V / 5,5 = 3,05 V)
  cabAtual = cabAlvo = aj.cabCentro;     // ao ligar cabeca e antena vao para o centro
  antAtual = antAlvo = aj.antCentro;
  atualizaServos(0);
  attachInterrupt(digitalPinToInterrupt(PINO_ECHO), isrEco, CHANGE);
  randomSeed(esp_random());
  memset(&cal, 0, sizeof(cal));
  leds.begin(); leds.setBrightness(aj.ledBrilho * 255 / 100); leds.clear(); leds.show();
  iniciaTela();
  if (USA_TELA && !aj.telaLiga) { tft.fillScreen(ST77XX_BLACK); digitalWrite(PINO_TFT_BLK, LOW); telaAcesa = false; }
  ultAtividade = millis();

  evento("Ligou (v5). Motivo: %s", resetTxt);
  sonCarrega();
  imuCarrega(); if (imuLiga) imuInicia();
  { Preferences p; p.begin("ps3", true); padVel = constrain((int)p.getUChar("vel", padVel), 20, 100); p.end(); }
  if (rr == ESP_RST_BROWNOUT) evento("ATENCAO: reiniciou por queda de tensao");

#if USA_PS3
  { Preferences p; p.begin("ps3", false); p.remove("mac"); p.remove("liga"); p.end(); }
  Ponte.setRxBufferSize(512);
  Ponte.begin(115200, SERIAL_8N1, PINO_PONTE_RX, PINO_PONTE_TX);
  gpio_pullup_en((gpio_num_t)PINO_PONTE_RX);   // fio solto fica em 1 (parado), nao gera lixo (pinMode aqui desligaria a serial)
  Serial.printf("[TANQUE] controle de PS3 pelo ESP32-CAM: fio do TX do CAM no pino %d (o tanque funciona normal sem ele)\n", PINO_PONTE_RX);
#endif
  WiFi.mode(WIFI_AP_STA);             // rede "Tanque" sempre + rede de casa (se tiver)
  WiFi.setHostname("tanque");
  WiFi.softAP(WIFI_NOME, WIFI_SENHA);
  WiFi.setSleep(false);
  WiFi.setAutoReconnect(true);
  wifiCarrega();
  if (wifiSsid.length()) wifiConecta();
  if (MDNS.begin("tanque")) MDNS.addService("http", "tcp", 80);
  udpAcha.begin(PORTA_ACHA);
#if USA_PS3
  server.on("/ps3", []() {    // estado do controle de PS3 (que chega pelo ESP32-CAM); ?mac= troca o endereco do CAM
    if (server.hasArg("mac")) {
      String m = server.arg("mac"); m.trim(); m.toLowerCase();
      bool ok = m.length() == 17;
      for (int i = 0; i < 17 && ok; i++) ok = (i % 3 == 2) ? m[i] == ':' : isxdigit((unsigned char)m[i]);
      if (!ok) { server.send(400, "application/json", "{\"erro\":\"endereco invalido\"}"); return; }
      if (!ponteViva) { server.send(503, "application/json", "{\"erro\":\"ESP32-CAM nao encontrado\"}"); return; }
      Ponte.print("M" + m + "\n");    // o CAM grava e reinicia
      Serial.println("[PS3] mandei para o CAM: novo endereco " + m);
      evento("Controle: novo endereco do ESP32-CAM %s", m.c_str());
      server.send(200, "application/json", "{\"ok\":1,\"reinicia\":1}"); return;
    }
    String j = "{\"ativo\":1,\"cam\":" + String(ponteViva ? 1 : 0) + ",\"ligado\":" + String(padLigado ? 1 : 0) + ",\"mac\":\"" + ps3Mac + "\",\"quadros\":" + String(ponteQuadros) + ",\"erros\":" + String(ponteErros) + "}";
    server.send(200, "application/json", j);
  });
#endif
  server.on("/wifi", []() { server.send_P(200, "text/html", PAGINA_WIFI); });
  server.on("/wifi/st", []() { server.send(200, "application/json", wifiEstado()); });
  server.on("/wifi/scan", rotaWifiScan);
  server.on("/wifi/set", rotaWifiSet);
  server.on("/", []() { server.send_P(200, "text/html", PAGINA); });
  server.on("/j", rotaJoy);
  server.on("/st", rotaEstado);
  server.on("/m", []() { nCmd++; Modo m = (Modo)constrain(server.arg("v").toInt(), 0, (int)MANOBRA - 1); if (!parado) entraModo(m); else avisa("Solte o PARAR antes"); ultComando = millis(); server.send(200, "application/json", estado()); });
  server.on("/man", []() { nCmd++; if (!parado) iniciaManobra(constrain(server.arg("v").toInt(), 0, 4)); else avisa("Solte o PARAR antes"); ultComando = millis(); server.send(200, "application/json", estado()); });
  server.on("/p", []() {
    nCmd++; parado = server.arg("v") == "1";
    if (parado) { jkEst = 0; if (cal.tipo) calPara("botao PARAR"); modo = MANUAL; subTxt = ""; retoAte = 0; movPara(); paraJa(); evento("Botao PARAR"); } else evento("PARAR liberado");
    server.send(200, "application/json", estado());
  });
  server.on("/cen", []() { centralizaServos(); server.send(200, "application/json", estado()); });
  server.on("/cal", rotaCal);
  server.on("/emo", []() {   // v = 0..7 escolhe a expressao por 10 s; -1 = automatico
    int v = server.arg("v").toInt(); ultAtividade = millis();
    if (v < 0 || v >= N_EMOCOES) emoPedidaAte = millis(); else { emoPedida = (Emocao)v; emoPedidaAte = millis() + 10000; }
    server.send(200, "application/json", estado());
  });
  server.on("/rosto", []() { server.send_P(200, "text/html", PAGINA_ROSTO); });
  server.on("/vel", []() {   // velocidade do usuario: v = 20..100 ou d = +10/-10; sem argumento so le
    if (server.hasArg("v")) mudaVel(server.arg("v").toInt());
    else if (server.hasArg("d")) mudaVel((int)padVel + server.arg("d").toInt());
    char b[64]; snprintf(b, sizeof(b), "{\"vel\":%d,\"cms\":%.0f,\"cal\":%d}", padVel, cmPorSeg(padVel * teto()), (aj.calib & 4) ? 1 : 0); server.send(200, "application/json", b);
  });
  server.on("/sacode", []() {   // sacudida de cachorrinho: n = meias-sacudidas (2..16), f = forca % (40..100), ms = cada lado (50..200)
    nCmd++; ultComando = millis();
    if (parado) avisa("Solte o PARAR antes");
    else { if (modo != MANUAL) paraModo("sacudida"); sacode(constrain(server.hasArg("n") ? server.arg("n").toInt() : 8, 2, 16), constrain(server.hasArg("f") ? server.arg("f").toInt() : 75, 40, 100), constrain(server.hasArg("ms") ? server.arg("ms").toInt() : 85, 50, 200)); movVivoAte = millis() + sacodeN * (sacodeMs + 40) + 2000; }
    server.send(200, "application/json", "{\"ok\":1}");
  });
  server.on("/sonar", []() {   // calibracao do sensor de distancia: esc (milesimos) e off (cm)
    if (server.hasArg("esc")) sonEsc = constrain(server.arg("esc").toInt(), 700, 1400) / 1000.0f;
    if (server.hasArg("off")) sonOff = constrain(server.arg("off").toInt(), -30, 30);
    if (server.hasArg("esc") || server.hasArg("off")) { sonGuarda(); evento("Sensor de distancia: escala %.3f, ajuste %.0f cm", sonEsc, sonOff); }
    char b[96]; snprintf(b, sizeof(b), "{\"esc\":%.3f,\"off\":%.0f,\"d\":%.1f,\"db\":%.1f,\"s\":%d}", sonEsc, sonOff, dist, distBruta, sensorOk); server.send(200, "application/json", b);
  });
  server.on("/gira", []() {   // g = graus (+ = lado do giro positivo da placa); com o giroscopio e exato
    nCmd++; ultComando = millis();
    if (parado) avisa("Solte o PARAR antes");
    else { if (modo != MANUAL) paraModo("giro pedido"); float g = constrain(server.arg("g").toFloat(), -720, 720); giraGraus(g, millis()); movVivoAte = millis() + tempoGraus(g) * 3 + 5000; }
    char b[80]; snprintf(b, sizeof(b), "{\"g\":%.0f,\"imu\":%d}", server.arg("g").toFloat(), imuUsa()); server.send(200, "application/json", b);
  });
  server.on("/imu", []() {   // giroscopio: liga=0/1, sda=13&scl=32 (pinos), zera=1 (novo chao e rumo 0), sinal=0 (reaprende o lado), bate=160 (centesimos de g), incl=30 (graus)
    if (server.hasArg("liga")) { bool l = server.arg("liga") == "1"; if (l != imuLiga) { imuLiga = l; imuGuarda(); evento(l ? "Giroscopio ligado nos Ajustes" : "Giroscopio desligado nos Ajustes"); if (l) { imuProcura = 0; } else { imuOk = false; imuInclinado = imuLevantado = false; imuPausaAte = 0; } } }
    if (server.hasArg("sda") || server.hasArg("scl")) {   // troca os pinos (o D12 e recusado: impede a placa de ligar)
      int a = server.hasArg("sda") ? server.arg("sda").toInt() : imuSda, c = server.hasArg("scl") ? server.arg("scl").toInt() : imuScl;
      if (imuPinoOk(a) && imuPinoOk(c) && a != c) { imuSda = a; imuScl = c; imuGuarda(); imuOk = false; imuProcura = 0; evento("Giroscopio: pinos SDA D%d, SCL D%d", a, c); }
      else avisa("Pinos do giroscopio invalidos");
    }
    if (server.hasArg("zera")) { imuRefOk = false; imuRefN = 0; imuRefSoma[0] = imuRefSoma[1] = imuRefSoma[2] = 0; imuYaw = 0; imuGuarda(); }
    if (server.hasArg("eixo")) { imuEixo = server.arg("eixo").toInt() & 3; imuGuarda(); }
    if (server.hasArg("sinal")) { imuSinalOk = false; imuSinalAcc = 0; imuGuarda(); }
    if (server.hasArg("inv")) { imuSinal = -imuSinal; imuSinalOk = true; imuGuarda(); evento("Giroscopio: lado do giro invertido (%d)", imuSinal); }
    if (server.hasArg("esc")) { imuEscala = constrain(server.arg("esc").toInt(), 700, 1300) / 1000.0f; imuGuarda(); evento("Giroscopio: escala %.3f", imuEscala); }
    if (server.hasArg("frente")) { if (parado) avisa("Solte o PARAR antes"); else if (!imuUsa() || !imuRefOk) avisa("Giroscopio ainda nao esta pronto"); else calInicia(5, 0, millis()); }
    if (server.hasArg("bate")) { imuBateG = constrain(server.arg("bate").toInt(), 80, 400) / 100.0f; imuGuarda(); }
    if (server.hasArg("incl")) { imuInclMax = constrain(server.arg("incl").toInt(), 10, 50); imuGuarda(); }
    server.send(200, "application/json", imuJson());
  });
  server.on("/rs", []() {    // estado do rosto para o celular da cabeca (NAO mantem os modos automaticos vivos)
    char b[520];
    int pl = 0, cam = 0;
#if USA_PS3
    pl = padLigado; cam = ponteViva;
#endif
    snprintf(b, sizeof(b), "{\"pad\":%d,\"cam\":%d,\"pe\":%u,\"pk\":\"%s\",\"e\":%d,\"ox\":%.2f,\"ov\":%.2f,\"jk\":%d,\"jr\":%d,\"jj\":%d,\"jres\":%d,\"bat\":%d,\"mb\":%d,\"m\":%d,\"s\":%d,\"p\":%d,\"d\":%.0f,\"de\":%d,\"dd\":%d,\"vel\":%d,\"im\":%d,\"iy\":%.1f,\"ii\":%.0f,\"ie\":\"%s\",\"is\":%lu,\"ip\":%d,\"ih\":%d}",
             pl, cam, padSeq, padEv, (int)emoAtual, olharM, olharMV, jkEst, (jkEst == 2 || jkEst == 3) ? jkRob : 0, jkJog, jkRes, batPct,
             (int)((int32_t)(millis() - batMostraAte) < 0), (int)modo, sensorOk, parado, dist, ladoE.duty, ladoD.duty, padVel,
             !imuLiga ? 0 : !imuOk ? 1 : imuUsa() ? 3 : 2, imuYaw, imuIncl, imuEv, (unsigned long)imuEvSeq, imuLiga && imuOk ? imuPostura : 0, imuLiga && imuOk && imuPego);
    server.send(200, "application/json", b);
  });
  server.on("/voz", []() {   // comandos de voz do celular da cabeca: so coisas que nao saem andando
    String c = server.arg("c"); ultAtividade = millis();
    if (c == "para") { jkEst = 0; imuGiroConfere = 0; sacodeN = 0; if (modo != MANUAL) paraModo("Voz: para"); movPara(); evento("Voz: para"); }
    else if (c == "jokenpo" && !jkEst && !parado) jokenpoInicia(0);
    else if (c == "lanterna") { aj.ledModo = aj.ledModo == 2 ? 0 : 2; marcaMudou(); }
    else if (c == "bateria") batMostraAte = millis() + 4000;
    server.send(200, "text/plain", "ok");
  });
  server.on("/bat", []() {   // mostra=1 mostra o nivel na matriz; real=1580 (centesimos de volt no multimetro) ajusta o divisor
    if (server.hasArg("real") && batMv > 100) {
      float real = server.arg("real").toInt() / 100.0f;
      aj.batDiv = (uint16_t)constrain((int)lroundf(real * 1000000.0f / batMv), 1000, 20000);
      batV = real; marcaMudou(); evento("Bateria ajustada: %.2f V", real);
    }
    batMostraAte = millis() + 4000; ultAtividade = millis();
    server.send(200, "application/json", estado());
  });
  server.on("/mtz", []() {   // teste da calibracao da matriz: t = 0 desliga, 1 seta, 2 um por um (20 s)
    mtzTeste = constrain(server.arg("t").toInt(), 0, 2); mtzTesteAte = millis() + 20000;
    server.send(200, "application/json", estado());
  });
  server.on("/jk", []() {    // jokenpo: v = 0 tanque sorteia, 1..3 jogada escolhida; r = 1..3 o que o outro jogou; z = zera placar
    nCmd++;
    if (server.hasArg("z")) { jkPtsT = jkPtsV = 0; }
    else if (server.hasArg("r")) jokenpoResultado(server.arg("r").toInt());
    else if (server.hasArg("x")) jkEst = 0;
    else if (parado) avisa("Solte o PARAR antes");
    else if (!jkEst) { if (cal.tipo) calPara("jokenpo"); jokenpoInicia(constrain(server.arg("v").toInt(), 0, 3)); }
    ultComando = millis();
    server.send(200, "application/json", estado());
  });
  server.on("/reto", rotaReto);
  server.on("/cab", []() { rotaServo(true); });
  server.on("/ant", []() { rotaServo(false); });
  server.on("/rel", rotaRel);
  server.on("/zera", rotaZera);
  server.on("/cfg", []() { server.send(200, "application/json", cfgJson()); });
  server.on("/baixar", []() {   // arquivo com os ajustes atuais (para virar o padrao do codigo)
    server.sendHeader("Content-Disposition", "attachment; filename=\"ajustes_tanque_v4.json\"");
    String j = cfgJson(); j.remove(j.length() - 1);
    char b[120]; snprintf(b, sizeof(b), ",\"versao\":\"v4\",\"tamanho\":%u}", (unsigned)sizeof(Ajustes));
    j += b;
    server.send(200, "application/octet-stream", j);
    evento("Ajustes baixados no celular");
  });
  server.on("/set", rotaSet);
  server.on("/salvar", []() { salvaAjustes(); evento("Ajustes salvos"); server.send(200, "text/plain", "ok"); });
  server.on("/padrao", []() { aj = PADRAO; salvaAjustes(); aplicaFreq(); centralizaServos(); forcaFeita = 0; evento("Ajustes voltaram ao padrao"); server.send(200, "application/json", cfgJson()); });
  server.begin();
  Serial.printf("[TANQUE v5] rede \"%s\" senha \"%s\" -> http://%s\n", WIFI_NOME, WIFI_SENHA, WiFi.softAPIP().toString().c_str());
}

void loop() {
  static uint32_t ultLoop = millis(), ultLog = 0;
  // Primeiro atende o celular, DEPOIS le o relogio (nenhum comando fica "no futuro").
  server.handleClient();
  cuidaAcha();
  uint32_t agora = millis();
  wifiCuida(agora);
#if USA_PS3
  cuidaPs3(agora);
#endif
  uint32_t passo = agora - ultLoop;
  float dt = clampf(passo / 1000.0f, 0.001f, 0.1f);
  ultLoop = agora;

  atualizaSensor(agora);
  imuAtualiza(agora);
  atualizaMotores(dt, agora);
  joystickServos(dt);
  atualizaServos(dt);
  atualizaRostoELuzes(agora);
  if (ajMudou && millis() - ajMudouEm > 1500) { salvaAjustes(); evento("Ajustes salvos na memoria"); }

  if (ladoE.duty != 0 || ladoD.duty != 0) tAndando += passo;
  tModo[modo] += passo;
  uint32_t gasto = millis() - agora;
  if (agora > 5000 && gasto > loopMax) loopMax = gasto;

  if (agora - ultLog > 1000) {
    ultLog = agora;
    Serial.printf("%s %s [%s] | dist %.0f cm%s | PWM E %d D %d%s %s\n", cal.tipo ? "CALIB" : NOME_MODO[modo], subTxt, NOMES_EMO[emoAtual], dist, sensorOk ? "" : " (SENSOR?)",
                  ladoE.duty, ladoD.duty, turboAtivo ? " TURBO" : "", aviso);
  }
  delay(2);
}
