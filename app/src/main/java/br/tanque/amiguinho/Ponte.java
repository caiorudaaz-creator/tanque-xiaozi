package br.tanque.amiguinho;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.net.Network;
import android.util.Base64;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;

import org.json.JSONObject;

import java.security.SecureRandom;
import java.util.Iterator;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import okhttp3.MediaType;
import okhttp3.MultipartBody;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;
import okio.ByteString;

/**
 * Tudo o que a pagina pede ao Android passa por aqui, por dois caminhos:
 *   Android.agora(nome, json)        -> resposta na hora (texto)
 *   Android.pede(id, nome, json)     -> resposta depois em ponte.volta(id, status, texto)
 * E o Android avisa a pagina com ponte.evento(nome, dados).
 */
final class Ponte {
    private final MainActivity app;
    private final Redes redes;
    private final Musica musica;
    private final Bluetooth bt;
    private final PaginaWeb web;
    private final Arquivos arquivos;
    private final SharedPreferences prefs;
    private final ExecutorService pool = Executors.newCachedThreadPool();
    private volatile WebSocket ws;
    private volatile Voz voz;
    private volatile boolean vozNativa = false;
    private android.speech.tts.TextToSpeech tts;
    private volatile boolean ttsPronto = false;

    Ponte(MainActivity app) {
        this.app = app;
        redes = new Redes(app);
        musica = new Musica(app);
        bt = new Bluetooth(app);
        web = new PaginaWeb(app, (id, nome, args) -> {
            try { evento("web:cmd", new JSONObject().put("id", id).put("nome", nome).put("args", args).toString()); } catch (Exception ignorado) { }
        });
        web.inicia();
        arquivos = new Arquivos(app);
        prefs = app.getSharedPreferences("amiguinho", Context.MODE_PRIVATE);
        trazDoAppAntigo(app.getSharedPreferences("tanque", Context.MODE_PRIVATE));
        tts = new android.speech.tts.TextToSpeech(app, st -> {
            if (st == android.speech.tts.TextToSpeech.SUCCESS) { tts.setLanguage(new Locale("pt", "BR")); ttsPronto = true; }
        });
    }

    void fim() {
        WebSocket w = ws; ws = null;
        if (w != null) w.close(1000, "fim");
        Voz v = voz; if (v != null) v.fim();
        musica.paraRitmo();
        web.para();
        try { tts.shutdown(); } catch (Exception ignorado) { }
        pool.shutdownNow();
    }

    // ------------------------------------------------------------------ chamadas da pagina
    @JavascriptInterface
    public String agora(String nome, String args) {
        try {
            JSONObject a = new JSONObject(args == null || args.isEmpty() ? "{}" : args);
            switch (nome) {
                case "ids": return ids();
                case "novoId": return novoId();
                case "usaId": return usaId(a.optString("mac"), a.optString("uuid"));
                case "guarda": prefs.edit().putString("js_" + a.getString("k"), a.optString("v")).apply(); return "ok";
                case "guardado": return prefs.getString("js_" + a.getString("k"), "");
                case "wsAbre": wsAbre(a.getString("url"), a.optJSONObject("cab")); return "ok";
                case "wsTexto": { WebSocket w = ws; return w != null && w.send(a.getString("t")) ? "ok" : ""; }
                case "wsAudio": { WebSocket w = ws; return w != null && w.send(ByteString.of(Base64.decode(a.getString("b64"), Base64.NO_WRAP))) ? "ok" : ""; }
                case "wsFecha": { WebSocket w = ws; ws = null; if (w != null) w.close(1000, "tchau"); return "ok"; }
                case "vozLiga":
                    try { if (voz == null) voz = new Voz(); vozNativa = true; return "ok"; }
                    catch (Throwable t) { vozNativa = false; return ""; }
                case "vozAceita": { Voz v = voz; if (v != null) { v.aceita = a.optBoolean("sim"); if (!v.aceita) v.cala(); } return "ok"; }
                case "vozSegura": { Voz v = voz; if (v != null) { v.segura = a.optBoolean("sim"); if (v.segura) { v.aceita = false; v.cala(); } } return "ok"; }
                case "vozCala": { Voz v = voz; if (v != null) v.cala(); return "ok"; }
                case "vozEstado": {
                    Voz v = voz;
                    if (v == null) return "{\"tocando\":false,\"nivel\":0}";
                    return "{\"tocando\":" + v.tocando() + ",\"nivel\":" + Musica.fmt(v.nivel) + (v.erro != null ? ",\"erro\":" + JSONObject.quote(v.erro) : "") + "}";
                }
                case "fala": return fala(a.getString("texto"), (float) a.optDouble("tom", 1.2), (float) a.optDouble("vel", 1.0)) ? "ok" : "";
                case "spotify": return spotify(a.optString("acao"), a.optString("busca"));
                case "volume": if (a.has("pct")) musica.volume(a.getInt("pct")); return String.valueOf(musica.volume());
                case "altoFalante": musica.altoFalante(); return "ok";
                case "memoriaGuarda": return arquivos.guardaMemoria(a.getString("json"));
                case "memoriaLe": return arquivos.leMemoria();
                case "fotoGuarda": return arquivos.guardaFoto(Base64.decode(a.getString("jpeg"), Base64.NO_WRAP), a.optString("nome", "amiguinho"));
                case "brilho": {
                    final float v = (float) a.optDouble("v", -1);
                    app.runOnUiThread(() -> {
                        WindowManager.LayoutParams lp = app.getWindow().getAttributes();
                        lp.screenBrightness = v < 0 ? WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE : Math.max(0.01f, Math.min(1f, v));
                        app.getWindow().setAttributes(lp);
                    });
                    return "ok";
                }
                case "rede": return redes.resumo();
                case "copia": {
                    final String t = a.optString("texto");
                    app.runOnUiThread(() -> ((ClipboardManager) app.getSystemService(Context.CLIPBOARD_SERVICE))
                            .setPrimaryClip(ClipData.newPlainText("Amiguinho", t)));
                    return "ok";
                }
                case "webEndereco": return PaginaWeb.endereco();
                case "webAssistindo": return String.valueOf(web.assistindo.get());
                case "webQuadro": web.quadro(Base64.decode(a.getString("jpeg"), Base64.NO_WRAP)); return "ok";
                case "webEstado": web.estado(a.getString("json")); return "ok";
                case "webResposta": web.resposta(a.getLong("id"), a.optString("texto")); return "ok";
                case "webAviso": web.aviso(a.optString("texto"), a.has("jpeg") ? Base64.decode(a.getString("jpeg"), Base64.NO_WRAP) : null); return "ok";
                case "btLista": return bt.lista();
                case "btConecta": return bt.conecta(a.optString("nome"));
                case "btTela": bt.abreTela(); return "ok";
                case "versao": return app.versao();
                default: return "";
            }
        } catch (Exception e) {
            return "";
        }
    }

