// ============================================================================
// API HTTP (o app e a pagina do tanque usam so isto). Tudo GET, resposta JSON.
//   /estado                      tudo o que o app precisa saber (chamar ~5x por segundo)
//   /dirige?f=&g=                frente e giro de -100 a 100 (para sozinho 0,6 s sem repetir)
//   /gira?graus=                 gira medido pelo giroscopio (+ direita)
//   /anda?vel=&ms=               anda reto (vel -100..100) segurando o rumo
//   /manobra?nome=               sacode | zigue | danca | treme
//   /explora   /para
//   /rosto?pos=0..100 | ?meio=1 | ?graus= (calibracao, 15..165) | ?vel=20..180 graus/s (fica salvo)
//   /luz?emo=&ms= | ?estado=ouvindo|falando|pensando| | ?olhar=-1|0|1&ms=
//   /vel?v=20..100               velocidade padrao (fica salva)
//   /ajustes  /ajuste?k=&v=  /ajustes/padrao
//   /cal?teste=sentido|forca|velocidade|giro|pwm&lado=esq|dir&pct=   /cal   /cal?cancela=1
//   /eventos?desde=N
//   /wifi  /wifi/procura  /wifi/conecta?s=&p=  /wifi/esquece
//   /ps3   /ps3/mac?m=
//   /ps3/mapa                    mapa dos botoes | ?b=X&a=segue[&l1=1] troca um | ?padrao=1 volta o padrao
//   /imu                         giroscopio e acelerometro agora (para ler rapido, ~20x por segundo)
//   /corpo  /corpo?sens=1..3     contagem de batidas/sacudidas e a sensibilidade
//   /atualiza                    gravar firmware novo pelo Wi-Fi (pagina com o arquivo .bin; POST com o arquivo)
// ============================================================================
#pragma once
#include <WebServer.h>
#include "movimento.h"
#include "calibracao.h"
#include "controle.h"
#include "corpo.h"
#if __has_include(<Update.h>)
#include <Update.h>
#define TEM_OTA 1
#endif
#include "bateria.h"
#include "rede.h"
#include "paginas.h"

WebServer server(80);

void responde(const String& json) { server.sendHeader("Access-Control-Allow-Origin", "*"); server.sendHeader("Cache-Control", "no-store"); server.send(200, "application/json", json); }
void erro(const char* msg) { server.sendHeader("Access-Control-Allow-Origin", "*"); server.send(400, "application/json", String("{\"erro\":\"") + msg + "\"}"); }
float argF(const char* k, float padrao) { return server.hasArg(k) ? server.arg(k).toFloat() : padrao; }

