// ============================================================================
// MOVIMENTO: o UNICO lugar que decide o que as esteiras fazem.
// Uma acao por vez (a nova substitui a anterior):
//   DIRIGE  - frente/giro continuos (app, controle, joystick). Para sozinho 0,6 s sem comando novo.
//   GIRA    - gira N graus em laco fechado pelo giroscopio (sem ele, pelo tempo calibrado).
//   ANDA    - anda reto um tempo/distancia, segurando o rumo pelo giroscopio.
//   PASSOS  - sequencia de passos (manobras, sacudida, dancinha) feita com GIRA/ANDA/PIVO/PAUSA.
//   EXPLORA - passeia sozinho desviando (botao START do controle).
// Por cima de tudo vem a seguranca: sensor de distancia, "me pegaram" e batida param ou freiam.
// ============================================================================
#pragma once
#include "motores.h"
#include "giroscopio.h"
#include "sonar.h"

enum TipoAcao { NADA, DIRIGE, GIRA, ANDA, PASSOS, EXPLORA };
const char* NOME_ACAO[] = {"parado", "dirige", "gira", "anda", "passos", "explora"};

enum TipoPasso : uint8_t { P_GIRA, P_ANDA, P_PIVO, P_PAUSA, P_FIM };
struct Passo { TipoPasso tipo; int16_t valor; uint16_t ms; };   // GIRA: graus | ANDA: % (neg = re) por ms | PIVO: % (+dir) por ms | PAUSA: ms

struct Movimento {
  TipoAcao acao = NADA;
  uint32_t vivoAte = 0, seqAcao = 0;
  // dirige: frente e giro (-1..1); com giroscopio, o giro vira velocidade de giro medida (uGiro corrige)
  float frente = 0, giro = 0, uGiro = 0;
  float rumoSegura = 0; bool segurando = false;
  // passos
  Passo passos[24]; uint8_t nPassos = 0, iPasso = 0; bool passoIniciado = false;
  // explora
  uint8_t explFase = 0;
  // saida (depois da rampa) e seguranca
  float saiE = 0, saiD = 0; float limFrente = 1; const char* motivo = "";
};
Movimento mov;

// sub-acao interna usada pelos passos e pelo explora (gira/anda sem trocar a acao principal)
struct Sub { TipoAcao tipo = NADA; float alvo = 0, u = 0, vel = 0, pivo = 0; uint32_t ate = 0, assenta = 0; int corr = 0; bool medido = false; };
Sub sub;

bool turbo = false;   // R1 segurado no controle: velocidade maxima enquanto segura
float fatorVel() { return turbo ? 1.0f : aj.velPadrao / 100.0f; }
void movTurbo(bool t) { if (t != turbo) { turbo = t; evento("info", "turbo %s", t ? "ligado" : "desligado"); } }
float rumoAtual() { return imu.rumo; }

void movTermina(const char* motivo) {
  if (mov.acao != NADA) evento("mov:fim", "%s (%s)", NOME_ACAO[mov.acao], motivo);
  mov.acao = NADA; sub.tipo = NADA; mov.frente = mov.giro = 0; mov.segurando = false; mov.motivo = motivo;
}
void movNova(TipoAcao a) {
  if (mov.acao != NADA && mov.acao != a) evento("mov:fim", "%s (substituido)", NOME_ACAO[mov.acao]);
  mov.acao = a; mov.seqAcao++; sub.tipo = NADA; mov.segurando = false; mov.motivo = "";
}