    @JavascriptInterface
    public void pede(final int id, final String nome, final String args) {
        pool.execute(() -> {
            int st = 0;
            String txt;
            try {
                JSONObject a = new JSONObject(args == null || args.isEmpty() ? "{}" : args);
                switch (nome) {
                    case "tanque": {
                        String[] r = redes.tanque(a.getString("url"), a.optInt("espera", 2000));
                        st = Integer.parseInt(r[0]); txt = r[1];
                        break;
                    }
                    case "placaGrava": {
                        String[] r = redes.tanqueGrava(a.getString("url"), Base64.decode(a.getString("b64"), Base64.NO_WRAP));
                        st = Integer.parseInt(r[0]); txt = r[1];
                        break;
                    }
                    case "acha": txt = redes.acha(); st = txt.isEmpty() ? 404 : 200; break;
                    case "http": {
                        Request.Builder rb = new Request.Builder().url(a.getString("url"));
                        cabecalhos(rb, a.optJSONObject("cab"));
                        String metodo = a.optString("metodo", "GET");
                        if ("GET".equals(metodo)) rb.get();
                        else rb.method(metodo, RequestBody.create(a.optString("corpo"), MediaType.parse("application/json")));
                        String[] r = internet(rb.build(), 30);
                        st = Integer.parseInt(r[0]); txt = r[1];
                        break;
                    }
                    case "foto": {
                        byte[] jpg = Base64.decode(a.getString("jpeg"), Base64.NO_WRAP);
                        RequestBody corpo = new MultipartBody.Builder().setType(MultipartBody.FORM)
                                .addFormDataPart("question", a.optString("pergunta"))
                                .addFormDataPart("file", "camera.jpg", RequestBody.create(jpg, MediaType.parse("image/jpeg")))
                                .build();
                        Request.Builder rb = new Request.Builder().url(a.getString("url")).post(corpo);
                        cabecalhos(rb, a.optJSONObject("cab"));
                        String[] r = internet(rb.build(), 40);
                        st = Integer.parseInt(r[0]); txt = r[1];
                        break;
                    }
                    default: txt = "nao existe: " + nome;
                }
            } catch (Exception e) {
                txt = e.toString();
            }
            app.js("ponte.volta(" + id + "," + st + "," + JSONObject.quote(txt) + ")");
        });
    }

    // ------------------------------------------------------------------ internet
    private static void cabecalhos(Request.Builder rb, JSONObject h) throws Exception {
        if (h == null) return;
        for (Iterator<String> it = h.keys(); it.hasNext(); ) { String k = it.next(); rb.header(k, h.getString(k)); }
    }

    /** Tenta cada rede com internet ate uma responder. {status, corpo}; status 0 = nenhuma respondeu. */
    private String[] internet(Request req, long leituraSeg) {
        StringBuilder erros = new StringBuilder();
        for (Network n : redes.internet()) {
            try (Response r = redes.cliente(n, leituraSeg).newCall(req).execute()) {
                redes.deuCerto(n);
                return new String[]{String.valueOf(r.code()), r.body() != null ? r.body().string() : ""};
            } catch (Exception e) {
                erros.append(e).append('\n');
            }
        }
        return new String[]{"0", erros.toString()};
    }

