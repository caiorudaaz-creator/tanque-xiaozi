package br.tanque.amiguinho;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Camera do carrinho no navegador do PC: um servidorzinho na porta 8080 do celular.
 *   http://IP-DO-CELULAR:8080        pagina com a imagem e botoes
 *   /video                           imagem ao vivo (MJPEG)
 *   /liga  /desliga                  liga ou desliga a camera do app
 *   /st                              estado em JSON
 * As fotos vem da pagina do app (camQuadro), so quando tem alguem assistindo.
 */
class CameraWeb {
    interface Acoes { void liga(); void desliga(); boolean ligada(); }

    static final int PORTA = 8080;
    private final Acoes acoes;
    private volatile ServerSocket servidor;
    private volatile byte[] quadro;
    private volatile long seq = 0;
    private final Object trava = new Object();
    final AtomicInteger assistindo = new AtomicInteger();

    CameraWeb(Acoes a) { acoes = a; }

    void novoQuadro(byte[] jpg) {
        synchronized (trava) { quadro = jpg; seq++; trava.notifyAll(); }
    }

    void inicia() {
        Thread t = new Thread(() -> {
            try (ServerSocket ss = new ServerSocket(PORTA)) {
                servidor = ss;
                while (!ss.isClosed()) {
                    Socket s = ss.accept();
                    Thread c = new Thread(() -> atende(s), "camweb-cliente");
                    c.setDaemon(true); c.start();
                }
            } catch (Exception ignored) { }
        }, "camweb");
        t.setDaemon(true); t.start();
    }

    void para() {
        try { if (servidor != null) servidor.close(); } catch (Exception ignored) { }
        synchronized (trava) { trava.notifyAll(); }
    }

    static String endereco() {
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback()) continue;
                for (InetAddress a : Collections.list(ni.getInetAddresses()))
                    if (a instanceof Inet4Address && a.isSiteLocalAddress()) return "http://" + a.getHostAddress() + ":" + PORTA;
            }
        } catch (Exception ignored) { }
        return "";
    }

    private void atende(Socket s) {
        try (Socket sock = s) {
            sock.setSoTimeout(10000);
            BufferedReader in = new BufferedReader(new InputStreamReader(sock.getInputStream(), StandardCharsets.US_ASCII));
            String linha = in.readLine();
            if (linha == null) return;
            String[] p = linha.split(" ");
            String cam = p.length > 1 ? p[1] : "/";
            while ((linha = in.readLine()) != null && !linha.isEmpty()) { /* ignora cabecalhos */ }
            OutputStream out = sock.getOutputStream();
            if (cam.startsWith("/video")) { video(sock, out); return; }
            if (cam.startsWith("/liga")) { acoes.liga(); responde(out, "application/json", "{\"ok\":1}"); return; }
            if (cam.startsWith("/desliga")) { acoes.desliga(); responde(out, "application/json", "{\"ok\":1}"); return; }
            if (cam.startsWith("/st")) { responde(out, "application/json", "{\"ligada\":" + (acoes.ligada() ? 1 : 0) + ",\"assistindo\":" + assistindo.get() + "}"); return; }
            responde(out, "text/html; charset=utf-8", PAGINA);
        } catch (Exception ignored) { }
    }

    private static void responde(OutputStream out, String tipo, String corpo) throws Exception {
        byte[] b = corpo.getBytes(StandardCharsets.UTF_8);
        out.write(("HTTP/1.1 200 OK\r\nContent-Type: " + tipo + "\r\nContent-Length: " + b.length
                + "\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
        out.write(b); out.flush();
    }

    private void video(Socket sock, OutputStream out) throws Exception {
        sock.setSoTimeout(0);
        out.write(("HTTP/1.1 200 OK\r\nContent-Type: multipart/x-mixed-replace; boundary=quadro\r\n"
                + "Cache-Control: no-store\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
        out.flush();
        assistindo.incrementAndGet();
        try {
            long visto = -1;
            while (!sock.isClosed() && servidor != null && !servidor.isClosed()) {
                byte[] q;
                synchronized (trava) {
                    if (seq == visto) trava.wait(2000);
                    if (seq == visto) continue;
                    visto = seq; q = quadro;
                }
                if (q == null) continue;
                out.write(("--quadro\r\nContent-Type: image/jpeg\r\nContent-Length: " + q.length + "\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                out.write(q); out.write("\r\n".getBytes(StandardCharsets.US_ASCII)); out.flush();
            }
        } finally { assistindo.decrementAndGet(); }
    }

    private static final String PAGINA = "<!doctype html><html lang=pt-br><head><meta charset=utf-8>"
        + "<meta name=viewport content='width=device-width,initial-scale=1'><title>Câmera do tanque</title>"
        + "<style>body{margin:0;background:#0b1220;color:#e5edf7;font-family:system-ui,sans-serif;text-align:center}"
        + "img{max-width:100%;max-height:80vh;margin-top:12px;border-radius:12px;background:#152238;min-height:240px;min-width:320px}"
        + "button{font-size:16px;border:0;border-radius:10px;padding:10px 18px;margin:8px;background:#38bdf8;color:#04121f;font-weight:600}"
        + "button.s{background:#24344f;color:#e5edf7}</style></head><body>"
        + "<h2>Câmera do tanque 🤖</h2><div id=st>...</div>"
        + "<img id=v src='/video' alt='câmera'><br>"
        + "<button onclick=\"fetch('/liga')\">Ligar a câmera</button><button class=s onclick=\"fetch('/desliga')\">Desligar</button>"
        + "<script>function st(){fetch('/st').then(r=>r.json()).then(j=>{document.getElementById('st').textContent=j.ligada?'Câmera ligada':'Câmera desligada no app (toque em Ligar a câmera)'}).catch(()=>{document.getElementById('st').textContent='O app não respondeu'})}"
        + "st();setInterval(st,3000)</script></body></html>";
}
