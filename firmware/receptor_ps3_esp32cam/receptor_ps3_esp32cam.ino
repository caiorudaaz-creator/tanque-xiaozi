/*
  ============================================================================
  RECEPTOR DO CONTROLE DE PS3 - ESP32-CAM  (para o Tanque Amiguinho v5)
  O ESP32-CAM so recebe o controle por Bluetooth e manda tudo por um fio
  serial para a placa principal do tanque (que fica so com o Wi-Fi).
  A camera do ESP32-CAM nao e usada.
  ============================================================================
  COMO GRAVAR
   - Placa: "AI Thinker ESP32-CAM". Recomendado: placa esp32 versao 2.0.17 no Gerenciador de Placas
     (foi nela que o Bluetooth do controle ligou). Partition Scheme: "Huge APP".
   - Biblioteca: "PS3 Controller Host" (Gerenciador de Bibliotecas) - a mesma do teste que conectou.
     Placa esp32 versao 2.0.17 (com a 3.x/4.x essa biblioteca nao compila).
   - Para gravar, use a base ESP32-CAM-MB (USB) ou um FTDI (IO0 no GND na hora de gravar).
     Na hora de gravar, tire os fios IO14/IO15 do tanque (nao e obrigatorio, mas evita confusao).

  FIOS (ESP32-CAM -> placa principal do tanque)
   IO14 (TX)  ->  pino 16 da principal         (obrigatorio: leva o controle)
   IO15 (RX)  <-  pino 17 da principal         (recomendado: luzes, vibracao e trocar o endereco pelo app)
   GND        ->  GND da principal             (obrigatorio)
   5V         ->  5V do tanque (regulador/VIN) (o ESP32-CAM precisa de 5 V com folga)

  ENDERECO BLUETOOTH: padrao f8:2f:a8:7b:13:56 (o mesmo gravado no controle).
  Pode ser trocado pelo app (Ajustes > Controle de PS3): o app manda para a principal, que manda para ca.
  Quando conecta: a luz 1 do controle acende fixa e ele treme uma vez (igual ao PS3). Se as 4 luzes ficam piscando, nao conectou.
  O LED vermelho de tras: pisca devagar = esperando o controle | aceso = conectado | pisca rapido = Bluetooth nao ligou.
*/
#include <Arduino.h>
#include <Preferences.h>
#include <driver/gpio.h>
#include <esp_mac.h>
#include <Ps3Controller.h>          // biblioteca "PS3 Controller Host" (Gerenciador de Bibliotecas), a mesma do teste que conectou

#define PINO_TX   14     // -> pino 16 da principal
#define PINO_RX   15     // <- pino 17 da principal (vizinho do IO14 no conector)
#define PINO_LED  33     // LED vermelho da placa (acende com LOW)
#define MAC_PADRAO "f8:2f:a8:7b:13:56"

HardwareSerial Ponte(1);
String mac = MAC_PADRAO;
bool iniciou = false;
uint32_t conectouEm = 0; int reenviosLuz = 0;

void aoConectar() {   // como o console: acende a luz 1 do controle (o controle desliga se nao receber a luz) e da um tremidinho
  conectouEm = millis(); reenviosLuz = 0;
  Ps3.setPlayer(1);
  Serial.println("[CAM] controle conectado: luz 1 acesa no controle");
}

enum { B_X, B_O, B_QUAD, B_TRI, B_L1, B_R1, B_ESQ, B_DIR, B_CIMA, B_BAIXO, B_START, B_SELECT, B_PS, B_L3, B_R3, B_L2, B_R2 };

bool macValido(const String& m) {
  if (m.length() != 17) return false;
  for (int i = 0; i < 17; i++) if (i % 3 == 2 ? m[i] != ':' : !isxdigit((unsigned char)m[i])) return false;
  return true;
}

