package br.tanque.amiguinho;

import android.content.Context;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Pagina do amiguinho para outro celular ou PC na mesma rede: http://IP-DO-CELULAR:8080
 *   /             a pagina (assets/www/remoto.html): camera ao vivo, baba eletronica, musiquinhas, comandos
 *   /video        camera ao vivo (MJPEG). Os quadros vem da pagina do app, so enquanto alguem assiste.
 *   /cmd?nome=&args=   um comando: vai para o app (o mesmo caminho da voz) e volta a resposta
 *   /st           estado (o app atualiza)          /avisos  avisos da baba (com foto)
 */
final class PaginaWeb {
    interface Ouvinte { void comando(long id, String nome, String args); }

    static final int PORTA = 8080;
    private final Context ctx;
    private final Ouvinte ouvinte;
    private volatile ServerSocket servidor;
    private volatile byte[] quadro;
    private volatile long seqQuadro = 0;
    private final Object trava = new Object();
    final AtomicInteger assistindo = new AtomicInteger();
    private volatile String estado = "{}";
    private final AtomicLong ids = new AtomicLong();
    private final Map<Long, String[]> respostas = new ConcurrentHashMap<>();

    // avisos (a pagina toca um alarme quando chega um novo)
    private final ArrayList<String[]> avisos = new ArrayList<>();   // [id, hora, texto, temFoto]
    private final HashMap<String, byte[]> fotos = new HashMap<>();
    private long idAviso = 0;

    PaginaWeb(Context c, Ouvinte o) { ctx = c; ouvinte = o; }

    void quadro(byte[] jpg) { synchronized (trava) { quadro = jpg; seqQuadro++; trava.notifyAll(); } }
    void estado(String json) { estado = json; }
    void resposta(long id, String texto) {
        String[] r = respostas.get(id);
        if (r != null) synchronized (r) { r[0] = texto; r.notifyAll(); }
    }
    synchronized void aviso(String texto, byte[] foto) {
        String id = String.valueOf(++idAviso);
        String hora = new java.text.SimpleDateFormat("HH:mm:ss", java.util.Locale.ROOT).format(new java.util.Date());
        avisos.add(new String[]{id, hora, texto, foto != null ? "1" : "0"});
        if (foto != null) fotos.put(id, foto);
        while (avisos.size() > 30) { String[] v = avisos.remove(0); fotos.remove(v[0]); }
    }
    private synchronized String avisosJson() {
        StringBuilder sb = new StringBuilder("[");
        for (int i = avisos.size() - 1; i >= 0; i--) {
            String[] a = avisos.get(i);
            if (sb.length() > 1) sb.append(',');
            sb.append("{\"id\":").append(a[0]).append(",\"hora\":\"").append(a[1]).append("\",\"foto\":").append(a[3])
              .append(",\"texto\":").append(JSONObject.quote(a[2])).append('}');
        }
        return sb.append(']').toString();
    }
    private synchronized byte[] foto(String id) { return fotos.get(id); }

    void inicia() {
        if (servidor != null) return;
        Thread t = new Thread(() -> {
            try (ServerSocket ss = new ServerSocket(PORTA)) {
                servidor = ss;
                while (!ss.isClosed()) {
                    Socket s = ss.accept();
                    Thread c = new Thread(() -> atende(s), "web-cliente");
                    c.setDaemon(true); c.start();
                }
            } catch (Exception ignorado) { } finally { servidor = null; }
        }, "web");
        t.setDaemon(true); t.start();
    }

    void para() {
        try { if (servidor != null) servidor.close(); } catch (Exception ignorado) { }
        synchronized (trava) { trava.notifyAll(); }
    }

