// ============================================================================
// SENSOR DE DISTANCIA HC-SR04, sem travar o loop (eco medido por interrupcao).
// distancia() devolve cm ja corrigidos pela calibracao (mediana das ultimas 5 leituras).
// ============================================================================
#pragma once
#include "pinos.h"
#include "ajustes.h"

volatile uint32_t ecoIni = 0, ecoDur = 0; volatile bool ecoNovo = false;
void IRAM_ATTR aoEco() {
  if (digitalRead(PINO_ECHO)) ecoIni = micros();
  else if (ecoIni) { ecoDur = micros() - ecoIni; ecoNovo = true; ecoIni = 0; }
}

struct Sonar { float bruto[5] = {0}; uint8_t n = 0; float cm = 0; float cmCru = 0; bool ok = false; uint32_t ultDisparo = 0, ultBoa = 0; };
Sonar sonar;

void sonarInicia() {
  pinMode(PINO_TRIG, OUTPUT); digitalWrite(PINO_TRIG, LOW);
  pinMode(PINO_ECHO, INPUT);
  attachInterrupt(digitalPinToInterrupt(PINO_ECHO), aoEco, CHANGE);
}

static float mediana5(const float* v) {
  float c[5]; memcpy(c, v, sizeof(c));
  for (int i = 1; i < 5; i++) for (int j = i; j > 0 && c[j] < c[j - 1]; j--) { float t = c[j]; c[j] = c[j - 1]; c[j - 1] = t; }
  return c[2];
}

void sonarAtualiza(uint32_t agora) {
  if (ecoNovo) {
    ecoNovo = false;
    float d = ecoDur / 58.0f;
    if (d > 2 && d < 400) {
      sonar.bruto[sonar.n++ % 5] = d;
      sonar.cmCru = mediana5(sonar.bruto);
      sonar.cm = sonar.cmCru * (aj.sonarEsc / 1000.0f) + aj.sonarOff / 10.0f;
      sonar.ultBoa = agora;
    }
  }
  sonar.ok = sonar.n >= 5 && agora - sonar.ultBoa < 600;
  if (agora - sonar.ultDisparo >= 50) {        // 20 leituras por segundo
    sonar.ultDisparo = agora; ecoIni = 0;
    digitalWrite(PINO_TRIG, HIGH); delayMicroseconds(10); digitalWrite(PINO_TRIG, LOW);
  }
}
// cm na frente (400 = nada / sem sensor)
float distancia() { return sonar.ok ? sonar.cm : 400; }
