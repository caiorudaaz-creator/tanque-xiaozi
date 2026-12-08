// ============================================================================
// MOTORES: a UNICA saida para as esteiras. Tudo por PWM.
// Entrada: velocidade de cada esteira de -1 a 1 (fracao da velocidade maxima).
// Saida: PWM entre a forca minima calibrada de cada esteira e o maximo (velMax),
// linearizado pela tabela de velocidade medida (cm/s) quando ela existe.
// ============================================================================
#pragma once
#include "pinos.h"
#include "ajustes.h"

#define PWM_FREQ 2000
#define PWM_BITS 10
#define PWM_MAX  1023

struct Esteira { uint8_t pa, pb, ca, cb; float pctAtual; uint32_t chuteAte; };
Esteira estE = {PINO_ESQ_A, PINO_ESQ_B, CANAL_ESQ_A, CANAL_ESQ_B, 0, 0};
Esteira estD = {PINO_DIR_A, PINO_DIR_B, CANAL_DIR_A, CANAL_DIR_B, 0, 0};
float motPedidoE = 0, motPedidoD = 0;   // o que o movimento pediu (-1..1), para quem quiser saber

void motoresInicia() {
  for (Esteira* e : {&estE, &estD}) {
    pwmLiga(e->pa, e->ca, PWM_FREQ, PWM_BITS); pwmLiga(e->pb, e->cb, PWM_FREQ, PWM_BITS);
    pwmEscreve(e->pa, e->ca, 0); pwmEscreve(e->pb, e->cb, 0);
  }
}

// % de PWM para uma fracao (0..1) da velocidade maxima. Com a tabela medida, a velocidade fica proporcional de verdade.
float pctDaFracao(float f, uint8_t forcaMin) {
  if (f <= 0) return 0;
  float mn = forcaMin, mx = aj.velMax;
  const uint16_t* c = aj.cmsVel;
  if (c[3] > 0) {                                  // tabela medida (abaixo da forca minima a esteira nao anda: 0 cm/s)
    float pcts[5] = {mn, 25, 50, 75, 100};
    float cms[5] = {0, (float)c[0], (float)c[1], (float)c[2], (float)c[3]};
    for (int i = 1; i < 5; i++) { if (pcts[i] < mn) { pcts[i] = mn; cms[i] = 0; } if (cms[i] < cms[i - 1]) cms[i] = cms[i - 1]; }
    float alvo = f * cms[4] * (mx / 100.0f);
    for (int i = 1; i < 5; i++) {
      if (alvo <= cms[i] || i == 4) {
        float a = cms[i - 1], b = cms[i]; float t = b > a ? (alvo - a) / (b - a) : 1;
        return limita(pcts[i - 1] + t * (pcts[i] - pcts[i - 1]), mn, mx);
      }
    }
  }
  return mn + (mx - mn) * f;
}

void esteiraEscreve(Esteira& e, float v, uint8_t forcaMin, bool inverte, uint32_t agora) {
  if (inverte) v = -v;
  float pct = pctDaFracao(fabsf(v), forcaMin);
  if (pct > 0 && e.pctAtual == 0) e.chuteAte = agora + 60;               // saindo do parado: um chute curto vence o atrito
  if (pct > 0 && !passou(agora, e.chuteAte)) pct = max(pct, min((float)aj.velMax, forcaMin + 20.0f));
  e.pctAtual = pct;
  uint32_t duty = (uint32_t)(pct * PWM_MAX / 100.0f);
  if (pct == 0) { pwmEscreve(e.pa, e.ca, 0); pwmEscreve(e.pb, e.cb, 0); }
  else if (v > 0) { pwmEscreve(e.pa, e.ca, duty); pwmEscreve(e.pb, e.cb, 0); }
  else { pwmEscreve(e.pa, e.ca, 0); pwmEscreve(e.pb, e.cb, duty); }
}

// esq, dir: -1..1 (frente positivo) ja na logica do robo; aqui entram inversao e troca de lados da ponte H
void motoresAplica(float esq, float dir, uint32_t agora) {
  esq = limita(esq, -1, 1); dir = limita(dir, -1, 1);
  if (fabsf(esq) < 0.02f) esq = 0; if (fabsf(dir) < 0.02f) dir = 0;
  motPedidoE = esq; motPedidoD = dir;
  Esteira& fisE = aj.trocaLados ? estD : estE;
  Esteira& fisD = aj.trocaLados ? estE : estD;
  esteiraEscreve(fisE, esq, aj.forcaMinEsq, aj.invEsq, agora);
  esteiraEscreve(fisD, dir, aj.forcaMinDir, aj.invDir, agora);
}

// PWM direto (sem forca minima nem tabela), com sentido e troca de lados: % com sinal de cada esteira
static void esteiraDireta(Esteira& e, float pct) {
  uint32_t duty = (uint32_t)(fabsf(limita(pct, -100, 100)) * PWM_MAX / 100.0f);
  if (pct > 0) { pwmEscreve(e.pa, e.ca, duty); pwmEscreve(e.pb, e.cb, 0); }
  else if (pct < 0) { pwmEscreve(e.pa, e.ca, 0); pwmEscreve(e.pb, e.cb, duty); }
  else { pwmEscreve(e.pa, e.ca, 0); pwmEscreve(e.pb, e.cb, 0); }
  e.pctAtual = fabsf(pct);
}
void motoresDireto(float pctEsq, float pctDir) {
  Esteira& fisE = aj.trocaLados ? estD : estE;
  Esteira& fisD = aj.trocaLados ? estE : estD;
  esteiraDireta(fisE, aj.invEsq ? -pctEsq : pctEsq);
  esteiraDireta(fisD, aj.invDir ? -pctDir : pctDir);
  motPedidoE = pctEsq / 100.0f; motPedidoD = pctDir / 100.0f;
}
// teste da calibracao: PWM direto (sem tabela), so uma esteira
void motorTesteDireto(bool esquerda, float pct) { motoresDireto(esquerda ? pct : 0, esquerda ? 0 : pct); }
bool motoresParados() { return estE.pctAtual == 0 && estD.pctAtual == 0; }
