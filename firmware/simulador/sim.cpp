// ============================================================================
// TANQUE VIRTUAL: o programa da placa v6 (sem nenhuma mudanca) rodando no computador,
// com uma casa simulada: esteiras com atrito e inercia, giroscopio montado torto, sensor de distancia
// batendo nas paredes e moveis. Serve para testar a placa e o app antes de ir para o tanque de verdade.
//   compilar: ./compila.sh      rodar: SIM_PORTA=8090 ./tanque_virtual
//   extras: /sim/estado  /sim/poe?x=&y=&h=  /sim/config?imu=&montagem=&invEsq=&invDir=&troca=&fminE=&fminD=  /sim/levanta?v=1  /sim/toque
//           /sim/sacode?ms=  /sim/pancada  /sim/queda  /sim/ps3?b=&lx=&ly=&rx=&ry=&l2=&r2=&con=
// ============================================================================
#include "Arduino.h"
#include "Preferences.h"
#include "Wire.h"
#include "WiFi.h"
#include "ESPmDNS.h"
#include <chrono>
#include <thread>
#include <vector>
#include <map>

SerialFalso Serial; WiFiFalso WiFi; MDNSFalso MDNS; TwoWire Wire;

// ---------------------------------------------------------------- relogio
static auto inicio = std::chrono::steady_clock::now();
uint32_t micros() { return (uint32_t)std::chrono::duration_cast<std::chrono::microseconds>(std::chrono::steady_clock::now() - inicio).count(); }
uint32_t millis() { return micros() / 1000; }
void simPasso();
void delay(uint32_t ms) { auto fim = micros() + ms * 1000; while ((int32_t)(micros() - fim) < 0) { simPasso(); std::this_thread::sleep_for(std::chrono::microseconds(300)); } }
void delayMicroseconds(uint32_t us) { auto fim = micros() + us; while ((int32_t)(micros() - fim) < 0) {} }
long random(long n) { return n > 0 ? rand() % n : 0; }
long random(long a, long b) { return a + random(b - a); }
void analogReadResolution(int) {}
void analogSetPinAttenuation(int, int) {}
#include <deque>
static std::deque<uint8_t> fioCam;   // o que o ESP32-CAM "manda" (quadros do controle de PS3 injetados em /sim/ps3)
int HardwareSerial::available() { return (int)fioCam.size(); }
int HardwareSerial::read() { if (fioCam.empty()) return -1; uint8_t c = fioCam.front(); fioCam.pop_front(); return c; }

// ---------------------------------------------------------------- preferencias em arquivo
std::map<std::string, std::vector<uint8_t>>& Preferences::banco() {
  static std::map<std::string, std::vector<uint8_t>> b; static bool lido = false;
  if (!lido) { lido = true; FILE* f = fopen(getenv("SIM_PREFS") ? getenv("SIM_PREFS") : "sim_prefs.dat", "rb");
    if (f) { uint32_t nk; while (fread(&nk, 4, 1, f) == 1) { std::string k(nk, 0); fread(&k[0], 1, nk, f); uint32_t nv; fread(&nv, 4, 1, f); std::vector<uint8_t> v(nv); fread(v.data(), 1, nv, f); b[k] = v; } fclose(f); } }
  return b;
}
void Preferences::grava() {
  FILE* f = fopen(getenv("SIM_PREFS") ? getenv("SIM_PREFS") : "sim_prefs.dat", "wb"); if (!f) return;
  for (auto& [k, v] : banco()) { uint32_t nk = k.size(), nv = v.size(); fwrite(&nk, 4, 1, f); fwrite(k.data(), 1, nk, f); fwrite(&nv, 4, 1, f); fwrite(v.data(), 1, nv, f); }
  fclose(f);
}

// ---------------------------------------------------------------- o mundo
struct Seg { float x1, y1, x2, y2; };
struct Mundo {
  std::vector<Seg> paredes;
  // tanque: x,y em cm, h em graus (0 = +y, cresce para a direita)
  float x = 200, y = 80, h = 0, vE = 0, vD = 0, vAnt = 0, aFrente = 0;
  float vmax = 55, fminE = 30, fminD = 36, largura = 15, raio = 12;
  bool imu = true, fiosTrocados = false; int montagem = 1;   // 0 normal, 1 de cabeca para baixo, 2 de lado
  float vies[3] = {6.5f, -4.2f, 3.1f};   // zero do giro como de um MPU-6050 comum (pode passar de 5 graus/s)
  float escalaAcel = 0.92f;             // clone que mede a gravidade 8% menor
  bool invEsq = false, invDir = false, troca = false, levantado = false, motorMorto = false;   // motorMorto: sem forca nos motores (bateria/ponte)
  uint32_t batidaAte = 0, toqueAte = 0, sacodeAte = 0, quedaAte = 0, pancadaAte = 0; float gz = 0;
  uint32_t duty[64] = {0};
  int trig = 0, eco = 0; uint32_t ecoSobe = 0, ecoDesce = 0; void (*isr)() = nullptr;
  float ultDist = 0;
  size_t nBase = 0;   // paredes do comodo; depois delas, a 'pessoa' (uma caixa de 30 cm que pode andar)
  float px = -1, py = -1;
};
Mundo M;

