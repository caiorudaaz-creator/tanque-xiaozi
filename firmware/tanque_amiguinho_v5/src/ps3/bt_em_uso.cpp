// A placa ESP32 libera a memoria do Bluetooth classico ao ligar, a nao ser que o programa diga que usa Bluetooth.
extern "C" bool btInUse() { return true; }
