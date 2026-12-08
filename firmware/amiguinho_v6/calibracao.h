// ============================================================================
// CALIBRACAO: os testes que a placa faz sozinha. O passo a passo (o que pedir para a pessoa,
// o que perguntar, o que salvar) fica no app; a placa so executa e mede.
//   sentido  - gira uma esteira para frente 0,8 s (a pessoa diz se foi para frente)
//   forca    - sobe o PWM de uma esteira devagar ate o giroscopio sentir o tanque girar => forca minima
//   velocidade - de frente para uma parede (1 a 2,5 m): anda a 25/50/75/100% e mede cm/s pelo sensor
//   giro     - gira com forca fixa e mede quanto tempo leva uma volta (para quando nao houver giroscopio)
//   pwm      - PWM direto numa esteira (forca minima sem giroscopio: a pessoa diz quando mexeu)
// Enquanto testa, o movimento fica parado; qualquer comando de movimento ou /para cancela.
// ============================================================================
#pragma once
#include "movimento.h"

struct Calib {
  char teste[12] = ""; uint8_t fase = 0; bool esquerda = true; float pct = 0;
  uint32_t ini = 0, ate = 0, faseIni = 0; float d0 = 0, rumo0 = 0; uint8_t idx = 0;
  char msg[80] = ""; int32_t resultado = -1; bool fim = true;
};
Calib cal;

bool calAtiva() { return !cal.fim; }
void calFim(const char* msg, int32_t res) {
  cal.fim = true; cal.resultado = res; strncpy(cal.msg, msg, sizeof(cal.msg) - 1);
  motoresAplica(0, 0, millis()); evento("cal:fim", "%s: %s", cal.teste, msg);
}
void calCancela(const char* porque) { if (!cal.fim) calFim(porque, -1); }
bool calInicia(const String& t, bool esquerda, float pct) {
  movPara("calibracao");
  strncpy(cal.teste, t.c_str(), sizeof(cal.teste) - 1); cal.teste[sizeof(cal.teste) - 1] = 0;
  cal.fase = 0; cal.esquerda = esquerda; cal.pct = pct; cal.ini = cal.faseIni = millis(); cal.idx = 0;
  cal.resultado = -1; cal.fim = false; cal.d0 = 0; cal.rumo0 = imu.rumo; snprintf(cal.msg, sizeof(cal.msg), "testando");
  if (t == "forca" && !imuUsavel()) { calFim("precisa do giroscopio (use o teste pwm)", -1); return false; }
  if (t == "velocidade" && (!sonar.ok || distancia() < 90 || distancia() > 260)) { calFim("ponha o tanque de frente para uma parede, entre 1 e 2,5 m", -1); return false; }
  evento("cal:ini", "%s %s", cal.teste, esquerda ? "esq" : "dir");
  return true;
}

void calAtualiza(uint32_t agora) {
  if (cal.fim) return;
  String t = cal.teste;
  uint32_t dtf = agora - cal.faseIni;
  if (t == "sentido") {
    if (dtf < 800) motorTesteDireto(cal.esquerda, 60); else calFim("pronto", 0);
  } else if (t == "pwm") {                    // fica no PWM pedido ate 4 s (o app manda de novo para continuar)
    if (dtf < 4000) motorTesteDireto(cal.esquerda, cal.pct); else calFim("tempo", (int32_t)cal.pct);
  } else if (t == "forca") {                  // sobe 1% a cada 100 ms ate girar de verdade
    float pct = 8 + dtf / 100.0f;
    if (pct > 90) { calFim("nao girou nem com 90%", -1); return; }
    motorTesteDireto(cal.esquerda, pct);
    if (dtf > 300 && fabsf(imu.taxa) > 8) {
      int r = (int)pct + 3;
      if (cal.esquerda) aj.forcaMinEsq = r; else aj.forcaMinDir = r;
      ajustesSalva(); snprintf(cal.msg, sizeof(cal.msg), "comecou a girar com %d%%", (int)pct); calFim(cal.msg, r);
    }
  } else if (t == "velocidade") {             // anda (mede), pausa, volta de re o mesmo tempo, pausa; 4 velocidades
    static const uint8_t PCTS[4] = {25, 50, 75, 100};
    if (cal.idx >= 4) { aj.calibrado |= 4; ajustesSalva(); calFim("pronto", aj.cmsVel[3]); return; }
    float pct = PCTS[cal.idx];
    // reto pelo giroscopio sem mudar a forca media (senao a curva faz o sonar ver outra parede)
    float corr = imuUsavel() ? limita(difAngulo(cal.rumo0, imu.rumo) * 0.8f, -8, 8) : 0;
    if (cal.fase == 0) {                      // anda: embala 400 ms (velocidade firme), mede de 400 a 1400 ms (ou ate chegar perto)
      motoresDireto(pct + corr, pct - corr);
      if (dtf >= 400 && cal.d0 == 0) cal.d0 = distancia();
      if (dtf >= 1400 || distancia() < 45) {
        float cms = cal.d0 > 0 && dtf > 500 ? (cal.d0 - distancia()) / ((dtf - 400) / 1000.0f) : 0;
        aj.cmsVel[cal.idx] = (uint16_t)limita(cms, 0, 400);
        evento("info", "velocidade %d%%: %.0f cm/s", (int)pct, cms);
        cal.pct = dtf; cal.fase = 1; cal.faseIni = agora; cal.d0 = 0; motoresDireto(0, 0);
      }
    } else if (cal.fase == 1) { motoresDireto(0, 0); if (dtf > 400) { cal.fase = 2; cal.faseIni = agora; } }
    else if (cal.fase == 2) { if (dtf < cal.pct) motoresDireto(-pct + corr, -pct - corr); else { motoresDireto(0, 0); cal.fase = 3; cal.faseIni = agora; } }
    else if (dtf > 500) { cal.idx++; cal.fase = 0; cal.faseIni = agora; }
  } else if (t == "giro") {                   // com o giroscopio: tempo de uma volta com forca fixa
    if (cal.fase == 0) { cal.rumo0 = imu.rumo; cal.fase = 1; }
    motoresAplica(0.55f, -0.55f, agora);   // forca fixa (sem laco) para medir o tempo
    if (!imuUsavel()) { calFim("precisa do giroscopio (sem ele, a pessoa marca a volta)", -1); return; }
    if (imu.rumo - cal.rumo0 >= 360) { aj.ms360 = dtf; ajustesSalva(); calFim("pronto", dtf); }
    else if (dtf > 15000) calFim("nao completou a volta em 15 s", -1);
  } else calFim("teste desconhecido", -1);
}
String calJson() {
  char b[200];
  snprintf(b, sizeof(b), "{\"teste\":\"%s\",\"fim\":%d,\"msg\":\"%s\",\"resultado\":%ld,\"ms\":%lu}", cal.teste, cal.fim ? 1 : 0, cal.msg, (long)cal.resultado, (unsigned long)(millis() - cal.ini));
  return String(b);
}
