// ============================================================================
// CONTROLE DE PS3 (chega pelo ESP32-CAM no fio serial; o programa do CAM nao muda)
// Quadro de 20 bytes: A5 5A | conectado | lx ly rx ry | l2 r2 | botoes (4) | ax ay az (2 cada) | soma
// Linhas de texto do CAM: "#MAC xx:xx:xx:xx:xx:xx". Para o CAM: "P1".."P4" luzes, "V<forca>,<ms>" vibra, "M<endereco>".
// Botoes: analogico direito anda | esquerdo sobe/desce o rosto | R1/R2 velocidade | L2 para tudo | L1 ouvir
//         O para | setas esq/dir reprova/aprova | cima dancinha | baixo zigue-zague | L3 gira 360 | R3 rosto no meio
//         START passeia sozinho | X fala | SELECT jokenpo | quadrado modo bebe | triangulo careta | PS segue voce
// Os botoes que sao do app viram eventos em /eventos ("ps3:ouvir", "ps3:parar"...).
// ============================================================================
#pragma once
#include "movimento.h"
#include "rosto.h"
#include "luzes.h"

HardwareSerial Cam(1);
enum { B_X, B_O, B_QUAD, B_TRI, B_L1, B_R1, B_ESQ, B_DIR, B_CIMA, B_BAIXO, B_START, B_SELECT, B_PS, B_L3, B_R3, B_L2, B_R2 };

struct Controle {
  bool camVivo = false, conectado = false; String mac = "f8:2f:a8:7b:13:56";
  int8_t lx = 0, ly = 0, rx = 0, ry = 0; uint32_t segura = 0, ultQuadro = 0, quadros = 0, erros = 0, usouEm = 0;
  int16_t ax = 0, ay = 0, az = 0; float sacode = 0;
};
Controle pad;

void controleInicia() { Cam.begin(115200, SERIAL_8N1, PINO_CAM_RX, PINO_CAM_TX); }
void camManda(const char* t) { if (pad.camVivo) Cam.print(t); }
void padLuzes() { int n = aj.velPadrao >= 90 ? 4 : aj.velPadrao >= 70 ? 3 : aj.velPadrao >= 50 ? 2 : 1; char b[6]; snprintf(b, sizeof(b), "P%d\n", n); camManda(b); }
void padVibra(int forca, int ms) { char b[20]; snprintf(b, sizeof(b), "V%d,%d\n", forca, ms); camManda(b); }
static float zona(int v) { float f = v / 128.0f; if (fabsf(f) < 0.12f) return 0; return limita((f - sinal(f) * 0.12f) / 0.88f, -1, 1); }

void mudaVelocidade(int v) { aj.velPadrao = limita(v, 20, 100); ajustesSalva(); padLuzes(); evento("vel", "velocidade %d%%", aj.velPadrao); }

void aoBotoes(uint32_t novos) {
  auto tem = [&](int b) { return (novos >> b) & 1; };
  if (tem(B_L2)) { movPara("L2"); rostoMeio(); evento("ps3:parar", "L2: para tudo"); }
  if (tem(B_O)) { movPara("controle"); evento("ps3:para", "O: para"); }
  if (tem(B_L1)) evento("ps3:ouvir", "L1: ouvir");
  if (tem(B_X)) evento("ps3:fala", "X: falar");
  if (tem(B_R1)) mudaVelocidade(aj.velPadrao + 10);
  if (tem(B_R2)) mudaVelocidade(aj.velPadrao - 10);
  if (tem(B_ESQ)) evento("ps3:reprova", "reprovou");
  if (tem(B_DIR)) evento("ps3:aprova", "aprovou");
  if (tem(B_CIMA)) movManobra("danca");
  if (tem(B_BAIXO)) movManobra("zigue");
  if (tem(B_L3)) movGira(360);
  if (tem(B_R3)) rostoMeio();
  if (tem(B_START)) { if (mov.acao == EXPLORA) movPara("START"); else movExplora(); }
  if (tem(B_SELECT)) evento("ps3:jokenpo", "SELECT: jokenpo");
  if (tem(B_QUAD)) evento("ps3:bebe", "quadrado: modo bebe");
  if (tem(B_TRI)) { luzEmocao(desenhoAcha("rindo"), 2000); evento("ps3:careta", "triangulo: careta"); }
  if (tem(B_PS)) evento("ps3:segue", "PS: segue voce");
}

