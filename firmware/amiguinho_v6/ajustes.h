// ============================================================================
// AJUSTES: tudo o que a calibracao mede e o que se escolhe no app.
// Fica salvo na placa (Preferences "amg6"). O app le tudo em /ajustes e muda um por vez em /ajuste?k=..&v=..
// ============================================================================
#pragma once
#include <Preferences.h>
#include "base.h"

struct Ajustes {
  // motores
  uint8_t invEsq, invDir, trocaLados;   // sentido de cada esteira e lados trocados na ponte H
  uint8_t forcaMinEsq, forcaMinDir;     // % de PWM em que cada esteira comeca a girar (calibrado)
  int8_t  trim;                         // -20..20: puxa para um lado quando anda reto sem giroscopio
  uint8_t velMax;                       // % maximo de PWM (limite geral)
  uint8_t velPadrao;                    // % da velocidade escolhida (R1/R2, voz "devagar/rapido")
  uint16_t cmsVel[4];                   // cm/s medidos a 25/50/75/100 % (0 = nao medido)
  uint16_t ms360;                       // ms para girar 360 sem giroscopio (0 = nao medido)
  // giroscopio
  uint8_t imuLiga;                      // 1 = usa o MPU-6050
  uint16_t imuEscala;                   // ganho do giro em milesimos (1000 = 1,000)
  // sensor de distancia
  int16_t sonarEsc;                     // milesimos (1000 = sem correcao)
  int16_t sonarOff;                     // decimos de cm somados
  uint8_t distPara;                     // cm: nunca anda para frente mais perto que isso
  uint8_t distLento;                    // cm: abaixo disso anda devagar
  // rosto (servo)
  uint8_t rostoBaixo, rostoCima, rostoMeio;   // graus do servo
  // luzes
  uint8_t ledBrilho;                    // % (ate 30)
  uint8_t ledZigue, ledGira, ledEspelho; // ligacao da matriz: zigue-zague, rotacao 0..3, espelho
  // bateria
  uint8_t batLiga;                      // 1 = divisor ligado no D32
  uint16_t batDiv;                      // divisor x1000 (100k/22k = 5545)
  uint8_t batCheia, batVazia;           // decimos de volt
  // calibracao: etapas concluidas (bits) 1 sentido 2 forca 4 velocidade 8 rosto 16 sensor 32 giroscopio
  uint8_t calibrado;
};

Ajustes aj;

void ajustesPadrao() {
  aj = Ajustes();
  aj.forcaMinEsq = 35; aj.forcaMinDir = 35; aj.velMax = 100; aj.velPadrao = 60;
  aj.imuLiga = 1; aj.imuEscala = 1000;
  aj.sonarEsc = 1000; aj.sonarOff = 0; aj.distPara = 20; aj.distLento = 50;
  aj.rostoBaixo = 60; aj.rostoCima = 140; aj.rostoMeio = 100;
  aj.ledBrilho = 15;
  aj.batLiga = 1; aj.batDiv = 5545; aj.batCheia = 168; aj.batVazia = 128;
}

// tabela de campos: nome, endereco, tipo (0 u8, 1 i8, 2 u16, 3 i16), minimo, maximo
struct Campo { const char* k; void* p; uint8_t tipo; int32_t mn, mx; };
const Campo CAMPOS[] = {
  {"invEsq", &aj.invEsq, 0, 0, 1}, {"invDir", &aj.invDir, 0, 0, 1}, {"trocaLados", &aj.trocaLados, 0, 0, 1},
  {"forcaMinEsq", &aj.forcaMinEsq, 0, 0, 90}, {"forcaMinDir", &aj.forcaMinDir, 0, 0, 90}, {"trim", &aj.trim, 1, -20, 20},
  {"velMax", &aj.velMax, 0, 30, 100}, {"velPadrao", &aj.velPadrao, 0, 20, 100},
  {"cms25", &aj.cmsVel[0], 2, 0, 400}, {"cms50", &aj.cmsVel[1], 2, 0, 400}, {"cms75", &aj.cmsVel[2], 2, 0, 400}, {"cms100", &aj.cmsVel[3], 2, 0, 400},
  {"ms360", &aj.ms360, 2, 0, 20000},
  {"imuLiga", &aj.imuLiga, 0, 0, 1}, {"imuEscala", &aj.imuEscala, 2, 700, 1300},
  {"sonarEsc", &aj.sonarEsc, 3, 500, 1500}, {"sonarOff", &aj.sonarOff, 3, -300, 300},
  {"distPara", &aj.distPara, 0, 8, 100}, {"distLento", &aj.distLento, 0, 15, 200},
  {"rostoBaixo", &aj.rostoBaixo, 0, 15, 165}, {"rostoCima", &aj.rostoCima, 0, 15, 165}, {"rostoMeio", &aj.rostoMeio, 0, 15, 165},
  {"ledBrilho", &aj.ledBrilho, 0, 0, 30}, {"ledZigue", &aj.ledZigue, 0, 0, 1}, {"ledGira", &aj.ledGira, 0, 0, 3}, {"ledEspelho", &aj.ledEspelho, 0, 0, 1},
  {"batLiga", &aj.batLiga, 0, 0, 1}, {"batDiv", &aj.batDiv, 2, 1000, 20000}, {"batCheia", &aj.batCheia, 0, 50, 255}, {"batVazia", &aj.batVazia, 0, 30, 255},
  {"calibrado", &aj.calibrado, 0, 0, 255},
};
const int N_CAMPOS = sizeof(CAMPOS) / sizeof(CAMPOS[0]);

int32_t campoLe(const Campo& c) {
  switch (c.tipo) { case 0: return *(uint8_t*)c.p; case 1: return *(int8_t*)c.p; case 2: return *(uint16_t*)c.p; default: return *(int16_t*)c.p; }
}
void campoEscreve(const Campo& c, int32_t v) {
  v = v < c.mn ? c.mn : v > c.mx ? c.mx : v;
  switch (c.tipo) { case 0: *(uint8_t*)c.p = v; break; case 1: *(int8_t*)c.p = v; break; case 2: *(uint16_t*)c.p = v; break; default: *(int16_t*)c.p = v; }
}
const Campo* campoAcha(const String& k) { for (int i = 0; i < N_CAMPOS; i++) if (k == CAMPOS[i].k) return &CAMPOS[i]; return nullptr; }

const uint16_t AJ_VERSAO = 6;
void ajustesSalva() {
  Preferences p; p.begin("amg6", false);
  p.putUShort("ver", AJ_VERSAO); p.putBytes("aj", &aj, sizeof(aj)); p.end();
}
void ajustesCarrega() {
  ajustesPadrao();
  Preferences p; p.begin("amg6", true);
  if (p.getUShort("ver", 0) == AJ_VERSAO && p.getBytesLength("aj") == sizeof(aj)) p.getBytes("aj", &aj, sizeof(aj));
  p.end();
}
String ajustesJson() {
  String s = "{"; s.reserve(900);
  for (int i = 0; i < N_CAMPOS; i++) { if (i) s += ','; s += '"'; s += CAMPOS[i].k; s += "\":"; s += String(campoLe(CAMPOS[i])); }
  return s + "}";
}
