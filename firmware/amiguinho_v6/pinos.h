// ============================================================================
// PINOS DA PLACA (ESP32 DevKit soldada no chassi do tanque)
// ============================================================================
#pragma once

// Ponte H L298N
#define PINO_DIR_A   27   // motor DIREITO
#define PINO_DIR_B   26
#define PINO_ESQ_A   25   // motor ESQUERDO
#define PINO_ESQ_B   33

// Sensor de distancia HC-SR04 (ECHO pelo divisor 1k/2k)
#define PINO_TRIG    14
#define PINO_ECHO    34

// Servo do rosto (sobe e desce)
#define PINO_ROSTO   23

// Matriz de LEDs WS2812 5x5 (330 ohm no fio de dados)
#define PINO_LEDS    19

// Bateria: divisor 100k (bateria) / 22k (GND)
#define PINO_BATERIA 32

// Giroscopio MPU-6050 (I2C)
#define PINO_SDA     21
#define PINO_SCL     22

// Fio do ESP32-CAM que recebe o controle de PS3
#define PINO_CAM_RX  16   // <- TX do CAM (IO14)
#define PINO_CAM_TX  17   // -> RX do CAM (IO15)

// Canais de PWM (0..3 motores, 4 servo: timer separado)
#define CANAL_DIR_A  0
#define CANAL_DIR_B  1
#define CANAL_ESQ_A  2
#define CANAL_ESQ_B  3
#define CANAL_ROSTO  4
