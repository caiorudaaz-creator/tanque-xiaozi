// ============================================================================
// GIROSCOPIO MPU-6050: mede o giro de verdade.
// O eixo "para cima" vem da gravidade, entao o sensor pode estar em qualquer posicao no chassi
// (de lado, de cabeca para baixo): o giro em volta do eixo vertical sai sempre certo, sem aprender lado.
// Convencao: rumo cresce virando para a DIREITA (sentido horario visto de cima).
// ============================================================================
#pragma once
#include <Wire.h>
#include "pinos.h"
#include "ajustes.h"

struct Imu {
  bool achado = false;          // respondeu no I2C
  bool pronto = false;          // achado + zero do giro aprendido
  uint8_t end = 0x68;
  float g[3] = {0, 0, 0};       // giro (graus/s) ja sem o zero
  float a[3] = {0, 0, 1};       // aceleracao (g)
  float zero[3] = {0, 0, 0};    // zero do giro (vies)
  float cima[3] = {0, 0, 1};    // eixo vertical no referencial do sensor (aprendido parado)
  float gMed[3] = {0, 0, 0};    // media curta do giro cru (para ver se esta parado pela variacao)
  float aMed = 1, g1 = 1;       // media curta do tamanho da aceleracao; quanto o sensor mede de gravidade parado
  float taxa = 0;               // graus/s em volta do eixo vertical (+ = direita)
  float rumo = 0;               // graus acumulados (nao volta a 0 em 360)
  float inclinacao = 0;         // graus entre o "para cima" de agora e o do chao
  bool quieto = false;          // parado de verdade (sem girar e sem tranco)
  float vib = 0, vibRep = 0.6f;  // tremor das esteiras (suavizado) e o tremor de quando os motores estao desligados
  bool pego = false;            // fora do chao / inclinado demais
  uint32_t ultLeitura = 0, falhas = 0, proximaBusca = 0, nZero = 0, quietoDesde = 0, inclDesde = 0;
};
Imu imu;

bool imuEscreve(uint8_t r, uint8_t v) { Wire.beginTransmission(imu.end); Wire.write(r); Wire.write(v); return Wire.endTransmission() == 0; }
bool imuLe(uint8_t r, uint8_t* b, uint8_t n) {
  Wire.beginTransmission(imu.end); Wire.write(r);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom((int)imu.end, (int)n) != n) return false;
  for (uint8_t i = 0; i < n; i++) b[i] = Wire.read();
  return true;
}

// liga o I2C; fios = 0: SDA 21 / SCL 22 (pinos.h); fios = 1: trocados (SDA 22 / SCL 21)
static uint8_t fiosI2C = 0;
static void i2cLiga(uint8_t fios) {
  Wire.end();
  if (fios) Wire.begin(PINO_SCL, PINO_SDA, 400000); else Wire.begin(PINO_SDA, PINO_SCL, 400000);
  Wire.setTimeOut(5);
  fiosI2C = fios;
}
static bool imuAchaEndereco() {
  for (uint8_t e : {0x68, 0x69}) {
    imu.end = e; uint8_t w = 0;
    if (!imuLe(0x75, &w, 1) || w == 0x00 || w == 0xFF) continue;   // WHO_AM_I (clones respondem outros valores)
    imuEscreve(0x6B, 0x00);        // acorda
    delay(5);
    imuEscreve(0x1A, 0x03);        // filtro 44 Hz
    imuEscreve(0x1B, 0x08);        // giro +-500 graus/s
    imuEscreve(0x1C, 0x08);        // aceleracao +-4 g
    imu.achado = true; imu.nZero = 0; imu.falhas = 0;
    return true;
  }
  return false;
}
// procura o giroscopio nos dois enderecos e com SDA/SCL nas duas ordens (fios trocados funcionam igual)
void imuProcura() {
  imu.achado = false; imu.pronto = false;
  for (uint8_t t = 0; t < 2; t++) {
    uint8_t fios = t ? !fiosI2C : fiosI2C;
    if (t || !fiosI2C) i2cLiga(fios);
    if (imuAchaEndereco()) {
      evento("info", "giroscopio achado (0x%02X, SDA D%d, SCL D%d)", imu.end, fios ? PINO_SCL : PINO_SDA, fios ? PINO_SDA : PINO_SCL);
      return;
    }
  }
  evento("info", "giroscopio nao encontrado (tentei SDA/SCL em D%d e D%d)", PINO_SDA, PINO_SCL);
}

void imuInicia() {
  i2cLiga(0);
  if (aj.imuLiga) imuProcura();
}

static float produto(const float* u, const float* v) { return u[0] * v[0] + u[1] * v[1] + u[2] * v[2]; }
static float tamanho(const float* v) { return sqrtf(produto(v, v)); }

