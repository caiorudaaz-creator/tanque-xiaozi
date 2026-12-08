#pragma once
struct MDNSFalso { void begin(const char*) {} void addService(const char*, const char*, int) {} };
extern MDNSFalso MDNS;
