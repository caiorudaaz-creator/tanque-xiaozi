// Arduino falso para rodar o programa da placa no computador (tanque virtual)
#pragma once
#include <cstdint>
#include <cstring>
#include <cstdio>
#include <cstdlib>
#include <cmath>
#include <cstdarg>
#include <string>
#include <algorithm>
#include <functional>
using std::min; using std::max;

#define ESP_ARDUINO_VERSION_MAJOR 3
#define IRAM_ATTR
#define PROGMEM
#define HIGH 1
#define LOW 0
#define INPUT 0
#define OUTPUT 1
#define CHANGE 3
#define ADC_11db 3
#define SERIAL_8N1 0

class String {
 public:
  std::string s;
  String() {}
  String(const char* c) : s(c ? c : "") {}
  String(const std::string& c) : s(c) {}
  String(char c) : s(1, c) {}
  String(int v) : s(std::to_string(v)) {}
  String(unsigned v) : s(std::to_string(v)) {}
  String(long v) : s(std::to_string(v)) {}
  String(unsigned long v) : s(std::to_string(v)) {}
  String(float v, int d = 2) { char b[40]; snprintf(b, sizeof(b), "%.*f", d, v); s = b; }
  String(double v, int d = 2) { char b[40]; snprintf(b, sizeof(b), "%.*f", d, v); s = b; }
  const char* c_str() const { return s.c_str(); }
  unsigned length() const { return s.size(); }
  void reserve(unsigned n) { s.reserve(n); }
  int toInt() const { return atoi(s.c_str()); }
  float toFloat() const { return atof(s.c_str()); }
  void trim() { size_t a = s.find_first_not_of(" \t\r\n"); size_t b = s.find_last_not_of(" \t\r\n"); s = a == std::string::npos ? "" : s.substr(a, b - a + 1); }
  void toLowerCase() { for (auto& c : s) c = tolower(c); }
  void replace(const String& a, const String& b) { if (a.s.empty()) return; size_t p = 0; while ((p = s.find(a.s, p)) != std::string::npos) { s.replace(p, a.s.size(), b.s); p += b.s.size(); } }
  bool operator==(const String& o) const { return s == o.s; }
  bool operator==(const char* o) const { return s == o; }
  bool operator!=(const String& o) const { return s != o.s; }
  bool operator!=(const char* o) const { return s != o; }
  String& operator+=(const String& o) { s += o.s; return *this; }
  String& operator+=(const char* o) { s += o; return *this; }
  String& operator+=(char c) { s += c; return *this; }
  char operator[](unsigned i) const { return s[i]; }
};
inline String operator+(const String& a, const String& b) { return String(a.s + b.s); }
inline String operator+(const String& a, const char* b) { return String(a.s + b); }
inline String operator+(const char* a, const String& b) { return String(std::string(a) + b.s); }
inline String operator+(const String& a, char c) { return String(a.s + c); }

struct SerialFalso {
  void begin(long) {}
  void print(const char* t) { fputs(t, stdout); }
  void print(const String& t) { fputs(t.c_str(), stdout); }
  void println(const char* t = "") { puts(t); }
  int printf(const char* f, ...) { va_list a; va_start(a, f); int r = vprintf(f, a); va_end(a); fflush(stdout); return r; }
};
extern SerialFalso Serial;

class HardwareSerial {
 public:
  HardwareSerial(int) {}
  void begin(long, int, int, int) {}
  int available();
  int read();
  void print(const char*) {}
};

uint32_t millis();
uint32_t micros();
void delay(uint32_t ms);
void delayMicroseconds(uint32_t us);
void pinMode(int, int);
void digitalWrite(int pino, int v);
int digitalRead(int pino);
int digitalPinToInterrupt(int p);
void attachInterrupt(int p, void (*f)(), int modo);
long random(long n);
long random(long a, long b);
void analogReadResolution(int);
void analogSetPinAttenuation(int, int);
uint32_t analogReadMilliVolts(int pino);
void ledcAttachChannel(int pino, uint32_t freq, int bits, int canal);
void ledcWrite(int pino, uint32_t v);
