#pragma once
// servidor HTTP de verdade (sockets) com a mesma cara do WebServer do ESP32
#include "Arduino.h"
#include <map>
#include <vector>
#include <sys/socket.h>
#include <netinet/in.h>
#include <unistd.h>
#include <fcntl.h>
#include <poll.h>

class WebServer {
  int porta, fd = -1, cli = -1;
  std::map<std::string, std::function<void()>> rotas; std::function<void()> naoAchou;
  std::map<std::string, std::string> args; std::vector<std::string> cabecalhos;
  static std::string decodifica(const std::string& s) {
    std::string r; for (size_t i = 0; i < s.size(); i++) {
      if (s[i] == '+') r += ' ';
      else if (s[i] == '%' && i + 2 < s.size()) { r += (char)strtol(s.substr(i + 1, 2).c_str(), nullptr, 16); i += 2; }
      else r += s[i];
    } return r;
  }
 public:
  WebServer(int p) : porta(p) { const char* e = getenv("SIM_PORTA"); if (e) porta = atoi(e); }
  void on(const char* p, std::function<void()> f) { rotas[p] = f; }
  void onNotFound(std::function<void()> f) { naoAchou = f; }
  void begin() {
    fd = socket(AF_INET, SOCK_STREAM, 0); int um = 1; setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, &um, sizeof(um));
    sockaddr_in a{}; a.sin_family = AF_INET; a.sin_port = htons(porta); a.sin_addr.s_addr = htonl(INADDR_ANY);
    if (bind(fd, (sockaddr*)&a, sizeof(a)) < 0) { perror("bind"); exit(1); }
    listen(fd, 32); fcntl(fd, F_SETFL, O_NONBLOCK);
    printf("[sim] tanque virtual em http://localhost:%d\n", porta); fflush(stdout);
  }
  bool hasArg(const char* k) { return args.count(k); }
  String arg(const char* k) { auto it = args.find(k); return it == args.end() ? String("") : String(it->second); }
  void sendHeader(const char* k, const char* v) { cabecalhos.push_back(std::string(k) + ": " + v); }
  void send(int cod, const char* tipo, const String& corpo) {
    if (cli < 0) return;
    std::string r = "HTTP/1.1 " + std::to_string(cod) + " OK\r\nContent-Type: " + tipo + "\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\nContent-Length: " + std::to_string(corpo.length()) + "\r\n";
    for (auto& c : cabecalhos) if (c.rfind("Access-Control", 0) != 0) r += c + "\r\n";
    r += "\r\n" + corpo.s;
    size_t enviado = 0; while (enviado < r.size()) { ssize_t n = ::send(cli, r.data() + enviado, r.size() - enviado, MSG_NOSIGNAL); if (n <= 0) break; enviado += n; }
    close(cli); cli = -1;
  }
  void send_P(int cod, const char* tipo, const char* corpo) { send(cod, tipo, String(corpo)); }
  void handleClient() {
    for (int volta = 0; volta < 8; volta++) {
      cli = accept(fd, nullptr, nullptr); if (cli < 0) return;
      std::string req; char b[4096]; pollfd p{cli, POLLIN, 0};
      while (req.find("\r\n\r\n") == std::string::npos && poll(&p, 1, 200) > 0) { ssize_t n = recv(cli, b, sizeof(b), 0); if (n <= 0) break; req.append(b, n); }
      size_t a = req.find(' '), z = req.find(' ', a + 1);
      if (a == std::string::npos || z == std::string::npos) { close(cli); cli = -1; continue; }
      std::string metodo = req.substr(0, a), url = req.substr(a + 1, z - a - 1), cam = url, q;
      size_t qi = url.find('?'); if (qi != std::string::npos) { cam = url.substr(0, qi); q = url.substr(qi + 1); }
      args.clear(); cabecalhos.clear();
      size_t i = 0; while (i < q.size()) { size_t e = q.find('&', i); if (e == std::string::npos) e = q.size(); std::string par = q.substr(i, e - i); size_t ig = par.find('='); if (!par.empty()) args[decodifica(par.substr(0, ig))] = ig == std::string::npos ? "" : decodifica(par.substr(ig + 1)); i = e + 1; }
      if (metodo == "OPTIONS") { send(204, "text/plain", String("")); continue; }
      auto it = rotas.find(cam);
      if (it != rotas.end()) it->second(); else if (naoAchou) naoAchou();
      if (cli >= 0) { close(cli); cli = -1; }
    }
  }
};
