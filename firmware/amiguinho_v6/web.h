// ============================================================================
// API HTTP (o app e a pagina do tanque usam so isto). Tudo GET, resposta JSON.
//   /estado                      tudo o que o app precisa saber (chamar ~5x por segundo)
//   /dirige?f=&g=                frente e giro de -100 a 100 (para sozinho 0,6 s sem repetir)
//   /gira?graus=                 gira medido pelo giroscopio (+ direita)
//   /anda?vel=&ms=               anda reto (vel -100..100) segurando o rumo
//   /manobra?nome=               sacode | zigue | danca | treme
//   /explora   /para
//   /rosto?pos=0..100 | ?meio=1 | ?graus= (calibracao)
//   /luz?emo=&ms= | ?estado=ouvindo|falando|pensando| | ?olhar=-1|0|1&ms=
//   /vel?v=20..100               velocidade padrao (fica salva)
//   /ajustes  /ajuste?k=&v=  /ajustes/padrao
//   /cal?teste=sentido|forca|velocidade|giro|pwm&lado=esq|dir&pct=   /cal   /cal?cancela=1
//   /eventos?desde=N
//   /wifi  /wifi/procura  /wifi/conecta?s=&p=  /wifi/esquece
//   /ps3   /ps3/mac?m=
// ============================================================================
#pragma once
#include <WebServer.h>
#include "movimento.h"
#include "calibracao.h"
#include "controle.h"
#include "bateria.h"
#include "rede.h"
#include "paginas.h"

WebServer server(80);

void responde(const String& json) { server.sendHeader("Access-Control-Allow-Origin", "*"); server.sendHeader("Cache-Control", "no-store"); server.send(200, "application/json", json); }
void erro(const char* msg) { server.sendHeader("Access-Control-Allow-Origin", "*"); server.send(400, "application/json", String("{\"erro\":\"") + msg + "\"}"); }
float argF(const char* k, float padrao) { return server.hasArg(k) ? server.arg(k).toFloat() : padrao; }

String estadoJson() {
  char b[720];
  snprintf(b, sizeof(b),
    "{\"v\":\"" VERSAO_PLACA "\",\"t\":%lu,\"mov\":\"%s\",\"movSeq\":%lu,\"movFim\":\"%s\",\"d\":%.0f,\"dok\":%d,\"dcru\":%.1f,\"lim\":%.2f,"
    "\"imu\":%d,\"imuAchado\":%d,\"rumo\":%.1f,\"taxa\":%.1f,\"incl\":%.0f,\"pego\":%d,\"quieto\":%d,"
    "\"rosto\":%.0f,\"vel\":%d,\"bat\":%d,\"batV\":%.1f,\"ps3\":%d,\"cam\":%d,\"ev\":%lu,\"cal\":%d,\"calibrado\":%d,\"motE\":%.2f,\"motD\":%.2f,\"x\":%.0f,\"y\":%.0f,\"orumo\":%.1f}",
    (unsigned long)millis(), NOME_ACAO[mov.acao], (unsigned long)mov.seqAcao, mov.motivo, distancia(), sonar.ok ? 1 : 0, sonar.cmCru, mov.limFrente,
    imuUsavel() ? 1 : 0, imu.achado ? 1 : 0, imu.rumo, imu.taxa, imu.inclinacao, imu.pego ? 1 : 0, imu.quieto ? 1 : 0,
    rostoPos(), aj.velPadrao, bat.pct, bat.volts, pad.conectado ? 1 : 0, pad.camVivo ? 1 : 0, (unsigned long)eventoSeq, calAtiva() ? 1 : 0, aj.calibrado,
    motPedidoE, motPedidoD, odo.x, odo.y, odoRumo());
  return String(b);
}
String eventosJson(uint32_t desde) {
  String s = String("{\"seq\":") + String(eventoSeq) + ",\"ev\":[";
  bool primeiro = true;
  uint32_t ini = eventoSeq > N_EVENTOS ? eventoSeq - N_EVENTOS + 1 : 1;
  for (uint32_t q = max(ini, desde + 1); q <= eventoSeq; q++) {
    const Evento& e = eventos[q % N_EVENTOS];
    if (e.seq != q) continue;
    String txt = e.txt; txt.replace("\"", "'");
    if (!primeiro) s += ','; primeiro = false;
    s += String("{\"s\":") + String(e.seq) + ",\"tipo\":\"" + e.tipo + "\",\"txt\":\"" + txt + "\"}";
  }
  return s + "]}";
}
// movimento pedido pelo app cancela a calibracao
void antesDeMover() { calCancela("movimento pedido"); }