    private void wsAbre(String url, JSONObject cab) throws Exception {
        WebSocket velho = ws; ws = null;
        if (velho != null) velho.cancel();
        Request.Builder rb = new Request.Builder().url(url);
        cabecalhos(rb, cab);
        final Request req = rb.build();
        pool.execute(() -> {
            Network n = redes.internet().get(0);
            ws = redes.cliente(n, 0).newWebSocket(req, new WebSocketListener() {
                @Override public void onOpen(WebSocket w, Response r) { if (w == ws) evento("ws:aberto", ""); }
                @Override public void onMessage(WebSocket w, String t) {
                    if (w != ws) return;
                    Voz v = voz;
                    if (v != null && !v.segura && t.contains("\"tts\"") && t.contains("\"start\"")) v.aceita = true;   // fala nova: volta a aceitar audio (menos quando o app cortou a resposta)
                    evento("ws:texto", t);
                }
                @Override public void onMessage(WebSocket w, ByteString b) {
                    if (w != ws) return;
                    Voz v = voz;
                    if (vozNativa && v != null) v.recebe(b.toByteArray());
                    else evento("ws:audio", Base64.encodeToString(b.toByteArray(), Base64.NO_WRAP));
                }
                @Override public void onClosing(WebSocket w, int code, String motivo) { w.close(1000, null); }
                @Override public void onClosed(WebSocket w, int code, String motivo) {
                    if (w == ws) { ws = null; evento("ws:fechou", code + " " + motivo); }
                }
                @Override public void onFailure(WebSocket w, Throwable t, Response r) {
                    if (w == ws) { ws = null; evento("ws:fechou", (r != null ? "HTTP " + r.code() + " " : "") + t); }
                }
            });
        });
    }

    /** app 1.x: o mesmo ID de dispositivo (nao precisa ativar de novo) e o que a pagina guardava */
    private void trazDoAppAntigo(SharedPreferences velho) {
        if (prefs.contains("mac") || !velho.contains("mac")) return;
        SharedPreferences.Editor ed = prefs.edit();
        for (java.util.Map.Entry<String, ?> e : velho.getAll().entrySet())
            if (e.getValue() instanceof String) ed.putString(e.getKey(), (String) e.getValue());
        ed.apply();
    }

    // ------------------------------------------------------------------ resto
    void evento(String nome, String dados) {
        app.js("ponte.evento(" + JSONObject.quote(nome) + "," + JSONObject.quote(dados) + ")");
    }

    private String ids() {
        String mac = prefs.getString("mac", null), uuid = prefs.getString("uuid", null);
        if (mac == null || uuid == null) return novoId();
        return "{\"mac\":" + JSONObject.quote(mac) + ",\"uuid\":" + JSONObject.quote(uuid) + "}";
    }

    private String novoId() {
        byte[] m = new byte[6];
        new SecureRandom().nextBytes(m);
        m[0] = (byte) ((m[0] & 0xFC) | 0x02);   // endereco "local": nunca igual ao de um aparelho de verdade
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < 6; i++) sb.append(i > 0 ? ":" : "").append(String.format("%02x", m[i] & 0xFF));
        prefs.edit().putString("mac", sb.toString()).putString("uuid", UUID.randomUUID().toString()).apply();
        return ids();
    }

    private String usaId(String mac, String uuid) {
        if (mac == null || !mac.matches("(?i)^([0-9a-f]{2}:){5}[0-9a-f]{2}$") || uuid == null || uuid.trim().length() < 8) return "";
        prefs.edit().putString("mac", mac.toLowerCase(Locale.US)).putString("uuid", uuid.trim()).apply();
        return ids();
    }

    private boolean fala(String texto, float tom, float vel) {
        if (!ttsPronto) return false;
        tts.setPitch(tom);
        tts.setSpeechRate(vel);
        tts.speak(texto, android.speech.tts.TextToSpeech.QUEUE_FLUSH, null, "amiguinho");
        return true;
    }

    private String spotify(String acao, String busca) {
        switch (acao) {
            case "tem": return musica.temSpotify() ? "sim" : "nao";
            case "toca": musica.toca(busca); return "ok";
            case "tocando": return musica.tocando() ? "sim" : "nao";
            case "porTras": return musica.podePorTras() ? "sim" : "nao";
            case "pedePorTras": musica.pedePorTras(); return "ok";
            case "podeVoltar": return musica.podeVoltar() ? "sim" : "nao";
            case "pedeVoltar": musica.pedeVoltar(); return "ok";
            case "jeito": return musica.jeito;
            case "ritmo": return musica.ouveRitmo(f -> evento("batida", Musica.fmt(f))) ? "ok" : "";
            case "semRitmo": musica.paraRitmo(); return "ok";
            default: musica.controla(acao); return "ok";
        }
    }
}
