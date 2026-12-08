#pragma once
#include "Arduino.h"
#include <map>
#include <vector>
// guarda tudo num arquivo (o tanque virtual lembra a calibracao entre uma execucao e outra)
class Preferences {
  std::string ns;
 public:
  static std::map<std::string, std::vector<uint8_t>>& banco();
  static void grava();
  bool begin(const char* n, bool = false) { ns = n; return true; }
  void end() { grava(); }
  std::string k(const char* c) { return ns + "/" + c; }
  size_t putBytes(const char* c, const void* p, size_t n) { banco()[k(c)] = std::vector<uint8_t>((const uint8_t*)p, (const uint8_t*)p + n); return n; }
  size_t getBytesLength(const char* c) { auto it = banco().find(k(c)); return it == banco().end() ? 0 : it->second.size(); }
  size_t getBytes(const char* c, void* p, size_t n) { auto it = banco().find(k(c)); if (it == banco().end()) return 0; n = std::min(n, it->second.size()); memcpy(p, it->second.data(), n); return n; }
  void putUShort(const char* c, uint16_t v) { putBytes(c, &v, 2); }
  uint16_t getUShort(const char* c, uint16_t d) { uint16_t v = d; if (getBytesLength(c) == 2) getBytes(c, &v, 2); return v; }
  void putString(const char* c, const String& v) { putBytes(c, v.c_str(), v.length()); }
  String getString(const char* c, const char* d) { auto it = banco().find(k(c)); if (it == banco().end()) return String(d); return String(std::string(it->second.begin(), it->second.end())); }
};
