// ============================================================================
// ROSTO: servo que sobe e desce a cabeca. Posicao 0 (baixo) a 100 (cima), sempre dentro dos limites calibrados.
// Movimento suave (velocidade limitada) para nao dar tranco.
// 6.5: protege servo de engrenagem de plastico com o celular em cima:
//   - velocidade configuravel (padrao 60 graus/s; /rosto?vel=20..180, fica salva)
//   - nunca passa de 15..165 graus, nem na calibracao (os extremos travam a maioria dos servos)
//   - parado encostado num limite por 2 s, recua 3 graus (nao fica forcando contra o batente)
// ============================================================================
#pragma once
#include "pinos.h"
#include "ajustes.h"

#include <Preferences.h>
#define ROSTO_MIN_ABS 15
#define ROSTO_MAX_ABS 165
struct Rosto { float graus = 100, alvo = 100; bool direto = false; uint32_t ult = 0, paradoDesde = 0; uint16_t vel = 60; };
Rosto rosto;

static void servoGraus(float g) { uint32_t us = 500 + (uint32_t)(limita(g, 0, 180) * 2000 / 180); pwmEscreve(PINO_ROSTO, CANAL_ROSTO, us * 16383UL / 20000UL); }
void rostoVel(int v) { rosto.vel = limita(v, 20, 180); Preferences p; p.begin("rosto", false); p.putUShort("vel", rosto.vel); p.end(); }
void rostoInicia() {
  Preferences p; p.begin("rosto", true); rosto.vel = p.getUShort("vel", 60); p.end(); if (rosto.vel < 20 || rosto.vel > 180) rosto.vel = 60;
  pwmLiga(PINO_ROSTO, CANAL_ROSTO, 50, 14); rosto.graus = rosto.alvo = limita(aj.rostoMeio, ROSTO_MIN_ABS, ROSTO_MAX_ABS); servoGraus(rosto.graus);
}
float rostoGrausDe(float pos) { return limita(aj.rostoBaixo + (aj.rostoCima - aj.rostoBaixo) * limita(pos, 0, 100) / 100.0f, ROSTO_MIN_ABS, ROSTO_MAX_ABS); }
float rostoPos() { float d = (float)aj.rostoCima - aj.rostoBaixo; return d ? limita((rosto.graus - aj.rostoBaixo) * 100 / d, 0, 100) : 50; }
void rostoPara(float pos) { rosto.direto = false; rosto.alvo = rostoGrausDe(pos); }
void rostoMeio() { rosto.direto = false; rosto.alvo = rostoGrausDe(0) < rostoGrausDe(100) ? limita(aj.rostoMeio, rostoGrausDe(0), rostoGrausDe(100)) : limita(aj.rostoMeio, rostoGrausDe(100), rostoGrausDe(0)); }
void rostoGrausDireto(float g) { rosto.direto = true; rosto.alvo = limita(g, ROSTO_MIN_ABS, ROSTO_MAX_ABS); }   // calibracao e ajuste dos limites
void rostoAtualiza(uint32_t agora) {
  float dt = rosto.ult ? (agora - rosto.ult) / 1000.0f : 0; rosto.ult = agora;
  float passo = rosto.vel * dt;                  // graus por segundo (devagar protege as engrenagens)
  float d = rosto.alvo - rosto.graus;
  if (fabsf(d) < 0.3f) {
    // parado encostado num limite: recua um pouquinho para nao ficar forcando o servo
    if (!rosto.direto) {
      if (!rosto.paradoDesde) rosto.paradoDesde = agora;
      float lo = min(aj.rostoBaixo, aj.rostoCima), hi = max(aj.rostoBaixo, aj.rostoCima);
      if (agora - rosto.paradoDesde > 2000) {
        if (rosto.alvo <= lo + 0.5f && hi - lo > 10) rosto.alvo = lo + 3;
        else if (rosto.alvo >= hi - 0.5f && hi - lo > 10) rosto.alvo = hi - 3;
      }
    }
    return;
  }
  rosto.paradoDesde = 0;
  rosto.graus += limita(d, -passo, passo);
  servoGraus(rosto.graus);
}
