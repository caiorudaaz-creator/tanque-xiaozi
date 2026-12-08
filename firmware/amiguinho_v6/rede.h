// ============================================================================
// REDE: Wi-Fi "Tanque" sempre ligado (senha tanque123) + Wi-Fi de casa (se configurado).
// O app acha o tanque na rede por UDP (porta 4210, mensagem "TANQUE?") ou em http://tanque.local
// Enquanto algum celular estiver na rede "Tanque", o tanque nao fica tentando o roteador
// (as tentativas trocam o canal e derrubam o celular).
// ============================================================================
#pragma once
#include <WiFi.h>
#include <WiFiUdp.h>
#include <ESPmDNS.h>
#include <Preferences.h>
#include "base.h"

#define VERSAO_PLACA "6.4"
WiFiUDP udp;
struct Rede { String ssid, senha; uint32_t proxTentativa = 0; bool conectado = false; int16_t nRedes = -2; };
Rede rede;

void redeCarrega() { Preferences p; p.begin("rede", true); rede.ssid = p.getString("ssid", ""); rede.senha = p.getString("senha", ""); p.end(); }
void redeGuarda() { Preferences p; p.begin("rede", false); p.putString("ssid", rede.ssid); p.putString("senha", rede.senha); p.end(); }

void redeInicia() {
  redeCarrega();
  WiFi.mode(WIFI_AP_STA);
  WiFi.softAP("Tanque", "tanque123");
  WiFi.setSleep(false);
  WiFi.setAutoReconnect(false);
  if (rede.ssid.length()) WiFi.begin(rede.ssid.c_str(), rede.senha.c_str());
  rede.proxTentativa = millis() + 20000;
  MDNS.begin("tanque"); MDNS.addService("http", "tcp", 80);
  udp.begin(4210);
  evento("info", "Wi-Fi Tanque em 192.168.4.1%s", rede.ssid.length() ? " + casa" : "");
}
void redeConecta(const String& s, const String& p) {
  rede.ssid = s; rede.senha = p; redeGuarda();
  WiFi.disconnect(); if (s.length()) WiFi.begin(s.c_str(), p.c_str());
  rede.proxTentativa = millis() + 20000; evento("info", "conectando no Wi-Fi %s", s.c_str());
}
void redeAtualiza(uint32_t agora) {
  bool con = WiFi.status() == WL_CONNECTED;
  if (con != rede.conectado) { rede.conectado = con; evento("info", con ? "Wi-Fi de casa: %s" : "saiu do Wi-Fi de casa%s", con ? WiFi.localIP().toString().c_str() : ""); }
  if (!con && rede.ssid.length() && passou(agora, rede.proxTentativa)) {
    rede.proxTentativa = agora + 30000;
    if (WiFi.softAPgetStationNum() == 0) WiFi.begin(rede.ssid.c_str(), rede.senha.c_str());
  }
  // descoberta pelo app
  int n = udp.parsePacket();
  if (n > 0) {
    char b[16]; int l = udp.read(b, sizeof(b) - 1); b[l > 0 ? l : 0] = 0;
    if (!strncmp(b, "TANQUE?", 7)) {
      String ip = con ? WiFi.localIP().toString() : WiFi.softAPIP().toString();
      String r = String("{\"tanque\":\"amiguinho\",\"v\":\"" VERSAO_PLACA "\",\"ip\":\"") + ip + "\"}";
      udp.beginPacket(udp.remoteIP(), udp.remotePort()); udp.print(r); udp.endPacket();
    }
  }
}
String redeJson() {
  String s = String("{\"casa\":\"") + rede.ssid + "\",\"conectado\":" + String(rede.conectado ? 1 : 0) + ",\"ip\":\"" + (rede.conectado ? WiFi.localIP().toString() : String("")) + "\",\"celulares\":" + String(WiFi.softAPgetStationNum());
  if (rede.nRedes >= 0) {
    s += ",\"redes\":[";
    for (int i = 0; i < rede.nRedes && i < 20; i++) { if (i) s += ','; String n = WiFi.SSID(i); n.replace("\"", "'"); s += String("{\"ssid\":\"") + n + "\",\"sinal\":" + String(WiFi.RSSI(i)) + "}"; }
    s += "]";
  } else if (rede.nRedes == -1) s += ",\"procurando\":1";
  return s + "}";
}
void redeProcura() { rede.nRedes = -1; WiFi.scanNetworks(true); }
void redeProcuraAtualiza() { if (rede.nRedes == -1) { int n = WiFi.scanComplete(); if (n >= 0) rede.nRedes = n; } }
