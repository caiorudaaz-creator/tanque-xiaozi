// ============================================================================
// CONFERE: mandei as esteiras andarem; o giroscopio sentiu o movimento?
// Girando: tem que aparecer giro (graus/s). Reto: as esteiras fazem o sensor tremer.
// Se em 1,5 s nao aparece nada: evento "motor:parado" (motores sem forca, bateria fraca, fio solto ou preso).
// Movimento sozinho (andar, girar, passos, explorar) para; dirigindo pelo controle/app so avisa.
// ============================================================================
#pragma once
#include "movimento.h"

struct Confere { uint32_t desde = 0, ultAviso = 0, vezes = 0; float maxTaxa = 0, maxVib = 0; bool semEfeito = false; } conf;

void confereAtualiza(uint32_t agora) {
  float forca = (fabsf(mov.saiE) + fabsf(mov.saiD)) / 2, giro = (mov.saiE - mov.saiD) / 2;
  if (!imuUsavel() || imu.pego || forca < (fabsf(giro) > 0.3f ? 0.3f : 0.4f)) { conf.desde = 0; if (forca < 0.05f) conf.semEfeito = false; return; }
  if (!conf.desde) { conf.desde = agora; conf.maxTaxa = conf.maxVib = 0; }
  conf.maxTaxa = max(conf.maxTaxa, fabsf(imu.taxa)); conf.maxVib = max(conf.maxVib, imu.vib);
  if (agora - conf.desde < 1500) return;
  bool girando = fabsf(giro) > 0.3f;
  bool mexeu = conf.maxTaxa > (girando ? 12.0f : 25.0f) || (!girando && conf.maxVib > imu.vibRep + max(1.0f, imu.vibRep));
  conf.desde = agora; float mt = conf.maxTaxa, mv = conf.maxVib; conf.maxTaxa = conf.maxVib = 0;
  if (mexeu) { conf.semEfeito = false; return; }
  conf.semEfeito = true; conf.vezes++;
  if (agora - conf.ultAviso < 8000) return;
  conf.ultAviso = agora;
  evento("motor:parado", "mandei %s (forca %d%%) e o giroscopio nao sentiu nada (giro %.0f graus/s, tremor %.1f): motores sem forca, bateria, fio ou preso",
         girando ? "girar" : "andar", (int)(forca * 100), mt, mv);
  luzEmocao(desenhoAcha("triste"), 2500);
  if (mov.acao != DIRIGE && mov.acao != NADA) movPara("sem efeito");
}
