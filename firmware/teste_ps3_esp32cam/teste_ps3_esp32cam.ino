/*
  TESTE DE BANCADA - CONTROLE DE PS3 NO ESP32-CAM
  So para confirmar que o ESP32-CAM conecta no controle. Nao precisa de nada ligado nele.
  Placa: "AI Thinker ESP32-CAM", placa esp32 versao 2.0.17, Partition Scheme "Huge APP".
  A pasta src/ps3 precisa estar junto (ja vem no zip).

  MONITOR SERIAL: 115200, final de linha "Nova linha" (Newline). Comandos:
    mac                      mostra o endereco pedido e o endereco REAL do Bluetooth
    mac xx:xx:xx:xx:xx:xx    grava outro endereco e reinicia
    padrao                   volta para f8:2f:a8:7b:13:56 e reinicia
    ajuda                    mostra os comandos
  Com o controle conectado aparecem os botoes e analogicos na tela, e o controle vibra.
  Linhas "[BT]" mostram o que o Bluetooth faz. Quando o controle tenta conectar aparece
  "*** O CONTROLE xx:xx:... TENTOU CONECTAR ***". Se apertar PS e NADA aparecer, o controle
  nao esta chamando este endereco (o endereco gravado nele e outro).
  Letras estranhas logo ao ligar sao normais (mensagem da propria placa em outra velocidade).
  LED vermelho de tras: pisca devagar = esperando | aceso = conectado | pisca rapido = Bluetooth nao ligou.
*/
#include <Arduino.h>
#include <Preferences.h>
#include <esp_mac.h>
#include "src/ps3/Ps3Controller.h"

#define PINO_LED 33
#define MAC_PADRAO "f8:2f:a8:7b:13:56"
String mac = MAC_PADRAO;
bool iniciou = false;

bool macValido(const String& m) {
  if (m.length() != 17) return false;
  for (int i = 0; i < 17; i++) if (i % 3 == 2 ? m[i] != ':' : !isxdigit((unsigned char)m[i])) return false;
  return true;
}
void mostraMac() {
  uint8_t m[6]; esp_read_mac(m, ESP_MAC_BT);
  Serial.printf("Endereco pedido: %s | endereco REAL do Bluetooth: %02x:%02x:%02x:%02x:%02x:%02x | Bluetooth %s | controle %s\n",
                mac.c_str(), m[0], m[1], m[2], m[3], m[4], m[5], iniciou ? "ligado" : "NAO LIGOU",
                iniciou && Ps3.isConnected() ? "CONECTADO" : "nao conectado");
}
void ajuda() {
  Serial.println("Comandos: mac | mac xx:xx:xx:xx:xx:xx | padrao | ajuda");
}
void gravaMac(const String& m) {
  Preferences p; p.begin("ps3", false); p.putString("mac", m); p.end();
  Serial.printf("Gravado %s. Reiniciando...\n", m.c_str()); delay(300); ESP.restart();
}
void aoConectar() {
  Serial.println("\n*** CONTROLE CONECTADO! O ESP32-CAM funciona com este controle. ***\n");
  Ps3.setPlayer(1); Ps3.setRumble(100, 500);
}
void aoMexer() {
  static uint32_t ult = 0;
  const ps3_button_t& d = Ps3.event.button_down;
  String b;
  if (d.cross) b += "X "; if (d.circle) b += "O "; if (d.square) b += "QUADRADO "; if (d.triangle) b += "TRIANGULO ";
  if (d.l1) b += "L1 "; if (d.r1) b += "R1 "; if (d.l2) b += "L2 "; if (d.r2) b += "R2 ";
  if (d.up) b += "CIMA "; if (d.down) b += "BAIXO "; if (d.left) b += "ESQUERDA "; if (d.right) b += "DIREITA ";
  if (d.start) b += "START "; if (d.select) b += "SELECT "; if (d.ps) b += "PS "; if (d.l3) b += "L3 "; if (d.r3) b += "R3 ";
  if (b.length()) Serial.println("Botao: " + b);
  if (millis() - ult > 300) {
    ult = millis();
    const ps3_analog_stick_t& s = Ps3.data.analog.stick;
    if (abs(s.lx) > 15 || abs(s.ly) > 15 || abs(s.rx) > 15 || abs(s.ry) > 15)
      Serial.printf("Analogicos: esq x=%4d y=%4d | dir x=%4d y=%4d\n", s.lx, s.ly, s.rx, s.ry);
  }
}

void setup() {
  pinMode(PINO_LED, OUTPUT); digitalWrite(PINO_LED, HIGH);
  Serial.begin(115200); delay(500);
  Serial.println("\n===== TESTE DO CONTROLE DE PS3 NO ESP32-CAM =====");
  { Preferences p; p.begin("ps3", true); String m = p.getString("mac", MAC_PADRAO); p.end(); m.toLowerCase(); if (macValido(m)) mac = m; }
  Ps3.attach(aoMexer);
  Ps3.attachOnConnect(aoConectar);
  iniciou = Ps3.begin(mac.c_str());
  mostraMac();
  if (iniciou) Serial.println("Agora aperte o botao PS do controle (sem cabo USB). Se ele tentar conectar, aparece *** O CONTROLE ... TENTOU CONECTAR ***");
  else Serial.println("ERRO: o Bluetooth nao ligou. Confira se a placa e a 2.0.17 e se o ESP32-CAM e original (ESP32 com Bluetooth).");
  ajuda();
}

void loop() {
  static String lin;
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\r') continue;
    if (c != '\n') { if (lin.length() < 40) lin += c; continue; }
    lin.trim(); String l = lin; lin = ""; l.toLowerCase();
    if (l == "mac") mostraMac();
    else if (l.startsWith("mac ")) { String m = l.substring(4); m.trim(); if (macValido(m)) gravaMac(m); else Serial.println("Endereco invalido. Exemplo: mac f8:2f:a8:7b:13:56"); }
    else if (l == "padrao") gravaMac(MAC_PADRAO);
    else if (l.length()) ajuda();
  }
  static uint32_t ultAviso = 0; static bool estava = false;
  bool lig = iniciou && Ps3.isConnected();
  if (estava && !lig) Serial.println("Controle desconectou.");
  estava = lig;
  if (!lig && millis() - ultAviso > 5000) { ultAviso = millis(); Serial.print("Esperando o controle... "); mostraMac(); }
  digitalWrite(PINO_LED, lig ? LOW : ((millis() / (iniciou ? 700 : 100)) % 2 ? LOW : HIGH));
  delay(5);
}
