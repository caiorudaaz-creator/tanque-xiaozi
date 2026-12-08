#pragma once
#include "Arduino.h"
class TwoWire {
  uint8_t ender = 0, reg = 0; int n = 0; uint8_t buf[32]; int lidos = 0, tem = 0; bool escrevendoReg = false;
 public:
  bool trocado = false;
  uint8_t endereco() const { return ender; }
  void begin(int sda, int scl, uint32_t) { trocado = sda == 22; }
  void end() {}
  void setTimeOut(int) {}
  void beginTransmission(uint8_t a) { ender = a; escrevendoReg = true; n = 0; }
  void write(uint8_t v);
  uint8_t endTransmission(bool = true);
  uint8_t requestFrom(int a, int q);
  int read() { return lidos < tem ? buf[lidos++] : 0; }
};
extern TwoWire Wire;
