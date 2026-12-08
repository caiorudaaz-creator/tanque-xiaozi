#pragma once
#include "WiFi.h"
struct WiFiUDP { void begin(int) {} int parsePacket() { return 0; } int read(char*, int) { return 0; } void beginPacket(IPAddress, int) {} void print(const String&) {} void endPacket() {} IPAddress remoteIP() { return IPAddress(); } int remotePort() { return 0; } };
