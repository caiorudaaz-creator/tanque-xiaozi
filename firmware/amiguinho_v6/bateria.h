// ============================================================================
// BATERIA: tensao pelo divisor no D32 e porcentagem entre "vazia" e "cheia".
// ============================================================================
#pragma once
#include "pinos.h"
#include "ajustes.h"

struct Bateria { float volts = 0; int pct = -1; uint32_t ult = 0; };
Bateria bat;

void bateriaInicia() { analogReadResolution(12); analogSetPinAttenuation(PINO_BATERIA, ADC_11db); }
void bateriaAtualiza(uint32_t agora) {
  if (!aj.batLiga) { bat.pct = -1; return; }
  if (agora - bat.ult < 500) return;
  bat.ult = agora;
  float v = analogReadMilliVolts(PINO_BATERIA) / 1000.0f * aj.batDiv / 1000.0f;
  if (v < 3) { bat.pct = -1; bat.volts = v; return; }       // nada ligado no pino
  bat.volts = bat.volts ? bat.volts * 0.9f + v * 0.1f : v;
  float cheia = aj.batCheia / 10.0f, vazia = aj.batVazia / 10.0f;
  bat.pct = (int)limita((bat.volts - vazia) * 100 / (cheia - vazia), 0, 100);
}
