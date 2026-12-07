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
 *   /controle                        controle do tanque (joysticks + camera), para outro celular
 *   /tq/j?x=..  /tq/st ...           repassa ao tanque (so as rotas do controle)
 * As fotos vem da pagina do app (camQuadro), so quando tem alguem assistindo.
 */
class CameraWeb {
    interface Acoes {
        void liga(); void desliga(); boolean ligada();
        /** GET no tanque (http://IP-DO-TANQUE + caminho); null se nao respondeu. */
        String tanque(String caminho);
        /** Arquivo do app (assets/www/nome), ou null. */
        byte[] arquivo(String nome);
        /** Alguem esta dirigindo pelo controle da rede. */
        void dirigindo(String caminho);
    }
    // so estas rotas do tanque passam pelo controle da rede
    private static final String[] ROTAS_TANQUE = { "/j?", "/st", "/m?", "/man?", "/p?", "/cen", "/set?k=conducao&", "/set?k=ledModo&", "/vel?" };

    static final int PORTA = 8080;
    private final Acoes acoes;
    private volatile ServerSocket servidor;
    private volatile byte[] quadro;
    private volatile long seq = 0;
    private final Object trava = new Object();
    final AtomicInteger assistindo = new AtomicInteger();

    CameraWeb(Acoes a) { acoes = a; }