// chamado no loop (cada ~5 ms). motoresLigados: o movimento esta mandando as esteiras girarem
void imuAtualiza(uint32_t agora, bool motoresLigados) {
  if (!aj.imuLiga) { imu.achado = imu.pronto = false; return; }
  if (!imu.achado) { if (passou(agora, imu.proximaBusca)) { imu.proximaBusca = agora + 5000; imuProcura(); } return; }
  if (agora - imu.ultLeitura < 4) return;
  float dt = imu.ultLeitura ? (agora - imu.ultLeitura) / 1000.0f : 0.005f;
  if (dt > 0.1f) dt = 0.1f;
  uint8_t b[14];
  if (!imuLe(0x3B, b, 14)) {
    if (++imu.falhas > 40) { imu.achado = imu.pronto = false; imu.proximaBusca = agora + 2000; evento("info", "giroscopio parou de responder"); }
    return;
  }
  imu.falhas = 0; imu.ultLeitura = agora;
  float gCru[3];
  for (int i = 0; i < 3; i++) {
    int16_t ra = (int16_t)((b[i * 2] << 8) | b[i * 2 + 1]);
    int16_t rg = (int16_t)((b[8 + i * 2] << 8) | b[9 + i * 2]);
    imu.a[i] = ra / 8192.0f;
    gCru[i] = rg / 65.5f;
    imu.g[i] = gCru[i] - imu.zero[i];
  }
  float ga = tamanho(imu.a);
  // parado = o giro e a aceleracao NAO VARIAM (o zero do giro de cada sensor pode passar de 5 graus/s
  // e muitos sensores medem a gravidade uns % errada: por isso nao da para olhar o valor, so a variacao)
  float varG = 0;
  for (int i = 0; i < 3; i++) { imu.gMed[i] += (gCru[i] - imu.gMed[i]) * 0.1f; varG = max(varG, fabsf(gCru[i] - imu.gMed[i])); }
  float varA = fabsf(ga - imu.aMed); imu.aMed += (ga - imu.aMed) * 0.1f;
  imu.vib += (varG + varA * 40 - imu.vib) * 0.05f;                       // esteiras girando fazem o sensor tremer
  if (imu.quieto) imu.vibRep += (imu.vib - imu.vibRep) * 0.01f;            // tremor normal com tudo parado
  bool agoraQuieto = !motoresLigados && varG < 2.5f && varA < 0.04f && (!imu.pronto || tamanho(imu.g) < 4.0f);
  if (agoraQuieto) { if (!imu.quietoDesde) imu.quietoDesde = agora; } else imu.quietoDesde = 0;
  imu.quieto = imu.quietoDesde && agora - imu.quietoDesde > 300;
  // aprende o zero do giro e o "para cima" enquanto esta quieto (rapido no comeco, devagar depois)
  if (imu.quieto) {
    float k = imu.nZero < 200 ? 0.05f : 0.002f;
    for (int i = 0; i < 3; i++) imu.zero[i] += (gCru[i] - imu.zero[i]) * k;
    imu.g1 += (ga - imu.g1) * k;
    imu.nZero++;
    if (!imu.pronto) { for (int i = 0; i < 3; i++) imu.cima[i] = imu.a[i] / ga; }   // comeco: o "para cima" e a gravidade de agora
    else if (imu.inclinacao < 12) { for (int i = 0; i < 3; i++) imu.cima[i] += (imu.a[i] / ga - imu.cima[i]) * 0.01f; float n = tamanho(imu.cima); for (int i = 0; i < 3; i++) imu.cima[i] /= n; }
    if (!imu.pronto && imu.nZero >= 200) { imu.pronto = true; evento("info", "giroscopio pronto (zero %.1f %.1f %.1f)", imu.zero[0], imu.zero[1], imu.zero[2]); }
  }
  // giro em volta do eixo vertical (+ = direita)
  imu.taxa = -produto(imu.g, imu.cima) * (aj.imuEscala / 1000.0f);
  if (imu.pronto && (fabsf(imu.taxa) > 0.4f || motoresLigados)) imu.rumo += imu.taxa * dt;
  // inclinacao e "me pegaram"
  imu.inclinacao = acosf(limita(produto(imu.a, imu.cima) / ga, -1, 1)) * 57.2958f;
  bool fora = imu.pronto && (imu.inclinacao > 35 || (!motoresLigados && (ga < 0.7f * imu.g1 || ga > 1.4f * imu.g1)));
  if (fora) { if (!imu.inclDesde) imu.inclDesde = agora; } else imu.inclDesde = 0;
  bool pego = imu.inclDesde && agora - imu.inclDesde > 250;
  if (pego != imu.pego) { imu.pego = pego; evento(pego ? "imu:pego" : "imu:chao", pego ? "fora do chao" : "de volta no chao"); }
}
bool imuUsavel() { return aj.imuLiga && imu.pronto; }