// ---------------------------------------------------------------- comandos
void movDirige(float frente, float giro) {
  frente = limita(frente, -1, 1); giro = limita(giro, -1, 1);
  if (mov.acao != DIRIGE) movNova(DIRIGE);
  if (fabsf(giro) > 0.05f || fabsf(frente) < 0.05f) mov.segurando = false;
  else if (!mov.segurando && imuUsavel()) { mov.segurando = true; mov.rumoSegura = rumoAtual(); }
  if (giro == 0 || sinal(giro) != sinal(mov.giro)) mov.uGiro = 0;
  mov.frente = frente; mov.giro = giro; mov.vivoAte = millis() + 600;
}
// tempo de giro sem giroscopio (pela calibracao; sem ela, um chute de 3 s por volta)
uint32_t msGiroSemImu(float graus) { float ms360 = aj.ms360 ? aj.ms360 : 3000; return (uint32_t)(fabsf(graus) / 360.0f * ms360); }
void subGira(float graus) {
  sub.tipo = GIRA; sub.medido = imuUsavel(); sub.corr = 0; sub.assenta = 0;
  sub.alvo = rumoAtual() + graus; sub.u = sinal(graus) * 0.25f;
  sub.ate = millis() + (sub.medido ? (uint32_t)(fabsf(graus) * 25) + 4000 : msGiroSemImu(graus));
  sub.pivo = sinal(graus);
}
void subAnda(float vel, uint32_t ms) { sub.tipo = ANDA; sub.vel = vel; sub.ate = millis() + ms; sub.alvo = rumoAtual(); sub.medido = imuUsavel(); }
void subPivo(float pivo, uint32_t ms) { sub.tipo = DIRIGE; sub.pivo = pivo; sub.ate = millis() + ms; }   // pivo: % (+ direita)
void subPausa(uint32_t ms) { sub.tipo = NADA; sub.ate = millis() + ms; }

void movGira(float graus) { movNova(GIRA); subGira(limita(graus, -1080, 1080)); }
void movAnda(float vel, uint32_t ms) { movNova(ANDA); subAnda(limita(vel, -1, 1), min(ms, (uint32_t)20000)); }
void movPassos(const Passo* p, uint8_t n) {
  movNova(PASSOS); mov.nPassos = min((int)n, 24); memcpy(mov.passos, p, mov.nPassos * sizeof(Passo)); mov.iPasso = 0; mov.passoIniciado = false;
}
void movExplora() { movNova(EXPLORA); mov.explFase = 0; }
void movPara(const char* motivo) { movTermina(motivo); mov.saiE = mov.saiD = 0; }

// manobras prontas
const Passo MAN_SACODE[] = {{P_PIVO, 75, 90}, {P_PIVO, -75, 90}, {P_PIVO, 75, 90}, {P_PIVO, -75, 90}, {P_PIVO, 75, 90}, {P_PIVO, -75, 90}};
const Passo MAN_ZIGUE[]  = {{P_GIRA, -30, 0}, {P_ANDA, 50, 700}, {P_GIRA, 60, 0}, {P_ANDA, 50, 700}, {P_GIRA, -60, 0}, {P_ANDA, 50, 700}, {P_GIRA, 30, 0}};
const Passo MAN_DANCA[]  = {{P_GIRA, 30, 0}, {P_GIRA, -60, 0}, {P_GIRA, 30, 0}, {P_ANDA, 45, 300}, {P_ANDA, -45, 300}, {P_PAUSA, 0, 200}, {P_GIRA, 360, 0}, {P_GIRA, -30, 0}, {P_GIRA, 30, 0}};
const Passo MAN_TREME[]  = {{P_PIVO, 45, 120}, {P_PIVO, -45, 120}};
bool movManobra(const String& n) {
  if (n == "sacode") movPassos(MAN_SACODE, 6);
  else if (n == "zigue") movPassos(MAN_ZIGUE, 7);
  else if (n == "danca") movPassos(MAN_DANCA, 9);
  else if (n == "treme") movPassos(MAN_TREME, 2);
  else return false;
  return true;
}

