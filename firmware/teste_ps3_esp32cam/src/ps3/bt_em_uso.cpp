// A placa ESP32 libera a memoria do Bluetooth ao ligar, a nao ser que o programa diga que usa Bluetooth.
// Placa 3.x: btInUse(). Placa 4.x: btClassicInUse() (Bluetooth classico, o que o controle de PS3 usa).
// Na placa 2.x a propria placa ja define btInUse() = true, entao aqui nao precisa.
#include <Arduino.h>
#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 4
extern "C" bool btClassicInUse() { return true; }
#elif defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
extern "C" bool btInUse() { return true; }
#endif
