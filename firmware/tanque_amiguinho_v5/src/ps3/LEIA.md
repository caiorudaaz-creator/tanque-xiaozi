Cópia da biblioteca "PS3 Controller Host" 1.1.0 (Jeffrey van Pernis, https://github.com/jvpernis/esp32-ps3),
com 3 ajustes para compilar na placa ESP32 3.x/4.x:
- ps3.c: #include "esp_mac.h"
- ps3_spp.c: esp_spp_init() -> esp_spp_enhanced_init(); esp_bt_dev_set_device_name() -> esp_bt_gap_set_device_name()
Fica dentro da pasta do programa: não precisa instalar a biblioteca no Arduino (se tiver instalado, pode deixar ou apagar).
