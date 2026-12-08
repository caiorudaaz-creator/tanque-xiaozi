// ============================================================================
// BASE: utilidades usadas por todos os modulos
// ============================================================================
#pragma once
#include <Arduino.h>
#include <math.h>
#include <stdarg.h>

static inline float limita(float v, float a, float b) { return v < a ? a : v > b ? b : v; }
static inline float sinal(float v) { return v > 0 ? 1.0f : v < 0 ? -1.0f : 0.0f; }
static inline bool passou(uint32_t agora, uint32_t t) { return (int32_t)(agora - t) >= 0; }
// diferenca de angulos em graus, -180..180
static inline float difAngulo(float a, float b) { float d = fmodf(a - b + 540.0f, 360.0f) - 180.0f; return d; }

// PWM compativel com o core ESP32 2.x e 3.x
#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
static inline void pwmLiga(uint8_t pino, uint8_t canal, uint32_t freq, uint8_t bits) { ledcAttachChannel(pino, freq, bits, canal); }
static inline void pwmEscreve(uint8_t pino, uint8_t canal, uint32_t v) { (void)canal; ledcWrite(pino, v); }
#else
static inline void pwmLiga(uint8_t pino, uint8_t canal, uint32_t freq, uint8_t bits) { ledcSetup(canal, freq, bits); ledcAttachPin(pino, canal); }
static inline void pwmEscreve(uint8_t pino, uint8_t canal, uint32_t v) { (void)pino; ledcWrite(canal, v); }
#endif

// ---------------------------------------------------------------- diario de eventos
// Tudo o que acontece de importante vai para cá: Monitor Serial + fila que o app le em /eventos.
// tipo: "info" (so registro) ou um evento que o app trata ("ps3:ouvir", "imu:pego", "para"...)
struct Evento { uint32_t seq; uint32_t t; char tipo[16]; char txt[56]; };
#define N_EVENTOS 24
Evento eventos[N_EVENTOS];
uint32_t eventoSeq = 0;

void evento(const char* tipo, const char* fmt, ...) {
  uint32_t seq = ++eventoSeq;
  Evento& e = eventos[seq % N_EVENTOS];   // o evento de numero s fica sempre na posicao s % N
  e.seq = seq; e.t = millis();
  strncpy(e.tipo, tipo, sizeof(e.tipo) - 1); e.tipo[sizeof(e.tipo) - 1] = 0;
  va_list a; va_start(a, fmt); vsnprintf(e.txt, sizeof(e.txt), fmt, a); va_end(a);
  Serial.printf("[%lu] %s: %s\n", (unsigned long)e.t, e.tipo, e.txt);
}
