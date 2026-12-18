// ============================================================================
// TANQUE AMIGUINHO - placa v6
// Escrito do zero. Cada parte num arquivo:
//   pinos.h      pinos da placa soldada
//   base.h       utilidades e diario de eventos
//   ajustes.h    calibracao e preferencias (salvas na placa)
//   motores.h    UNICA saida das esteiras (PWM entre a forca minima calibrada e o maximo)
//   giroscopio.h MPU-6050: giro em volta do eixo vertical (pela gravidade), pego/no chao
//   sonar.h      sensor de distancia sem travar
//   rosto.h      servo do rosto (sobe/desce) dentro dos limites
//   luzes.h      rostinho na matriz 5x5
//   bateria.h    tensao e porcentagem
//   movimento.h  UNICO lugar que decide o movimento (dirige, gira medido, anda reto, passos, explora) + seguranca
//   calibracao.h testes que a placa mede sozinha (o passo a passo fica no app)
//   corpo.h      batida, pancada, sacudida e queda sentidas pelo acelerometro (na hora, sem celular)
//   controle.h   controle de PS3 pelo ESP32-CAM
//   rede.h       Wi-Fi "Tanque" + casa, descoberta pelo app
//   web.h        API HTTP do app
//   paginas.h    pagina simples em http://192.168.4.1
//
// Como gravar: placa "ESP32 Dev Module", Partition Scheme "Minimal SPIFFS (1.9MB APP with OTA)" (para gravar pelo Wi-Fi depois).
// Depois da primeira gravacao pelo cabo: http://192.168.4.1/atualiza (ou Menu > Configurar > Placa no app) com o .bin novo.
// Bibliotecas: Adafruit NeoPixel. O programa do ESP32-CAM (receptor_ps3_esp32cam) continua o mesmo.
// ============================================================================
#include "base.h"
#include "ajustes.h"
#include "motores.h"
#include "giroscopio.h"
#include "sonar.h"
#include "rosto.h"
#include "luzes.h"
#include "bateria.h"
#include "movimento.h"
#include "calibracao.h"
#include "corpo.h"
#include "controle.h"
#include "confere.h"
#include "rede.h"
#include "web.h"

void setup() {
  Serial.begin(115200);
  ajustesCarrega();
  motoresInicia();
  sonarInicia();
  rostoInicia();
  luzesInicia();
  bateriaInicia();
  imuInicia();
  corpoCarrega();
  controleInicia();
  redeInicia();
  webInicia();
  evento("info", "tanque amiguinho v" VERSAO_PLACA " pronto");
}

void loop() {
  static uint32_t ultMov = 0;
  uint32_t agora = millis();
  sonarAtualiza(agora);
  imuAtualiza(agora, movLigado() || !motoresParados());
  corpoAtualiza(agora);
  controleAtualiza(agora);
  webAtualiza();
  redeAtualiza(agora);
  bateriaAtualiza(agora);
  luz.cansado = bat.pct >= 0 && bat.pct < 15;
  if (agora - ultMov >= 10) {                 // movimento a 100 Hz
    float dt = ultMov ? (agora - ultMov) / 1000.0f : 0.01f; ultMov = agora;
    if (calAtiva()) calAtualiza(agora); else { movAtualiza(agora, min(dt, 0.05f)); confereAtualiza(agora); }
  }
  rostoAtualiza(agora);
  luzesAtualiza(agora);
  delay(1);
}