void caixa(float x0, float y0, float x1, float y1) { M.paredes.push_back({x0, y0, x1, y0}); M.paredes.push_back({x1, y0, x1, y1}); M.paredes.push_back({x1, y1, x0, y1}); M.paredes.push_back({x0, y1, x0, y0}); }
void mundoPadrao() {
  M.paredes.clear();
  caixa(0, 0, 400, 300);            // sala 4 x 3 m
  caixa(260, 220, 380, 290);        // sofa
  caixa(40, 200, 90, 250);          // mesinha
  M.nBase = M.paredes.size();
}
void poePessoa(float x, float y) { M.paredes.resize(M.nBase); M.px = x; M.py = y; if (x >= 0) caixa(x - 15, y - 15, x + 15, y + 15); }

float raio(float ox, float oy, float ang) {   // distancia ate a parede mais perto nesta direcao
  float dx = sinf(ang * M_PI / 180), dy = cosf(ang * M_PI / 180), melhor = 1e9;
  for (auto& s : M.paredes) {
    float ex = s.x2 - s.x1, ey = s.y2 - s.y1, den = dx * ey - dy * ex; if (fabsf(den) < 1e-6) continue;
    float t = ((s.x1 - ox) * ey - (s.y1 - oy) * ex) / den, u = ((s.x1 - ox) * dy - (s.y1 - oy) * dx) / den;
    if (t > 0 && u >= 0 && u <= 1) melhor = std::min(melhor, t);
  }
  return melhor;
}
float distSonar() {
  float ox = M.x + sinf(M.h * M_PI / 180) * 8, oy = M.y + cosf(M.h * M_PI / 180) * 8, d = 1e9;
  for (float a = -10; a <= 10; a += 5) d = std::min(d, raio(ox, oy, M.h + a));
  d += (rand() % 100 - 50) / 100.0f;
  return d;
}
bool colide(float x, float y) {
  for (auto& s : M.paredes) {
    float ex = s.x2 - s.x1, ey = s.y2 - s.y1, l2 = ex * ex + ey * ey;
    float t = l2 ? std::max(0.0f, std::min(1.0f, ((x - s.x1) * ex + (y - s.y1) * ey) / l2)) : 0;
    float px = s.x1 + t * ex - x, py = s.y1 + t * ey - y;
    if (px * px + py * py < M.raio * M.raio) return true;
  }
  return false;
}

// ---------------------------------------------------------------- pinos
void pinMode(int, int) {}
int digitalPinToInterrupt(int p) { return p; }
void attachInterrupt(int, void (*f)(), int) { M.isr = f; }
int digitalRead(int p) { return p == 34 ? M.eco : 0; }
void digitalWrite(int p, int v) {
  if (p == 14) {
    if (M.trig && !v) {                         // fim do disparo: agenda o eco
      float d = std::min(distSonar(), 450.0f); M.ultDist = d;
      M.ecoSobe = micros() + 400; M.ecoDesce = d < 400 ? M.ecoSobe + (uint32_t)(d * 58) : 0;
    }
    M.trig = v;
  }
}
uint32_t analogReadMilliVolts(int p) { return p == 32 ? (uint32_t)(15.4f / 5.545f * 1000) : 0; }
void ledcAttachChannel(int, uint32_t, int, int) {}
void ledcWrite(int pino, uint32_t v) { if (pino < 64) M.duty[pino] = v; }

