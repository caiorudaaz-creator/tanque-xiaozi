// ============================================================================
// CORPO: o que o acelerometro da placa sente, na hora (a ~200 leituras por segundo), mesmo sem celular:
//   imu:batida   tranco forte andando (bateu em algo) -> para o que estava fazendo sozinho
//   imu:pancada  tranco forte parado (alguem bateu nele)
//   imu:sacode   varios trancos seguidos parado (estao sacudindo)
//   imu:queda    quase sem gravidade por um instante (caindo)
// O rostinho de LED reage na hora; o app fala com a voz do XiaoZhi.
// Sensibilidade 1..3 em /corpo?sens= (fica salva na placa, separada da calibracao).
// ============================================================================
#pragma once
#include <Preferences.h>
#include "giroscopio.h"
#include "movimento.h"
#include "luzes.h"
#include "sonar.h"

struct Corpo {
  float aLP[3] = {0, 0, 1}; bool iniciado = false;
  float lin = 0, pico = 0;            // tranco agora (g, sem a gravidade); maior tranco desde a ultima leitura do app
  uint8_t sens = 2;
  uint32_t ultSacode = 0, ultLeitura = 0, quedaDesde = 0, ultQueda = 0, batidaEm = 0, ultEvento = 0, paradoDesde = 0;
  float batidaPico = 0, dir[3] = {0, 0, 0}; bool batidaAndando = false, acima = false;
  uint32_t trancos[6] = {0}; uint8_t ti = 0;
  uint32_t contagem[4] = {0};         // batida, pancada, sacode, queda
};
Corpo corpo;

void corpoCarrega() { Preferences p; p.begin("corpo", true); corpo.sens = (uint8_t)p.getUShort("sens", 2); p.end(); if (corpo.sens < 1 || corpo.sens > 3) corpo.sens = 2; }
void corpoSens(int s) { corpo.sens = limita(s, 1, 3); Preferences p; p.begin("corpo", false); p.putUShort("sens", corpo.sens); p.end(); }
// limiares em g: batida parado, batida andando, tranco de sacudida
static float corpoLim(int i) {
  static const float L[3][3] = {{1.3f, 1.6f, 0.65f}, {0.9f, 1.0f, 0.45f}, {0.6f, 0.8f, 0.32f}};
  return L[corpo.sens - 1][i];
}

static void corpoReage(const char* tipo, const char* desenho, const char* fmt, float v) {
  uint32_t agora = millis();
  if (agora - corpo.ultEvento < 700) return;      // um evento de cada vez
  corpo.ultEvento = agora;
  luzEmocao(desenhoAcha(desenho), 2500);
  evento(tipo, fmt, v);
}

// chamado no loop: so trabalha quando chegou leitura nova do giroscopio
void corpoAtualiza(uint32_t agora) {
  if (!imu.achado || imu.ultLeitura == corpo.ultLeitura) return;
  corpo.ultLeitura = imu.ultLeitura;
  if (!corpo.iniciado) { for (int i = 0; i < 3; i++) corpo.aLP[i] = imu.a[i]; corpo.iniciado = true; return; }
  float d[3];
  for (int i = 0; i < 3; i++) { corpo.aLP[i] += (imu.a[i] - corpo.aLP[i]) * 0.03f; d[i] = imu.a[i] - corpo.aLP[i]; }
  corpo.lin = sqrtf(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]);
  if (corpo.lin > corpo.pico) corpo.pico = corpo.lin;
  float ga = sqrtf(imu.a[0] * imu.a[0] + imu.a[1] * imu.a[1] + imu.a[2] * imu.a[2]);
  bool andando = movLigado();
  if (andando) corpo.paradoDesde = 0; else if (!corpo.paradoDesde) corpo.paradoDesde = agora;
  bool paradoMesmo = corpo.paradoDesde && agora - corpo.paradoDesde > 600;   // o tranco de frear nao conta

  // queda: quase sem gravidade por 100 ms
  if (ga < 0.35f * imu.g1) { if (!corpo.quedaDesde) corpo.quedaDesde = agora; } else corpo.quedaDesde = 0;
  if (corpo.quedaDesde && agora - corpo.quedaDesde > 100 && agora - corpo.ultQueda > 2000) {
    corpo.ultQueda = agora; corpo.batidaEm = 0; corpo.contagem[3]++;
    if (mov.acao != NADA) movPara("caindo");
    corpo.ultEvento = 0; corpoReage("imu:queda", "assustado", "caindo (%.2f g)", ga);
  }
  // sacudida: 4 trancos (subidas) em 1,5 s com as esteiras paradas
  // um tranco conta quando passa do limiar indo para um lado diferente do tranco anterior (vai e volta)
  if (corpo.lin > corpoLim(2)) {
    bool volta = !corpo.acima || d[0] * corpo.dir[0] + d[1] * corpo.dir[1] + d[2] * corpo.dir[2] < 0;
    if (volta) { corpo.trancos[corpo.ti] = agora; corpo.ti = (corpo.ti + 1) % 6; for (int i = 0; i < 3; i++) corpo.dir[i] = d[i]; }
    corpo.acima = true;
  } else if (corpo.lin < corpoLim(2) * 0.6f) corpo.acima = false;
  int n = 0; for (uint32_t t : corpo.trancos) if (t && agora - t < 1500) n++;
  if (n >= 4 && paradoMesmo && agora - corpo.ultSacode > 2500) {
    corpo.ultSacode = agora; memset(corpo.trancos, 0, sizeof(corpo.trancos)); corpo.batidaEm = 0; corpo.contagem[2]++;
    corpoReage("imu:sacode", "assustado", "sacudindo (%.1f g)", corpo.lin);
  }
  // batida/pancada: tranco forte; espera 250 ms para ver se nao era sacudida
  float limB = andando ? corpoLim(1) : corpoLim(0);
  bool sacudindo = n >= 2 || agora - corpo.ultSacode < 1500;   // o fim de uma sacudida nao e pancada
  if (corpo.lin > limB && !corpo.batidaEm && (andando || paradoMesmo) && !sacudindo) { corpo.batidaEm = agora; corpo.batidaPico = corpo.lin; corpo.batidaAndando = andando; }
  if (corpo.batidaEm) {
    if (corpo.lin > corpo.batidaPico) corpo.batidaPico = corpo.lin;
    int recentes = 0; for (uint32_t t : corpo.trancos) if (t && agora - t < 400) recentes++;
    if (agora - corpo.batidaEm > 250 && recentes >= 2 && agora - corpo.batidaEm < 1600) { /* trancos seguidos: pode ser sacudida, espera */ }
    else if (agora - corpo.batidaEm > 250) {
      corpo.batidaEm = 0;
      if (agora - corpo.ultQueda < 1500) return;          // o tombo depois da queda ja foi contado
      if (corpo.batidaAndando) {
        corpo.contagem[0]++;
        if (mov.acao == ANDA || mov.acao == GIRA || mov.acao == PASSOS || mov.acao == EXPLORA) movPara("batida");
        corpoReage("imu:batida", "assustado", sonar.ok && distancia() < 30 ? "bati de frente (%.1f g)" : "bati em algo (%.1f g)", corpo.batidaPico);
      } else { corpo.contagem[1]++; corpoReage("imu:pancada", "bravo", "pancada (%.1f g)", corpo.batidaPico); }
    }
  }
}