// ---------------------------------------------------------------- controle de cada sub-acao
// gira: controla a VELOCIDADE do giro (graus/s) pelo giroscopio, mais devagar perto do alvo; confere no fim e corrige
bool rodaGira(uint32_t agora, float dt, float& esq, float& dir) {
  if (!sub.medido) {                                  // sem giroscopio: pelo tempo
    if (passou(agora, sub.ate)) return true;
    float u = 0.55f * sub.pivo; esq = u; dir = -u; return false;
  }
  float err = sub.alvo - rumoAtual();               // rumo acumulado: 360 e uma volta inteira (nao 0)
  if (passou(agora, sub.ate)) { evento("info", "giro: tempo esgotado, faltaram %.0f graus", err); return true; }
  if (sub.assenta) {                                  // parou: espera assentar e confere
    if (!passou(agora, sub.assenta)) return false;
    sub.assenta = 0;
    if (fabsf(err) <= 3 || sub.corr >= 2) return true;
    sub.corr++; sub.u = sinal(err) * 0.2f;           // corrige o que faltou (ou passou)
  }
  float embalo = fabsf(imu.taxa) * 0.10f;            // o que ainda vai girar depois de cortar (inercia)
  if (fabsf(err) <= max(1.5f, embalo) || (sub.u != 0 && sinal(err) != sinal(sub.u) && fabsf(err) < 20)) {
    sub.u = 0; sub.assenta = agora + 250; return false;
  }
  float taxaMax = 40 + 140 * fatorVel();              // graus/s
  float alvoTaxa = sinal(err) * limita(fabsf(err) * 2.5f, 15, taxaMax);
  sub.u += (alvoTaxa - imu.taxa) * 0.008f * dt;       // integra o erro de velocidade: a forca se ajusta sozinha ao chao e a bateria
  sub.u = limita(sub.u, -1, 1);
  if (sinal(sub.u) != sinal(err)) sub.u = sinal(err) * 0.05f;
  esq = sub.u; dir = -sub.u;
  return false;
}
// anda reto: segura o rumo pelo giroscopio (sem ele, usa o trim)
void retoComRumo(float vel, float rumoAlvo, bool medido, float& esq, float& dir) {
  float corr = 0;
  if (medido) corr = limita(difAngulo(rumoAlvo, rumoAtual()) * 0.03f, -0.3f, 0.3f);
  else corr = aj.trim / 100.0f;
  // (6.5) de re a correcao e a mesma: girar para a direita e sempre esquerda > direita. A 6.4 invertia aqui.
  esq = vel + corr; dir = vel - corr;
}
bool rodaSub(uint32_t agora, float dt, float& esq, float& dir) {   // true = terminou
  switch (sub.tipo) {
    case GIRA: return rodaGira(agora, dt, esq, dir);
    case ANDA: if (passou(agora, sub.ate)) return true; retoComRumo(sub.vel * fatorVel(), sub.alvo, sub.medido, esq, dir); return false;
    case DIRIGE: if (passou(agora, sub.ate)) return true; esq = sub.pivo / 100.0f; dir = -sub.pivo / 100.0f; return false;   // pivo
    default: return passou(agora, sub.ate);
  }
}

// ---------------------------------------------------------------- odometria: onde o tanque acha que esta (cm), rumo 0 = para onde estava ao ligar
// velocidade estimada pela tabela medida (cm/s a 100%); sem tabela, 40 cm/s. Rumo do giroscopio; sem ele, estimado pelo tempo de 360.
struct Odometria { float x = 0, y = 0, rumoSemImu = 0; } odo;
float cmsMaximo() { return (aj.cmsVel[3] > 0 ? aj.cmsVel[3] : 40) * (aj.velMax / 100.0f); }
float odoRumo() { return imuUsavel() ? imu.rumo : odo.rumoSemImu; }
void odoAtualiza(float dt) {
  float v = (mov.saiE + mov.saiD) / 2 * cmsMaximo();
  if (!imuUsavel()) odo.rumoSemImu += (mov.saiE - mov.saiD) / 2 * 360.0f / ((aj.ms360 ? aj.ms360 : 3000) / 1000.0f) * dt;
  float r = odoRumo() * 3.14159265f / 180;
  odo.x += sinf(r) * v * dt; odo.y += cosf(r) * v * dt;
}
void odoZera() { odo.x = odo.y = 0; }