static const char* const NOME_BOTAO[] = {"X", "BOLA", "QUADRADO", "TRIANGULO", "L1", "R1", "ESQUERDA", "DIREITA", "CIMA", "BAIXO", "START", "SELECT", "PS", "L3", "R3", "L2", "R2"};
void mostraEnvio(uint32_t s, const ps3_t& d, bool lig) {   // Monitor Serial do CAM: o que vai para o tanque
  static uint32_t antes = 0; static int8_t uLX = 0, uLY = 0, uRX = 0, uRY = 0; static uint32_t uAn = 0;
  uint32_t novos = s & ~antes; antes = s;
  if (novos) { Serial.print("[CAM] mandei para o tanque: apertou"); for (int i = 0; i < 17; i++) if ((novos >> i) & 1) { Serial.print(' '); Serial.print(NOME_BOTAO[i]); } Serial.println(); }
  if (!lig) return;
  int8_t lx = d.analog.stick.lx, ly = d.analog.stick.ly, rx = d.analog.stick.rx, ry = d.analog.stick.ry;
  if (millis() - uAn > 250 && (abs(lx - uLX) > 12 || abs(ly - uLY) > 12 || abs(rx - uRX) > 12 || abs(ry - uRY) > 12)) {
    uAn = millis(); uLX = lx; uLY = ly; uRX = rx; uRY = ry;
    Serial.printf("[CAM] mandei para o tanque: analogico ESQ x=%d y=%d | DIR x=%d y=%d\n", lx, ly, rx, ry);
  }
}
// quadro (20 bytes): A5 5A | estado | lx ly rx ry | l2 r2 | botoes (4) | ax ay az (2 cada) | soma
void mandaQuadro() {
  uint8_t q[20];
  bool lig = iniciou && Ps3.isConnected();
  const ps3_t& d = Ps3.data;
  const ps3_button_t& b = d.button;
  uint32_t s = 0;
  if (lig) {
    if (b.cross) s |= 1u << B_X;       if (b.circle) s |= 1u << B_O;
    if (b.square) s |= 1u << B_QUAD;   if (b.triangle) s |= 1u << B_TRI;
    if (b.l1) s |= 1u << B_L1;         if (b.r1) s |= 1u << B_R1;
    if (b.left) s |= 1u << B_ESQ;      if (b.right) s |= 1u << B_DIR;
    if (b.up) s |= 1u << B_CIMA;       if (b.down) s |= 1u << B_BAIXO;
    if (b.start) s |= 1u << B_START;   if (b.select) s |= 1u << B_SELECT;
    if (b.ps) s |= 1u << B_PS;         if (b.l3) s |= 1u << B_L3;
    if (b.r3) s |= 1u << B_R3;         if (b.l2) s |= 1u << B_L2;
    if (b.r2) s |= 1u << B_R2;
  }
  q[0] = 0xA5; q[1] = 0x5A;
  q[2] = lig ? 1 : 0;
  q[3] = lig ? (uint8_t)d.analog.stick.lx : 0; q[4] = lig ? (uint8_t)d.analog.stick.ly : 0;
  q[5] = lig ? (uint8_t)d.analog.stick.rx : 0; q[6] = lig ? (uint8_t)d.analog.stick.ry : 0;
  q[7] = lig ? d.analog.button.l2 : 0;         q[8] = lig ? d.analog.button.r2 : 0;
  q[9] = s; q[10] = s >> 8; q[11] = s >> 16; q[12] = s >> 24;
  int16_t ax = lig ? d.sensor.accelerometer.x : 0, ay = lig ? d.sensor.accelerometer.y : 0, az = lig ? d.sensor.accelerometer.z : 0;
  q[13] = ax; q[14] = ax >> 8; q[15] = ay; q[16] = ay >> 8; q[17] = az; q[18] = az >> 8;
  uint8_t soma = 0x33; for (int i = 2; i < 19; i++) soma += q[i];
  q[19] = soma;
  Ponte.write(q, sizeof(q));
  mostraEnvio(s, d, lig);
}

