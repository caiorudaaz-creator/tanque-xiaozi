// ============================================================================
// CONTROLE DE PS3 (chega pelo ESP32-CAM no fio serial; o programa do CAM nao muda)
// Quadro de 20 bytes: A5 5A | conectado | lx ly rx ry | l2 r2 | botoes (4) | ax ay az (2 cada) | soma
// Linhas de texto do CAM: "#MAC xx:xx:xx:xx:xx:xx". Para o CAM: "P1".."P4" luzes, "V<forca>,<ms>" vibra, "M<endereco>".
// Analogicos: ESQUERDO dirige | DIREITO: cima/baixo sobe e desce o rosto, lados viram o olhar
// Gatilhos: R2 acelera e L2 freia/da re, de leve (pela pressao)
// Botoes (mapa padrao, trocavel no app em /ps3/mapa; fica salvo na placa):
//   X segue voce | O para tudo | quadrado dancinha | triangulo busca pessoa | L1 segura para falar | R1 turbo (segurando)
//   setas cima/baixo distancia minima +-5 cm | setas esq/dir troca a expressao | START sozinho (explora) liga/desliga
//   SELECT marca o alvo (o que esta no meio da camera) e segue centralizando | PS baba | L3 buzina | R3 rosto no meio
//   L1 + X tambem marca o alvo | L1 + O volta para a base | L1 + SELECT jogos
// Girar o analogico sem parar = tonto | vai e volta rapido = bravo | sacudir o controle = assustado
// Todo botao vira evento "ps3:<acao>" em /eventos; o que a placa sabe fazer sozinha ela faz (sem celular tambem).
// ============================================================================
#pragma once
#include <Preferences.h>
#include "movimento.h"
#include "rosto.h"
#include "luzes.h"

HardwareSerial Cam(1);
enum { B_X, B_O, B_QUAD, B_TRI, B_L1, B_R1, B_ESQ, B_DIR, B_CIMA, B_BAIXO, B_START, B_SELECT, B_PS, B_L3, B_R3, B_L2, B_R2, N_BOTOES };
const char* NOME_BOTAO[N_BOTOES] = {"X", "O", "QUADRADO", "TRIANGULO", "L1", "R1", "ESQ", "DIR", "CIMA", "BAIXO", "START", "SELECT", "PS", "L3", "R3", "L2", "R2"};
enum { A_NADA, A_PARAR, A_OUVIR, A_SEGUE, A_DANCA, A_BUSCA, A_DIST_MAIS, A_DIST_MENOS, A_EXPR_PROX, A_EXPR_ANT, A_AUTONOMO, A_JOGOS, A_BABA,
       A_BUZINA, A_ROSTO_MEIO, A_TURBO, A_ZIGUE, A_GIRA360, A_SACODE, A_CARETA, A_APROVA, A_REPROVA, A_BASE, A_GUARDA_ALVO, A_VEL_MAIS, A_VEL_MENOS, N_ACOES };
const char* NOME_ACAO_PS3[N_ACOES] = {"nada", "parar", "ouvir", "segue", "danca", "busca", "distMais", "distMenos", "exprProx", "exprAnt", "autonomo", "jogos", "baba",
       "buzina", "rostoMeio", "turbo", "zigue", "gira360", "sacode", "careta", "aprova", "reprova", "base", "guardaAlvo", "velMais", "velMenos"};
const uint8_t MAPA_PADRAO[N_BOTOES] = {A_SEGUE, A_PARAR, A_DANCA, A_BUSCA, A_OUVIR, A_TURBO, A_EXPR_ANT, A_EXPR_PROX, A_DIST_MAIS, A_DIST_MENOS,
       A_AUTONOMO, A_GUARDA_ALVO, A_BABA, A_BUZINA, A_ROSTO_MEIO, A_NADA, A_NADA};
uint8_t mapaPs3[N_BOTOES], mapaL1[N_BOTOES];   // mapaL1: segurando L1 + outro botao

struct Controle {
  bool camVivo = false, conectado = false; String mac = "f8:2f:a8:7b:13:56";
  int8_t lx = 0, ly = 0, rx = 0, ry = 0; uint8_t l2 = 0, r2 = 0; uint32_t segura = 0, ultQuadro = 0, quadros = 0, erros = 0, usouEm = 0;
  int16_t ax = 0, ay = 0, az = 0; float sacode = 0, olhar = 0; bool combo = false; uint8_t expr = 0;
};
Controle pad;