// ---------------------------------------------------------------- loop do movimento
void movAtualiza(uint32_t agora, float dt) {
  float esq = 0, dir = 0;
  switch (mov.acao) {
    case NADA: break;
    case DIRIGE: {
      if (passou(agora, mov.vivoAte)) { movTermina("sem comando"); break; }
      float f = mov.frente * fatorVel(), g = mov.giro * (0.35f + 0.65f * fatorVel());
      if (mov.segurando && imuUsavel()) g = limita(difAngulo(mov.rumoSegura, rumoAtual()) * 0.03f, -0.3f, 0.3f);
      else if (mov.giro != 0 && imuUsavel()) {           // giro pedido = velocidade de giro (graus/s): vence o atrito de girar parado
        float alvoTaxa = mov.giro * (40 + 140 * fatorVel());
        mov.uGiro = limita(mov.uGiro + (alvoTaxa - imu.taxa) * 0.025f * dt, -0.7f, 0.7f);
        g = limita(g + mov.uGiro, -1, 1);
      }
      esq = f + g; dir = f - g;
      float m = max(fabsf(esq), fabsf(dir)); if (m > 1) { esq /= m; dir /= m; }
      break;
    }
    case GIRA: if (rodaSub(agora, dt, esq, dir)) { esq = dir = 0; movTermina("girou"); } break;
    case ANDA: if (rodaSub(agora, dt, esq, dir)) { esq = dir = 0; movTermina("andou"); } break;
    case PASSOS: {
      if (!mov.passoIniciado) {
        if (mov.iPasso >= mov.nPassos) { movTermina("terminou"); break; }
        const Passo& p = mov.passos[mov.iPasso];
        if (p.tipo == P_GIRA) subGira(p.valor);
        else if (p.tipo == P_ANDA) subAnda(p.valor / 100.0f, p.ms);
        else if (p.tipo == P_PIVO) subPivo(p.valor, p.ms);
        else subPausa(p.ms);
        mov.passoIniciado = true;
      }
      if (rodaSub(agora, dt, esq, dir)) { esq = dir = 0; mov.iPasso++; mov.passoIniciado = false; }
      break;
    }
    case EXPLORA: {
      float d = distancia();
      if (mov.explFase == 0) {                                    // anda desviando
        if (d < aj.distPara + 15) { mov.explFase = 1; subGira((random(2) ? 1 : -1) * (90 + random(60))); }
        else { if (sub.tipo != ANDA) subAnda(0.7f, 60000); rodaSub(agora, dt, esq, dir); }
      } else if (rodaSub(agora, dt, esq, dir)) { mov.explFase = 0; sub.tipo = NADA; }
      break;
    }
  }
  // ---- seguranca: nada anda para frente perto de obstaculo; perto, anda devagar
  float d = distancia(), fr = (esq + dir) / 2;
  mov.limFrente = 1;
  if (fr > 0.05f && sonar.ok) {
    if (d < aj.distPara) mov.limFrente = 0;
    else if (d < aj.distLento) mov.limFrente = limita((d - aj.distPara) / (float)(aj.distLento - aj.distPara), 0.35f, 1);
    if (mov.limFrente < 1) {
      float gi = (esq - dir) / 2, f2 = fr * mov.limFrente;
      esq = f2 + gi; dir = f2 - gi;
      if (mov.limFrente == 0 && (mov.acao == ANDA || (mov.acao == PASSOS && sub.tipo == ANDA))) { movTermina("obstaculo"); esq = dir = 0; evento("obstaculo", "parei: obstaculo a %.0f cm", d); }
    }
  }
  if (imu.pego && mov.acao != NADA) { movTermina("pego"); esq = dir = 0; }
  // ---- rampa (sem tranco); parar e na hora; giro medido nao passa pela rampa (o laco ja e suave)
  float passo = 4.0f * dt;
  bool direto = (mov.acao == GIRA) || (sub.tipo == GIRA) || (sub.tipo == DIRIGE && mov.acao == PASSOS);
  if (esq == 0 || direto) mov.saiE = esq; else mov.saiE += limita(esq - mov.saiE, -passo, passo);
  if (dir == 0 || direto) mov.saiD = dir; else mov.saiD += limita(dir - mov.saiD, -passo, passo);
  motoresAplica(mov.saiE, mov.saiD, agora);
  odoAtualiza(dt);
}
bool movLigado() { return mov.saiE != 0 || mov.saiD != 0; }