// comandos da principal (linhas de texto): P1..P4 luzes | V<forca>,<ms> vibra | M<endereco> troca o endereco
void cuidaComandos() {
  static char lin[40]; static uint8_t n = 0;
  int lidos = 0;
  while (Ponte.available() && lidos++ < 200) {
    char c = Ponte.read();
    if (c != '\n') { if (c >= 32 && c < 127 && n < sizeof(lin) - 1) lin[n++] = c; else if (c != '\r') n = 0; continue; }
    lin[n] = 0; n = 0;
    if (!lin[0]) continue;
    Serial.printf("[CAM] recebi do tanque: %s\n", lin);
    bool lig = iniciou && Ps3.isConnected();
    if (lin[0] == 'P') { /* a luz do controle fica sempre na 1, como no console (mostra que conectou) */ }
    else if (lin[0] == 'V' && lig) { int f = 0, ms = 0; if (sscanf(lin + 1, "%d,%d", &f, &ms) == 2) Ps3.setRumble(constrain(f, 0, 100), constrain(ms, 50, 3000)); }
    else if (lin[0] == 'M') {
      String m = String(lin + 1); m.trim(); m.toLowerCase();
      if (macValido(m) && m != mac) {
        Preferences p; p.begin("ps3", false); p.putString("mac", m); p.end();
        Serial.printf("[CAM] novo endereco %s, reiniciando\n", m.c_str());
        delay(200); ESP.restart();
      }
    }
  }
}

void setup() {
  pinMode(PINO_LED, OUTPUT); digitalWrite(PINO_LED, HIGH);
  Serial.begin(115200);
  Ponte.begin(115200, SERIAL_8N1, PINO_RX, PINO_TX);
  gpio_pullup_en((gpio_num_t)PINO_RX);      // fio de volta solto nao gera lixo (pinMode aqui desligaria a serial)
  { Preferences p; p.begin("ps3", true); String m = p.getString("mac", MAC_PADRAO); p.end(); m.toLowerCase(); if (macValido(m)) mac = m; }
  Ps3.attachOnConnect(aoConectar);
  iniciou = Ps3.begin(mac.c_str());
  uint8_t m[6]; esp_read_mac(m, ESP_MAC_BT);
  Serial.printf("[CAM] receptor do controle de PS3: Bluetooth %s, endereco pedido %s, endereco REAL %02x:%02x:%02x:%02x:%02x:%02x\n",
                iniciou ? "ligado" : "FALHOU", mac.c_str(), m[0], m[1], m[2], m[3], m[4], m[5]);
  Serial.printf("[CAM] tanque: IO%d (TX) -> pino 16 da principal, IO%d (RX) <- pino 17\n", PINO_TX, PINO_RX);
}

void loop() {
  uint32_t agora = millis();
  static uint32_t ultQuadro = 0, ultMac = 0, ultAviso = 0;
  static bool estava = false;
  cuidaComandos();
  if (agora - ultQuadro >= 20) { ultQuadro = agora; mandaQuadro(); }
  if (agora - ultMac >= 2000) { ultMac = agora; Ponte.print("\n#MAC " + mac + "\n"); }
  bool lig = iniciou && Ps3.isConnected();
  if (lig != estava) { estava = lig; if (!lig) Serial.println("[CAM] controle desconectado"); }
  // repete a luz 1 algumas vezes (controle generico as vezes perde a primeira) e treme uma vez, como o console
  if (lig && reenviosLuz < 5 && agora - conectouEm > 600UL * (reenviosLuz + 1)) {
    Ps3.setPlayer(1); reenviosLuz++;
    if (reenviosLuz == 2) Ps3.setRumble(60, 250);
  }
  // aceso = conectado | pisca devagar = esperando o controle | pisca rapido = o Bluetooth nao ligou
  digitalWrite(PINO_LED, lig ? LOW : ((agora / (iniciou ? 700 : 100)) % 2 ? LOW : HIGH));
  if (!lig && agora - ultAviso > 10000) {
    ultAviso = agora;
    uint8_t m[6]; esp_read_mac(m, ESP_MAC_BT);
    Serial.printf("[CAM] mandando para o tanque pelo IO%d (%lu quadros por segundo)\n", PINO_TX, 1000UL / 20);
    Serial.printf("[CAM] esperando o controle (aperte PS). Bluetooth %s, endereco REAL %02x:%02x:%02x:%02x:%02x:%02x\n",
                  iniciou ? "ligado" : "NAO LIGOU", m[0], m[1], m[2], m[3], m[4], m[5]);
  }
  delay(2);
}