// ---------------------------------------------------------------- giroscopio (registradores do MPU-6050)
static void giraMontagem(const float* c, float* s) {   // corpo -> sensor
  if (M.montagem == 1) { s[0] = -c[0]; s[1] = c[1]; s[2] = -c[2]; }        // de cabeca para baixo
  else if (M.montagem == 2) { s[0] = c[2]; s[1] = c[1]; s[2] = -c[0]; }    // de lado
  else { s[0] = c[0]; s[1] = c[1]; s[2] = c[2]; }
}
void TwoWire::write(uint8_t v) { if (escrevendoReg) { reg = v; escrevendoReg = false; } }
uint8_t TwoWire::endTransmission(bool) { return (M.imu && ender == 0x68 && trocado == M.fiosTrocados) ? 0 : 2; }
uint8_t TwoWire::requestFrom(int a, int q) {
  lidos = 0; tem = 0; if (!M.imu || a != 0x68 || trocado != M.fiosTrocados) return 0;
  if (reg == 0x75) { buf[0] = 0x68; tem = 1; return 1; }
  if (reg == 0x3B && q == 14) {
    // corpo: x direita, y frente, z cima. Gravidade (o acelerometro le +1 g para cima) + tranco
    float ac[3] = {0, M.aFrente / 981.0f, 1}, gc[3] = {0, 0, -M.gz};
    if (M.levantado) { ac[1] = 0.7f; ac[2] = 0.7f; }
    if (millis() < M.batidaAte) ac[1] -= 1.2f;
    if (millis() < M.toqueAte) ac[2] += ((millis() / 10) % 2 ? 0.25f : -0.25f);   // toquinho de dedo
    if (millis() < M.sacodeAte) ac[0] += ((millis() / 60) % 2 ? 0.9f : -0.9f);    // alguem sacudindo
    if (millis() < M.pancadaAte) ac[0] += 1.5f;                                     // tapa de lado
    if (millis() < M.quedaAte) { ac[0] = ac[1] = 0; ac[2] = 0.05f; }               // caindo
    float vel = (fabsf(M.vE) + fabsf(M.vD)) / 2, tremor = vel > 1 ? 0.4f + 0.6f * vel / M.vmax : 0;   // esteiras girando: o corpo treme (mesmo devagar)
    if (tremor > 0) { ac[2] += ((rand() % 200) - 100) / 100.0f * 0.06f * tremor; gc[0] += ((rand() % 200) - 100) / 100.0f * 3 * tremor; gc[1] += ((rand() % 200) - 100) / 100.0f * 3 * tremor; }
    float as[3], gs[3]; giraMontagem(ac, as); giraMontagem(gc, gs);
    for (int i = 0; i < 3; i++) {
      int16_t ra = (int16_t)std::max(-32768.0f, std::min(32767.0f, (as[i] * M.escalaAcel + (rand() % 100 - 50) / 5000.0f) * 8192));
      int16_t rg = (int16_t)std::max(-32768.0f, std::min(32767.0f, (gs[i] + M.vies[i] + (rand() % 100 - 50) / 200.0f) * 65.5f));
      buf[i * 2] = ra >> 8; buf[i * 2 + 1] = ra & 0xFF; buf[8 + i * 2] = rg >> 8; buf[9 + i * 2] = rg & 0xFF;
    }
    buf[6] = buf[7] = 0; tem = 14; return 14;
  }
  return 0;
}

// ---------------------------------------------------------------- fisica (chamada sempre)
float pctLado(int pa, int pb) { return ((float)M.duty[pa] - (float)M.duty[pb]) * 100.0f / 1023.0f; }
void simPasso() {
  static uint32_t ult = micros(); uint32_t agora = micros();
  // eco do sensor
  if (M.ecoSobe && (int32_t)(agora - M.ecoSobe) >= 0) { M.ecoSobe = 0; M.eco = 1; if (M.isr) M.isr(); }
  if (!M.ecoSobe && M.ecoDesce && (int32_t)(agora - M.ecoDesce) >= 0) { M.ecoDesce = 0; M.eco = 0; if (M.isr) M.isr(); }
  float dt = (agora - ult) / 1e6f; if (dt < 0.002f) return; ult = agora; if (dt > 0.05f) dt = 0.05f;
  // fiacao: pinos 25/33 = motor esquerdo, 27/26 = direito (a "fiacao" do mundo pode estar trocada)
  float pE = pctLado(25, 33), pD = pctLado(27, 26);
  if (M.motorMorto) pE = pD = 0;
  if (M.troca) std::swap(pE, pD);
  if (M.invEsq) pE = -pE; if (M.invDir) pD = -pD;
  bool pivo = pE * pD < 0;
  auto alvo = [&](float p, float fmin) { float a = fabsf(p), f = fmin + (pivo ? 10 : 0); if (a < f || M.levantado) return 0.0f; return (p > 0 ? 1 : -1) * M.vmax * (pivo ? 0.8f : 1.0f) * (a - f) / (100 - f) + (p > 0 ? 1 : -1) * 6; };
  float k = 1 - expf(-dt / 0.12f);
  M.vE += (alvo(pE, M.fminE) - M.vE) * k; M.vD += (alvo(pD, M.fminD) - M.vD) * k;
  if (M.levantado) { M.gz = 0; M.aFrente = 0; return; }
  float v = (M.vE + M.vD) / 2, w = (M.vE - M.vD) / M.largura;   // w em rad/s (+ = direita)
  M.gz = w * 57.2958f;
  M.h = fmodf(M.h + M.gz * dt + 360, 360);
  float nx = M.x + sinf(M.h * M_PI / 180) * v * dt, ny = M.y + cosf(M.h * M_PI / 180) * v * dt;
  if (colide(nx, ny)) { if (fabsf(v) > 5 && millis() > M.batidaAte + 500) M.batidaAte = millis() + 40; M.vE *= 0.2f; M.vD *= 0.2f; v = 0; }
  else { M.x = nx; M.y = ny; }
  M.aFrente = (v - M.vAnt) / dt; M.vAnt = v;
}

