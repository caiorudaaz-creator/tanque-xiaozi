#pragma once
#include "Arduino.h"
#define WIFI_AP_STA 3
#define WL_CONNECTED 3
struct IPAddress { String toString() const { return String("127.0.0.1"); } };
struct WiFiFalso {
  void mode(int) {} void softAP(const char*, const char*) {} void setSleep(bool) {} void setAutoReconnect(bool) {}
  void begin(const char*, const char*) {} void disconnect() {} int status() { return 0; }
  IPAddress localIP() { return IPAddress(); } IPAddress softAPIP() { return IPAddress(); } int softAPgetStationNum() { return 0; }
  void scanNetworks(bool) {} int scanComplete() { return 2; } String SSID(int i) { return i ? String("Vizinho") : String("Casa"); } int RSSI(int i) { return -50 - i * 20; }
};
extern WiFiFalso WiFi;