    static String endereco() {
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback()) continue;
                for (InetAddress a : Collections.list(ni.getInetAddresses()))
                    if (a instanceof Inet4Address && a.isSiteLocalAddress()) return "http://" + a.getHostAddress() + ":" + PORTA;
            }
        } catch (Exception ignorado) { }
        return "";
    }

    private static String parametro(String caminho, String nome) {
        int q = caminho.indexOf('?');
        if (q < 0) return "";
        for (String par : caminho.substring(q + 1).split("&")) {
            int i = par.indexOf('=');
            if (i > 0 && par.substring(0, i).equals(nome)) try { return URLDecoder.decode(par.substring(i + 1), "UTF-8"); } catch (Exception e) { return ""; }
        }
        return "";
    }

    private void atende(Socket s) {
        try (Socket sock = s) {
            sock.setSoTimeout(15000);
            BufferedReader in = new BufferedReader(new InputStreamReader(sock.getInputStream(), StandardCharsets.UTF_8));
            String linha = in.readLine();
            if (linha == null) return;
            String[] p = linha.split(" ");
            String cam = p.length > 1 ? p[1] : "/";
            while ((linha = in.readLine()) != null && !linha.isEmpty()) { /* cabecalhos: nao precisa */ }
            OutputStream out = sock.getOutputStream();
            if (cam.startsWith("/video")) { video(sock, out); return; }
            if (cam.startsWith("/st")) { responde(out, 200, "application/json", estado.replaceFirst("\\{", "{\"assistindo\":" + assistindo.get() + ",")); return; }
            if (cam.startsWith("/avisos")) { responde(out, 200, "application/json", avisosJson()); return; }
            if (cam.startsWith("/foto")) {
                byte[] f = foto(parametro(cam, "id"));
                if (f == null) { responde(out, 404, "text/plain", "sem foto"); return; }
                binario(out, "image/jpeg", f); return;
            }
            if (cam.startsWith("/cmd")) {
                long id = ids.incrementAndGet();
                String[] r = new String[1];
                respostas.put(id, r);
                try {
                    ouvinte.comando(id, parametro(cam, "nome"), parametro(cam, "args"));
                    synchronized (r) { if (r[0] == null) r.wait(30000); }
                } finally { respostas.remove(id); }
                responde(out, 200, "application/json", new JSONObject().put("texto", r[0] == null ? "o app não respondeu" : r[0]).toString());
                return;
            }
            byte[] pagina = arquivo("www/remoto.html");
            if (pagina == null) { responde(out, 404, "text/plain", "sem pagina"); return; }
            binario(out, "text/html; charset=utf-8", pagina);
        } catch (Exception ignorado) { }
    }

    private byte[] arquivo(String nome) {
        try (InputStream i = ctx.getAssets().open(nome)) {
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            byte[] buf = new byte[8192]; int n;
            while ((n = i.read(buf)) > 0) b.write(buf, 0, n);
            return b.toByteArray();
        } catch (Exception e) { return null; }
    }

    private static void responde(OutputStream out, int cod, String tipo, String corpo) throws Exception {
        byte[] b = corpo.getBytes(StandardCharsets.UTF_8);
        out.write(("HTTP/1.1 " + cod + " OK\r\nContent-Type: " + tipo + "\r\nContent-Length: " + b.length
                + "\r\nCache-Control: no-store\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
        out.write(b); out.flush();
    }
    private static void binario(OutputStream out, String tipo, byte[] b) throws Exception {
        out.write(("HTTP/1.1 200 OK\r\nContent-Type: " + tipo + "\r\nContent-Length: " + b.length + "\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
        out.write(b); out.flush();
    }

    private void video(Socket sock, OutputStream out) throws Exception {
        sock.setSoTimeout(0);
        out.write(("HTTP/1.1 200 OK\r\nContent-Type: multipart/x-mixed-replace; boundary=quadro\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
        out.flush();
        assistindo.incrementAndGet();
        try {
            long visto = -1;
            while (!sock.isClosed() && servidor != null) {
                byte[] q;
                synchronized (trava) {
                    if (seqQuadro == visto) trava.wait(2000);
                    if (seqQuadro == visto) continue;
                    visto = seqQuadro; q = quadro;
                }
                if (q == null) continue;
                out.write(("--quadro\r\nContent-Type: image/jpeg\r\nContent-Length: " + q.length + "\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                out.write(q); out.write("\r\n".getBytes(StandardCharsets.US_ASCII)); out.flush();
            }
        } finally { assistindo.decrementAndGet(); }
    }
}
