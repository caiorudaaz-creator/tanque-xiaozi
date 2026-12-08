#!/bin/sh
# compila o tanque virtual (precisa de g++)
cd "$(dirname "$0")" && g++ -std=c++17 -O1 -w -I stubs sim.cpp -o tanque_virtual && echo "pronto: ./tanque_virtual"
