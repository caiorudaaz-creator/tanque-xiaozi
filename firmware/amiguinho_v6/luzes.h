// ============================================================================
// LUZES: matriz WS2812 5x5 com o rostinho do amiguinho.
// O app pede a emocao (/luz?emo=feliz) e o estado da conversa (/luz?estado=ouvindo).
// Sem pedido, mostra o rosto normal piscando de vez em quando; bateria fraca = rosto cansado.
// ============================================================================
#pragma once
#include <Adafruit_NeoPixel.h>
#include "pinos.h"
#include "ajustes.h"

Adafruit_NeoPixel matriz(25, PINO_LEDS, NEO_GRB + NEO_KHZ800);

// desenhos 5x5: cada linha e um numero de 5 bits (bit 4 = coluna da esquerda)
struct Desenho { const char* nome; uint8_t l[5]; uint8_t r, g, b; };
const Desenho DESENHOS[] = {
  {"normal",     {0b01010, 0b01010, 0b00000, 0b10001, 0b01110}, 40, 160, 255},
  {"feliz",      {0b01010, 0b01010, 0b00000, 0b10001, 0b01110}, 60, 255, 120},
  {"rindo",      {0b10001, 0b01010, 0b00000, 0b11111, 0b01110}, 255, 220, 40},
  {"triste",     {0b01010, 0b01010, 0b00000, 0b01110, 0b10001}, 60, 90, 255},
  {"surpresa",   {0b01010, 0b01010, 0b00000, 0b01110, 0b01110}, 255, 255, 255},
  {"bravo",      {0b10001, 0b01010, 0b00000, 0b01110, 0b10001}, 255, 30, 0},
  {"sono",       {0b00000, 0b11011, 0b00000, 0b00100, 0b00000}, 90, 60, 200},
  {"amor",       {0b01010, 0b11111, 0b11111, 0b01110, 0b00100}, 255, 40, 120},
  {"assustado",  {0b11011, 0b11011, 0b00000, 0b01110, 0b01010}, 200, 200, 255},
  {"piscadinha", {0b00010, 0b11010, 0b00000, 0b10001, 0b01110}, 255, 180, 60},
  {"cansado",    {0b00000, 0b11011, 0b00000, 0b01110, 0b00000}, 255, 120, 0},
  {"curioso",    {0b01000, 0b01010, 0b00000, 0b00110, 0b00000}, 120, 255, 255},
};
const int N_DESENHOS = sizeof(DESENHOS) / sizeof(DESENHOS[0]);

struct Luzes { int emo = 0; uint32_t emoAte = 0; char estado[12] = ""; int olhar = 0; uint32_t olharAte = 0, piscaEm = 0, ult = 0; bool cansado = false; };
Luzes luz;

int desenhoAcha(const String& n) { for (int i = 0; i < N_DESENHOS; i++) if (n == DESENHOS[i].nome) return i; return -1; }

uint16_t indiceLed(int x, int y) {
  for (int k = 0; k < aj.ledGira; k++) { int t = x; x = 4 - y; y = t; }
  if (aj.ledEspelho) x = 4 - x;
  if (aj.ledZigue && (y & 1)) x = 4 - x;
  return y * 5 + x;
}

void luzesInicia() { matriz.begin(); matriz.clear(); matriz.show(); }
void luzEmocao(int e, uint32_t ms) { luz.emo = e; luz.emoAte = millis() + ms; }
void luzOlhar(int lado, uint32_t ms) { luz.olhar = lado; luz.olharAte = millis() + ms; }

void luzesAtualiza(uint32_t agora) {
  if (agora - luz.ult < 40) return;
  luz.ult = agora;
  int e = passou(agora, luz.emoAte) ? (luz.cansado ? desenhoAcha("cansado") : 0) : luz.emo;
  if (e < 0) e = 0;
  const Desenho& d = DESENHOS[e];
  float br = aj.ledBrilho / 100.0f;
  // estado da conversa: ouvindo = respira azul; falando = boca mexe
  bool ouvindo = !strcmp(luz.estado, "ouvindo"), falando = !strcmp(luz.estado, "falando");
  if (ouvindo) br *= 0.6f + 0.4f * sinf(agora / 300.0f);
  // piscar de vez em quando (so os olhos: linhas 0 e 1)
  if (passou(agora, luz.piscaEm + 160) && passou(agora, luz.piscaEm)) luz.piscaEm = agora + 2500 + random(3500);
  bool piscando = agora >= luz.piscaEm && agora < luz.piscaEm + 160;
  int desloca = passou(agora, luz.olharAte) ? 0 : luz.olhar;
  matriz.clear();
  for (int y = 0; y < 5; y++) {
    uint8_t linha = d.l[y];
    if (y < 2 && piscando) linha = y == 1 ? d.l[0] | d.l[1] : 0;
    if (y < 2 && desloca) linha = desloca > 0 ? (linha >> 1) : ((linha << 1) & 0x1F);
    if (y >= 3 && falando && ((agora / 140) & 1)) linha = 0b01110;   // boca aberta
    for (int x = 0; x < 5; x++) if (linha & (0x10 >> x)) {
      uint8_t r = d.r * br, g = d.g * br, b = d.b * br;
      if (ouvindo && y < 2) { r = 0; g = 80 * br; b = 255 * br; }
      matriz.setPixelColor(indiceLed(x, y), matriz.Color(r, g, b));
    }
  }
  matriz.show();
}