void aoQuadro(const uint8_t* q, uint32_t agora) {
  if (!pad.camVivo) { pad.camVivo = true; evento("info", "ESP32-CAM do controle encontrado"); }
  pad.ultQuadro = agora; pad.quadros++;
  bool con = q[2] & 1;
  if (con != pad.conectado) { pad.conectado = con; evento(con ? "ps3:conectou" : "ps3:saiu", con ? "controle conectado" : "controle desconectado"); if (con) padLuzes(); }
  pad.lx = (int8_t)q[3]; pad.ly = (int8_t)q[4]; pad.rx = (int8_t)q[5]; pad.ry = (int8_t)q[6];
  uint32_t b = con ? ((uint32_t)q[9] | ((uint32_t)q[10] << 8) | ((uint32_t)q[11] << 16) | ((uint32_t)q[12] << 24)) : 0;
  int16_t ax = (int16_t)(q[13] | (q[14] << 8)), ay = (int16_t)(q[15] | (q[16] << 8)), az = (int16_t)(q[17] | (q[18] << 8));
  if (pad.ax || pad.ay || pad.az) pad.sacode = pad.sacode * 0.92f + min((float)(abs(ax - pad.ax) + abs(ay - pad.ay) + abs(az - pad.az)), 400.0f);
  pad.ax = ax; pad.ay = ay; pad.az = az;
  uint32_t novos = b & ~pad.segura; pad.segura = b;
  if (novos) aoBotoes(novos);
  if (!con) return;
  // analogicos: so mandam quando estao fora do centro (o app tambem pode dirigir)
  float x = zona(pad.rx), y = -zona(pad.ry), cab = -zona(pad.ly);
  if (x || y) { movDirige(y, x); pad.usouEm = agora; }
  else if (agora - pad.usouEm < 150 && mov.acao == DIRIGE) movDirige(0, 0);
  if (cab) rostoPara(rostoPos() + cab * 4);
  if (pad.sacode > 1500) { pad.sacode = 0; luzEmocao(desenhoAcha("assustado"), 2500); padVibra(60, 500); evento("ps3:tonto", "sacudiram o controle"); }
}

void controleAtualiza(uint32_t agora) {
  static uint8_t q[20]; static uint8_t n = 0; static char lin[32]; static uint8_t ln = 0;
  int lidos = 0;
  while (Cam.available() && lidos++ < 400) {
    uint8_t c = Cam.read();
    if (n == 0) {
      if (c == 0xA5) { q[n++] = c; continue; }
      if (c == '\n') { lin[ln] = 0; if (ln == 22 && !strncmp(lin, "#MAC ", 5)) pad.mac = String(lin + 5); ln = 0; }
      else if (c >= 32 && c < 127 && ln < sizeof(lin) - 1) lin[ln++] = c; else ln = 0;
      continue;
    }
    if (n == 1) { if (c == 0x5A) q[n++] = c; else n = (c == 0xA5) ? 1 : 0; continue; }
    q[n++] = c;
    if (n == 20) {
      n = 0; uint8_t soma = 0x33; for (int i = 2; i < 19; i++) soma += q[i];
      if (soma == q[19]) aoQuadro(q, agora); else pad.erros++;
    }
  }
  if (pad.camVivo && agora - pad.ultQuadro > 400) {
    pad.camVivo = false; if (pad.conectado) { pad.conectado = false; evento("ps3:saiu", "controle desconectado"); }
    pad.segura = 0; if (mov.acao == DIRIGE && agora - pad.usouEm < 1000) movPara("controle sumiu");
  }
}