String estadoJson() {
  char b[900];
  snprintf(b, sizeof(b),
    "{\"v\":\"" VERSAO_PLACA "\",\"t\":%lu,\"mov\":\"%s\",\"movSeq\":%lu,\"movFim\":\"%s\",\"d\":%.0f,\"dok\":%d,\"dcru\":%.1f,\"lim\":%.2f,"
    "\"imu\":%d,\"imuAchado\":%d,\"rumo\":%.1f,\"taxa\":%.1f,\"incl\":%.0f,\"pego\":%d,\"quieto\":%d,"
    "\"rosto\":%.0f,\"vel\":%d,\"bat\":%d,\"batV\":%.1f,\"ps3\":%d,\"cam\":%d,\"ev\":%lu,\"cal\":%d,\"calibrado\":%d,\"motE\":%.2f,\"motD\":%.2f,\"x\":%.0f,\"y\":%.0f,\"orumo\":%.1f,\"lin\":%.2f,\"olhar\":%.2f,\"turbo\":%d,\"distPara\":%d,\"rostoGraus\":%.0f,\"rostoVel\":%d}",
    (unsigned long)millis(), NOME_ACAO[mov.acao], (unsigned long)mov.seqAcao, mov.motivo, distancia(), sonar.ok ? 1 : 0, sonar.cmCru, mov.limFrente,
    imuUsavel() ? 1 : 0, imu.achado ? 1 : 0, imu.rumo, imu.taxa, imu.inclinacao, imu.pego ? 1 : 0, imu.quieto ? 1 : 0,
    rostoPos(), aj.velPadrao, bat.pct, bat.volts, pad.conectado ? 1 : 0, pad.camVivo ? 1 : 0, (unsigned long)eventoSeq, calAtiva() ? 1 : 0, aj.calibrado,
    motPedidoE, motPedidoD, odo.x, odo.y, odoRumo(), corpo.lin, pad.olhar, turbo ? 1 : 0, aj.distPara, rosto.graus, rosto.vel);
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
    if (server.hasArg("vel")) rostoVel((int)argF("vel", 60));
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
  server.on("/ps3/mapa", []() {
    if (server.hasArg("padrao")) { mapaPadrao(); mapaSalva(); }
    else if (server.hasArg("b")) {
      int b = botaoAcha(server.arg("b")), a = acaoPs3Acha(server.arg("a"));
      if (b < 0) return erro("botao desconhecido"); if (a < 0) return erro("acao desconhecida");
      (server.hasArg("l1") ? mapaL1 : mapaPs3)[b] = a; mapaSalva();
    }
    responde(mapaJson());
  });
  server.on("/imu", []() {
    char b[400]; snprintf(b, sizeof(b), "{\"t\":%lu,\"a\":[%.3f,%.3f,%.3f],\"g\":[%.1f,%.1f,%.1f],\"lin\":%.2f,\"pico\":%.2f,\"taxa\":%.1f,\"rumo\":%.1f,\"incl\":%.1f,\"pego\":%d,\"quieto\":%d,\"ok\":%d,\"vib\":%.2f,\"vibRep\":%.2f,\"semEfeito\":%d,\"semEfeitoVezes\":%lu}",
      (unsigned long)millis(), imu.a[0], imu.a[1], imu.a[2], imu.g[0], imu.g[1], imu.g[2], corpo.lin, corpo.pico, imu.taxa, imu.rumo, imu.inclinacao, imu.pego ? 1 : 0, imu.quieto ? 1 : 0, imuUsavel() ? 1 : 0,
      imu.vib, imu.vibRep, conf.semEfeito ? 1 : 0, (unsigned long)conf.vezes);
    corpo.pico = 0; responde(b);
  });
  server.on("/corpo", []() {
    if (server.hasArg("sens")) corpoSens((int)argF("sens", 2));
    char b[160]; snprintf(b, sizeof(b), "{\"sens\":%d,\"batida\":%lu,\"pancada\":%lu,\"sacode\":%lu,\"queda\":%lu}", corpo.sens,
      (unsigned long)corpo.contagem[0], (unsigned long)corpo.contagem[1], (unsigned long)corpo.contagem[2], (unsigned long)corpo.contagem[3]);
    responde(b);
  });
#ifdef TEM_OTA
  // gravar pelo Wi-Fi: precisa do Partition Scheme com OTA (Minimal SPIFFS) na primeira gravacao pelo cabo
  server.on("/atualiza", HTTP_GET, []() { server.send(200, "text/html", F("<meta name=viewport content='width=device-width'><h3>Atualizar a placa</h3>"
    "<p>Escolha o arquivo amiguinho_v6.ino.bin</p><form method=POST enctype=multipart/form-data><input type=file name=f accept=.bin> <button>Gravar</button></form>")); });
  server.on("/atualiza", HTTP_POST, []() {
    bool ok = !Update.hasError();
    server.sendHeader("Access-Control-Allow-Origin", "*");
    server.send(200, "text/html", ok ? "<h3>Gravado! A placa vai reiniciar.</h3>" : "<h3>Deu erro ao gravar. Tente de novo.</h3>");
    if (ok) { delay(500); ESP.restart(); }
  }, []() {
    HTTPUpload& u = server.upload();
    if (u.status == UPLOAD_FILE_START) { movPara("atualizando"); evento("info", "gravando firmware novo pelo Wi-Fi"); if (!Update.begin(UPDATE_SIZE_UNKNOWN)) evento("info", "nao deu para gravar (Partition Scheme sem OTA?)"); }
    else if (u.status == UPLOAD_FILE_WRITE) { if (Update.isRunning() && Update.write(u.buf, u.currentSize) != u.currentSize) evento("info", "erro gravando"); }
    else if (u.status == UPLOAD_FILE_END) { if (Update.isRunning() && Update.end(true)) evento("info", "firmware novo gravado (%u bytes)", u.totalSize); }
  });
#endif
  server.onNotFound([]() { erro("nao existe"); });
  server.begin();
}
void webAtualiza() { server.handleClient(); }