    // avisos para o celular dos pais (vigia, baba eletronica): a pagina toca um alarme quando chega um novo
    private final java.util.ArrayList<String[]> avisos = new java.util.ArrayList<>();   // [id, hora, texto]
    private final java.util.HashMap<String, byte[]> fotosAviso = new java.util.HashMap<>();
    private long idAviso = 0;
    synchronized void aviso(String texto, byte[] foto) {
        String id = String.valueOf(++idAviso);
        String hora = new java.text.SimpleDateFormat("HH:mm:ss", java.util.Locale.ROOT).format(new java.util.Date());
        avisos.add(new String[] { id, hora, texto, foto != null ? "1" : "0" });
        if (foto != null) fotosAviso.put(id, foto);
        while (avisos.size() > 20) { String[] v = avisos.remove(0); fotosAviso.remove(v[0]); }
    }
    private synchronized String avisosJson() {
        StringBuilder sb = new StringBuilder("[");
        for (int i = avisos.size() - 1; i >= 0; i--) {
            String[] a = avisos.get(i);
            if (sb.length() > 1) sb.append(',');
            sb.append("{\"id\":").append(a[0]).append(",\"hora\":\"").append(a[1]).append("\",\"foto\":").append(a[3])
              .append(",\"texto\":").append(org.json.JSONObject.quote(a[2])).append('}');
        }
        return sb.append(']').toString();
    }
    private synchronized byte[] fotoAviso(String id) { return fotosAviso.get(id); }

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
            if (cam.startsWith("/avisos")) { responde(out, "application/json", avisosJson()); return; }
            if (cam.startsWith("/fotoaviso")) {
                byte[] f = fotoAviso(cam.replaceAll(".*[?&]id=(\\d+).*", "$1"));
                if (f == null) { responde(out, "text/plain", "sem foto"); return; }
                out.write(("HTTP/1.1 200 OK\r\nContent-Type: image/jpeg\r\nContent-Length: " + f.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                out.write(f); out.flush(); return;
            }
            if (cam.equals("/controle") || cam.startsWith("/controle?") || cam.startsWith("/controle.html")) {
                byte[] b = acoes.arquivo("controle.html");
                if (b == null) { responde(out, "text/plain", "sem controle"); return; }
                out.write(("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: " + b.length + "\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                out.write(b); out.flush(); return;
            }
            if (cam.startsWith("/tq/")) {
                String c = cam.substring(3);
                boolean pode = false;
                for (String r : ROTAS_TANQUE) if (c.startsWith(r) || c.equals(r)) pode = true;
                if (!pode) { erro(out, 403, "rota nao permitida"); return; }
                if (c.startsWith("/j?") && !c.matches(".*[?&]x=0&y=0(&.*)?")) acoes.dirigindo(c);
                String r = acoes.tanque(c);
                if (r == null) { erro(out, 502, "{\"erro\":\"tanque nao respondeu\"}"); return; }
                responde(out, "application/json", r); return;
            }
            if (cam.startsWith("/st")) { responde(out, "application/json", "{\"ligada\":" + (acoes.ligada() ? 1 : 0) + ",\"assistindo\":" + assistindo.get() + "}"); return; }
            responde(out, "text/html; charset=utf-8", PAGINA);
        } catch (Exception ignored) { }
    }

    private static void erro(OutputStream out, int cod, String corpo) throws Exception {
        byte[] b = corpo.getBytes(StandardCharsets.UTF_8);
        out.write(("HTTP/1.1 " + cod + " Erro\r\nContent-Type: application/json\r\nContent-Length: " + b.length
                + "\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
        out.write(b); out.flush();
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
        + "<meta name=viewport content='width=device-width,initial-scale=1'><title>Tanque: câmera e avisos</title>"
        + "<style>body{margin:0;background:#0b1220;color:#e5edf7;font-family:system-ui,sans-serif;text-align:center;padding-bottom:30px}"
        + "img#v{max-width:100%;max-height:60vh;margin-top:12px;border-radius:12px;background:#152238;min-height:200px;min-width:280px}"
        + "button{font-size:16px;border:0;border-radius:10px;padding:10px 18px;margin:8px;background:#38bdf8;color:#04121f;font-weight:600}"
        + "button.s{background:#24344f;color:#e5edf7}.av{max-width:560px;margin:8px auto;text-align:left;background:#152238;border-radius:12px;padding:10px}"
        + ".av b{color:#fbbf24}.av img{width:100%;border-radius:8px;margin-top:6px}#alerta{display:none;background:#dc2626;color:#fff;padding:12px;font-size:20px;font-weight:700}</style></head><body>"
        + "<div id=alerta onclick=\"this.style.display='none'\"></div>"
        + "<h2>Câmera do tanque 🤖</h2><div id=st>...</div><p><a href='/controle' style='color:#38bdf8;font-size:18px'>🕹️ Abrir o controle do tanque</a></p>"
        + "<img id=v src='/video' alt='câmera'><br>"
        + "<button onclick=\"fetch('/liga')\">Ligar a câmera</button><button class=s onclick=\"fetch('/desliga')\">Desligar</button>"
        + "<button class=s onclick='som()'>Testar alarme</button>"
        + "<h3>Avisos</h3><div id=avisos><small>Deixe esta página aberta: quando o tanque mandar um aviso, ela toca um alarme.</small></div>"
        + "<script>let ult=-1,ac;function som(){try{ac=ac||new AudioContext();for(let i=0;i<3;i++){const o=ac.createOscillator(),g=ac.createGain();o.frequency.value=880;g.gain.value=.3;o.connect(g);g.connect(ac.destination);o.start(ac.currentTime+i*.4);o.stop(ac.currentTime+i*.4+.25)}}catch(e){}navigator.vibrate&&navigator.vibrate([300,150,300])}"
        + "function st(){fetch('/st').then(r=>r.json()).then(j=>{document.getElementById('st').textContent=j.ligada?'Câmera ligada':'Câmera desligada no app (toque em Ligar a câmera)'}).catch(()=>{document.getElementById('st').textContent='O app não respondeu'})}"
        + "function av(){fetch('/avisos').then(r=>r.json()).then(l=>{if(!l.length){if(ult<0)ult=0;return}const n=l[0].id;if(ult>=0&&n>ult){som();const a=document.getElementById('alerta');a.textContent='⚠️ '+l[0].texto;a.style.display='block'}ult=n;"
        + "document.getElementById('avisos').innerHTML=l.map(a=>'<div class=av><b>'+a.hora+'</b> '+a.texto.replace(/</g,'&lt;')+(a.foto?'<img src=\"/fotoaviso?id='+a.id+'\">':'')+'</div>').join('')}).catch(()=>{})}"
        + "st();av();setInterval(st,3000);setInterval(av,3000)</script></body></html>";
}