void webInicia() {
  server.on("/", []() { server.send_P(200, "text/html", PAGINA); });
  server.on("/estado", []() { responde(estadoJson()); });
  server.on("/dirige", []() { antesDeMover(); movDirige(argF("f", 0) / 100.0f, argF("g", 0) / 100.0f); responde(estadoJson()); });
  server.on("/gira", []() { antesDeMover(); movGira(argF("graus", 0)); responde(estadoJson()); });
  server.on("/anda", []() { antesDeMover(); movAnda(argF("vel", 60) / 100.0f, (uint32_t)argF("ms", 800)); responde(estadoJson()); });
  server.on("/manobra", []() { antesDeMover(); if (!movManobra(server.arg("nome"))) return erro("manobra desconhecida"); responde(estadoJson()); });
  server.on("/explora", []() { antesDeMover(); movExplora(); responde(estadoJson()); });
  server.on("/para", []() { calCancela("parado"); movPara("pedido"); responde(estadoJson()); });
  server.on("/rosto", []() {
    if (server.hasArg("graus")) rostoGrausDireto(argF("graus", 90));
    else if (server.hasArg("meio")) rostoMeio();
    else rostoPara(argF("pos", 50));
    responde(estadoJson());
  });
  server.on("/luz", []() {
    if (server.hasArg("emo")) { int e = desenhoAcha(server.arg("emo")); if (e < 0) return erro("emocao desconhecida"); luzEmocao(e, (uint32_t)argF("ms", 3000)); }
    if (server.hasArg("estado")) { strncpy(luz.estado, server.arg("estado").c_str(), sizeof(luz.estado) - 1); luz.estado[sizeof(luz.estado) - 1] = 0; }
    if (server.hasArg("olhar")) luzOlhar((int)argF("olhar", 0), (uint32_t)argF("ms", 1500));
    responde("{\"ok\":1}");
  });
  server.on("/vel", []() { if (server.hasArg("v")) mudaVelocidade((int)argF("v", 60)); responde(estadoJson()); });
  server.on("/ajustes", []() { responde(ajustesJson()); });
  server.on("/ajuste", []() {
    const Campo* c = campoAcha(server.arg("k")); if (!c) return erro("ajuste desconhecido");
    campoEscreve(*c, server.arg("v").toInt()); ajustesSalva();
    if (!strcmp(c->k, "imuLiga") && aj.imuLiga) imuProcura();
    responde(ajustesJson());
  });
  server.on("/ajustes/padrao", []() { ajustesPadrao(); ajustesSalva(); responde(ajustesJson()); });
  server.on("/cal", []() {
    if (server.hasArg("cancela")) calCancela("cancelado");
    else if (server.hasArg("teste")) calInicia(server.arg("teste"), server.arg("lado") != "dir", argF("pct", 0));
    responde(calJson());
  });
  server.on("/odo/zera", []() { odoZera(); responde(estadoJson()); });
  server.on("/eventos", []() { responde(eventosJson((uint32_t)argF("desde", 0))); });
  server.on("/wifi", []() { redeProcuraAtualiza(); responde(redeJson()); });
  server.on("/wifi/procura", []() { redeProcura(); responde(redeJson()); });
  server.on("/wifi/conecta", []() { if (!server.hasArg("s")) return erro("falta a rede"); redeConecta(server.arg("s"), server.arg("p")); responde(redeJson()); });
  server.on("/wifi/esquece", []() { redeConecta("", ""); responde(redeJson()); });
  server.on("/ps3", []() { responde(String("{\"cam\":") + String(pad.camVivo ? 1 : 0) + ",\"conectado\":" + String(pad.conectado ? 1 : 0) + ",\"mac\":\"" + pad.mac + "\",\"quadros\":" + String(pad.quadros) + ",\"erros\":" + String(pad.erros) + "}"); });
  server.on("/ps3/mac", []() {
    String m = server.arg("m"); m.trim(); m.toLowerCase();
    if (m.length() != 17) return erro("endereco invalido");
    if (!pad.camVivo) return erro("ESP32-CAM nao encontrado");
    camManda((String("M") + m + "\n").c_str()); responde("{\"ok\":1}");
  });
  server.onNotFound([]() { erro("nao existe"); });
  server.begin();
}
void webAtualiza() { server.handleClient(); }