void mapaPadrao() { memcpy(mapaPs3, MAPA_PADRAO, N_BOTOES); memset(mapaL1, A_NADA, N_BOTOES); mapaL1[B_X] = A_GUARDA_ALVO; mapaL1[B_O] = A_BASE; mapaL1[B_SELECT] = A_JOGOS; }
void mapaSalva() { Preferences p; p.begin("ps3", false); p.putBytes("mapa", mapaPs3, N_BOTOES); p.putBytes("l1", mapaL1, N_BOTOES); p.end(); }
void mapaCarrega() {
  mapaPadrao(); Preferences p; p.begin("ps3", true);
  if (p.getBytesLength("mapa") == N_BOTOES && p.getBytesLength("l1") == N_BOTOES) { p.getBytes("mapa", mapaPs3, N_BOTOES); p.getBytes("l1", mapaL1, N_BOTOES); }
  p.end();
  for (int i = 0; i < N_BOTOES; i++) { if (mapaPs3[i] >= N_ACOES) mapaPs3[i] = A_NADA; if (mapaL1[i] >= N_ACOES) mapaL1[i] = A_NADA; }
}
int botaoAcha(const String& n) { for (int i = 0; i < N_BOTOES; i++) if (n == NOME_BOTAO[i]) return i; return -1; }
int acaoPs3Acha(const String& n) { for (int i = 0; i < N_ACOES; i++) if (n == NOME_ACAO_PS3[i]) return i; return -1; }
String mapaJson() {
  String s = "{\"acoes\":["; for (int i = 0; i < N_ACOES; i++) { if (i) s += ','; s += '"'; s += NOME_ACAO_PS3[i]; s += '"'; }
  s += "],\"mapa\":{"; for (int i = 0; i < N_BOTOES; i++) { if (i) s += ','; s += '"'; s += NOME_BOTAO[i]; s += "\":\""; s += NOME_ACAO_PS3[mapaPs3[i]]; s += '"'; }
  s += "},\"l1\":{"; for (int i = 0; i < N_BOTOES; i++) { if (i) s += ','; s += '"'; s += NOME_BOTAO[i]; s += "\":\""; s += NOME_ACAO_PS3[mapaL1[i]]; s += '"'; }
  return s + "}}";
}

void controleInicia() { mapaCarrega(); Cam.begin(115200, SERIAL_8N1, PINO_CAM_RX, PINO_CAM_TX); }
void camManda(const char* t) { if (pad.camVivo) Cam.print(t); }
void padLuzes() { int n = aj.velPadrao >= 90 ? 4 : aj.velPadrao >= 70 ? 3 : aj.velPadrao >= 50 ? 2 : 1; char b[6]; snprintf(b, sizeof(b), "P%d\n", n); camManda(b); }
void padVibra(int forca, int ms) { char b[20]; snprintf(b, sizeof(b), "V%d,%d\n", forca, ms); camManda(b); }
static float zona(int v) { float f = v / 128.0f; if (fabsf(f) < 0.12f) return 0; return limita((f - sinal(f) * 0.12f) / 0.88f, -1, 1); }
static float gatilho(uint8_t v) { float f = v / 255.0f; return f < 0.08f ? 0 : (f - 0.08f) / 0.92f; }

void mudaVelocidade(int v) { aj.velPadrao = limita(v, 20, 100); ajustesSalva(); padLuzes(); evento("vel", "velocidade %d%%", aj.velPadrao); }
void mudaDistancia(int cm) {
  aj.distPara = limita(cm, 8, 100); aj.distLento = min(200, aj.distPara + 30); ajustesSalva();
  padVibra(40, 120); evento("dist", "distancia minima %d cm", aj.distPara);
}
const char* EXPRESSOES[] = {"feliz", "bravo", "surpresa", "triste", "rindo", "piscadinha", "curioso", "sono", "amor", "assustado"};
const int N_EXPR = sizeof(EXPRESSOES) / sizeof(EXPRESSOES[0]);

// uma acao do mapa: a placa faz o que sabe e sempre avisa o app ("ps3:<acao>")
void ps3Acao(int a, bool solta) {
  if (a == A_NADA) return;
  if (solta) {                                       // soltou o botao: so importa para segurar-falar e turbo
    if (a == A_OUVIR) evento("ps3:ouvirFim", "soltou: parar de ouvir");
    if (a == A_TURBO) movTurbo(false);
    return;
  }
  char tipo[16]; snprintf(tipo, sizeof(tipo), "ps3:%s", NOME_ACAO_PS3[a]);
  switch (a) {
    case A_PARAR: movPara("controle"); rostoMeio(); break;
    case A_DANCA: movManobra("danca"); break;
    case A_ZIGUE: movManobra("zigue"); break;
    case A_SACODE: movManobra("sacode"); break;
    case A_GIRA360: movGira(360); break;
    case A_ROSTO_MEIO: rostoMeio(); break;
    case A_TURBO: movTurbo(true); break;
    case A_AUTONOMO: if (mov.acao == EXPLORA) { movPara("START"); evento(tipo, "sozinho: desligado"); return; } movExplora(); evento(tipo, "sozinho: ligado"); return;
    case A_DIST_MAIS: mudaDistancia(aj.distPara + 5); evento(tipo, "distancia minima %d cm", aj.distPara); return;
    case A_DIST_MENOS: mudaDistancia(aj.distPara - 5); evento(tipo, "distancia minima %d cm", aj.distPara); return;
    case A_VEL_MAIS: mudaVelocidade(aj.velPadrao + 10); break;
    case A_VEL_MENOS: mudaVelocidade(aj.velPadrao - 10); break;
    case A_EXPR_PROX: case A_EXPR_ANT:
      pad.expr = (pad.expr + (a == A_EXPR_PROX ? 1 : N_EXPR - 1)) % N_EXPR;
      luzEmocao(desenhoAcha(EXPRESSOES[pad.expr]), 4000); evento(tipo, "%s", EXPRESSOES[pad.expr]); return;
    case A_BUZINA: luzEmocao(desenhoAcha("rindo"), 1500); padVibra(80, 200); break;
    case A_CARETA: luzEmocao(desenhoAcha("rindo"), 2000); break;
  }
  evento(tipo, "botao: %s", NOME_ACAO_PS3[a]);
}