// ---------------------------------------------------------------- o programa da placa, sem mudancas
#include "../amiguinho_v6/amiguinho_v6.ino"

void rotasSim() {
  server.on("/sim/estado", []() {
    char b[600]; uint32_t* p = matriz.mostrado; String leds = "[";
    for (int i = 0; i < 25; i++) { if (i) leds += ","; leds += String((unsigned long)p[i]); }
    leds += "]";
    snprintf(b, sizeof(b), "{\"x\":%.1f,\"y\":%.1f,\"h\":%.1f,\"vE\":%.1f,\"vD\":%.1f,\"dist\":%.1f,\"imu\":%d,\"montagem\":%d,\"levantado\":%d,\"rosto\":%.1f,\"pE\":%.0f,\"pD\":%.0f,\"leds\":",
      M.x, M.y, M.h, M.vE, M.vD, M.ultDist, M.imu, M.montagem, M.levantado, rosto.graus, pctLado(25, 33), pctLado(27, 26));
    responde(String(b) + leds + "}");
  });
  server.on("/sim/poe", []() { if (server.hasArg("x")) M.x = argF("x", 200); if (server.hasArg("y")) M.y = argF("y", 80); if (server.hasArg("h")) M.h = argF("h", 0); M.vE = M.vD = 0; responde("{\"ok\":1}"); });
  server.on("/sim/sacode", []() { M.sacodeAte = millis() + (uint32_t)argF("ms", 1500); responde("{\"ok\":1}"); });
  server.on("/sim/pancada", []() { M.pancadaAte = millis() + 30; responde("{\"ok\":1}"); });
  server.on("/sim/queda", []() { M.quedaAte = millis() + 250; responde("{\"ok\":1}"); });
  // controle de PS3: ?b=botoes (bits) &lx=&ly=&rx=&ry= (-128..127) &l2=&r2= (0..255) &con=1
  server.on("/sim/ps3", []() {
    uint8_t q[20] = {0xA5, 0x5A}; uint32_t b = (uint32_t)argF("b", 0);
    q[2] = argF("con", 1) > 0; q[3] = (int8_t)argF("lx", 0); q[4] = (int8_t)argF("ly", 0); q[5] = (int8_t)argF("rx", 0); q[6] = (int8_t)argF("ry", 0);
    q[7] = (uint8_t)argF("l2", 0); q[8] = (uint8_t)argF("r2", 0); q[9] = b; q[10] = b >> 8; q[11] = b >> 16; q[12] = b >> 24;
    uint8_t soma = 0x33; for (int i = 2; i < 19; i++) soma += q[i]; q[19] = soma;
    for (int i = 0; i < 20; i++) fioCam.push_back(q[i]);
    responde("{\"ok\":1}");
  });
  server.on("/sim/toque", []() { M.toqueAte = millis() + 150; responde("{\"ok\":1}"); });
  server.on("/sim/levanta", []() { M.levantado = argF("v", 1) > 0; responde("{\"ok\":1}"); });
  server.on("/sim/config", []() {
    if (server.hasArg("imu")) M.imu = argF("imu", 1) > 0;
    if (server.hasArg("fios")) M.fiosTrocados = argF("fios", 0) > 0;
    if (server.hasArg("montagem")) M.montagem = (int)argF("montagem", 0);
    if (server.hasArg("invEsq")) M.invEsq = argF("invEsq", 0) > 0;
    if (server.hasArg("invDir")) M.invDir = argF("invDir", 0) > 0;
    if (server.hasArg("troca")) M.troca = argF("troca", 0) > 0;
    if (server.hasArg("motorMorto")) M.motorMorto = argF("motorMorto", 0) > 0;
    if (server.hasArg("fminE")) M.fminE = argF("fminE", 30);
    if (server.hasArg("fminD")) M.fminD = argF("fminD", 36);
    if (server.hasArg("vmax")) M.vmax = argF("vmax", 55);
    responde("{\"ok\":1}");
  });
  server.on("/sim/pessoa", []() { poePessoa(argF("x", -1), argF("y", -1)); responde("{\"ok\":1}"); });
  server.on("/sim/mundo", []() { String s = "["; for (size_t i = 0; i < M.paredes.size(); i++) { auto& p = M.paredes[i]; char b[80]; snprintf(b, sizeof(b), "%s[%.0f,%.0f,%.0f,%.0f]", i ? "," : "", p.x1, p.y1, p.x2, p.y2); s += b; } responde(s + "]"); });
}

int main() {
  srand(1); mundoPadrao();
  setup(); rotasSim();
  for (;;) { simPasso(); loop(); }
}
