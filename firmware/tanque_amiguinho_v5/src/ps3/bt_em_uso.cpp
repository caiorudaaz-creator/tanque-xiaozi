// Placa ESP32 3.x/4.x: sem isto a placa libera a memoria do Bluetooth ao ligar e o controle nao funciona.
// Na placa 2.x a propria placa ja define btInUse() = true, entao aqui nao precisa.
#include <Arduino.h>
#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
extern "C" bool btInUse() { return true; }
#endif