void aoBotoes(uint32_t novos, uint32_t soltos) {
  bool l1 = (pad.segura >> B_L1) & 1;
  for (int b = 0; b < N_BOTOES; b++) {
    if ((novos >> b) & 1) {
      if (b != B_L1 && l1 && mapaL1[b] != A_NADA) {     // combinacao com L1
        if (!pad.combo && mapaPs3[B_L1] == A_OUVIR) evento("ps3:ouvirNao", "L1 era combinacao");
        pad.combo = true; ps3Acao(mapaL1[b], false);
      } else ps3Acao(mapaPs3[b], false);
    }
    if ((soltos >> b) & 1) {
      if (b == B_L1 && pad.combo) { pad.combo = false; continue; }
      ps3Acao(mapaPs3[b], true);
    }
  }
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
  pad.l2 = q[7]; pad.r2 = q[8];
  uint32_t novos = b & ~pad.segura, soltos = pad.segura & ~b;
  if (novos & (1u << B_L1)) pad.combo = false;
  pad.segura = b;
  if (novos || soltos) aoBotoes(novos, soltos);
  if (!con) return;
  // analogicos: so mandam quando estao fora do centro (o app tambem pode dirigir)
  float x = zona(pad.lx), y = -zona(pad.ly), cab = -zona(pad.ry);
  pad.olhar = zona(pad.rx);
  y = limita(y + gatilho(pad.r2) - gatilho(pad.l2), -1, 1);   // R2 acelera, L2 freia / re (de leve, pela pressao)
  // reacoes (como na placa v5): girar sem parar > 3 s = tonto; vai e volta 4 vezes em 2 s = bravo
  static uint32_t giraDesde = 0, pausaAte = 0, ultReacao = 0, trocas[6] = {0}; static uint8_t ti = 0; static int8_t ultSinal = 0;
  if (fabsf(x) > 0.6f && fabsf(y) < 0.35f) { if (!giraDesde) giraDesde = agora; } else giraDesde = 0;
  int8_t sn = y > 0.5f ? 1 : y < -0.5f ? -1 : 0;
  if (sn && sn != ultSinal) { if (ultSinal) { trocas[ti] = agora; ti = (ti + 1) % 6; } ultSinal = sn; }
  int nTrocas = 0; for (uint32_t t : trocas) if (t && agora - t < 2000) nTrocas++;
  if (agora - ultReacao > 6000) {
    bool tonto = giraDesde && agora - giraDesde > 3000, bravo = nTrocas >= 4;
    if (tonto || bravo) {
      ultReacao = agora; pausaAte = agora + (tonto ? 2500 : 3000); giraDesde = 0; memset(trocas, 0, sizeof(trocas));
      movPara(tonto ? "tonto" : "bravo");
      luzEmocao(desenhoAcha(tonto ? "assustado" : "bravo"), 3000); padVibra(tonto ? 60 : 100, 600);
      evento(tonto ? "ps3:tonto" : "ps3:bravo", tonto ? "girou demais: tonto" : "vai e volta: bravo");
    }
  }
  if ((int32_t)(agora - pausaAte) < 0) x = y = 0;   // tonto/bravo: ignora o analogico um pouquinho
  if (x || y) { movDirige(y, x); pad.usouEm = agora; }
  else if (agora - pad.usouEm < 150 && mov.acao == DIRIGE) movDirige(0, 0);
  if (cab) rostoPara(rostoPos() + cab * 4);
  if (fabsf(pad.olhar) > 0.3f) luzOlhar(pad.olhar > 0 ? 1 : -1, 300);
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
    pad.camVivo = false; movTurbo(false); if (pad.conectado) { pad.conectado = false; evento("ps3:saiu", "controle desconectado"); }
    pad.segura = 0; if (mov.acao == DIRIGE && agora - pad.usouEm < 1000) movPara("controle sumiu");
  }
}
