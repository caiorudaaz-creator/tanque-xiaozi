// ============================================================================
// ROSTO: servo que sobe e desce a cabeca. Posicao 0 (baixo) a 100 (cima), sempre dentro dos limites calibrados.
// Movimento suave (velocidade limitada) para nao dar tranco.
// ============================================================================
#pragma once
#include "pinos.h"
#include "ajustes.h"

struct Rosto { float graus = 100, alvo = 100; bool direto = false; uint32_t ult = 0; };
Rosto rosto;

static void servoGraus(float g) { uint32_t us = 500 + (uint32_t)(limita(g, 0, 180) * 2000 / 180); pwmEscreve(PINO_ROSTO, CANAL_ROSTO, us * 16383UL / 20000UL); }
void rostoInicia() { pwmLiga(PINO_ROSTO, CANAL_ROSTO, 50, 14); rosto.graus = rosto.alvo = aj.rostoMeio; servoGraus(rosto.graus); }
float rostoGrausDe(float pos) { return aj.rostoBaixo + (aj.rostoCima - aj.rostoBaixo) * limita(pos, 0, 100) / 100.0f; }
float rostoPos() { float d = (float)aj.rostoCima - aj.rostoBaixo; return d ? limita((rosto.graus - aj.rostoBaixo) * 100 / d, 0, 100) : 50; }
void rostoPara(float pos) { rosto.direto = false; rosto.alvo = rostoGrausDe(pos); }
void rostoMeio() { rosto.direto = false; rosto.alvo = aj.rostoMeio; }
void rostoGrausDireto(float g) { rosto.direto = true; rosto.alvo = limita(g, 0, 180); }   // so na calibracao (fora dos limites)
void rostoAtualiza(uint32_t agora) {
  float dt = rosto.ult ? (agora - rosto.ult) / 1000.0f : 0; rosto.ult = agora;
  float passo = 180.0f * dt;                     // ate 180 graus por segundo
  float d = rosto.alvo - rosto.graus;
  if (fabsf(d) < 0.3f) return;
  rosto.graus += limita(d, -passo, passo);
  servoGraus(rosto.graus);
}
