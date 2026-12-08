#pragma once
#include "Arduino.h"
#define NEO_GRB 0
#define NEO_KHZ800 0
class Adafruit_NeoPixel {
 public:
  uint32_t px[25] = {0}, mostrado[25] = {0};
  Adafruit_NeoPixel(int, int, int) {}
  void begin() {} void clear() { memset(px, 0, sizeof(px)); } void show() { memcpy(mostrado, px, sizeof(px)); }
  void setPixelColor(uint16_t i, uint32_t c) { if (i < 25) px[i] = c; }
  static uint32_t Color(uint8_t r, uint8_t g, uint8_t b) { return ((uint32_t)r << 16) | ((uint32_t)g << 8) | b; }
};
