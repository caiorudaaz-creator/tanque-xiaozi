package br.tanque.amiguinho;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.media.audiofx.Visualizer;
import android.view.KeyEvent;
import android.app.SearchManager;
import android.provider.MediaStore;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.URL;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Iterator;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import okhttp3.Dns;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;
import okio.ByteString;

/**
 * Casca do app: mostra a pagina (assets/www) num WebView e da a ela o que o navegador nao deixa:
 *  - conexao WebSocket com cabecalhos (Authorization, Device-Id...) para o XiaoZhi;
 *  - XiaoZhi pela internet (4G) e tanque pelo Wi-Fi "Tanque" (sem internet) AO MESMO TEMPO;
 *  - microfone liberado e tela sempre acesa.
 */
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final int PEDE_MIC = 1, PEDE_FOTOS = 2;
    private android.webkit.ValueCallback<android.net.Uri[]> escolhaFotos;
    private android.speech.tts.TextToSpeech tts;
    private volatile boolean ttsOk = false;

    private WebView web;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final ExecutorService pool = Executors.newCachedThreadPool();
    private ConnectivityManager cm;
    private volatile Network wifi, celular;
    private ConnectivityManager.NetworkCallback cbWifi, cbCel;
    private WebSocket ws;
    private PermissionRequest pedidoPendente;
    private SharedPreferences prefs;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        prefs = getSharedPreferences("tanque", MODE_PRIVATE);
        cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        vigiaRedes();

        web = new WebView(this);
        setContentView(web);
        telaCheia();
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        web.addJavascriptInterface(new Ponte(), "Android");
        camWeb = new CameraWeb(new CameraWeb.Acoes() {   // camera do carrinho no navegador do PC (porta 8080)
            public void liga() { js("window.visao && !visao.ligada && visao.liga().then(function(){ window.atualizaBotoesCam && atualizaBotoesCam(); })"); }
            public void desliga() { js("window.visao && visao.ligada && (visao.desliga(), window.atualizaBotoesCam && atualizaBotoesCam())"); }
            public boolean ligada() { return camLigada; }
            public String tanque(String caminho) { return tanqueAgora("http://" + tqHost + caminho); }
            public byte[] arquivo(String nome) {
                try (InputStream in = getAssets().open("www/" + nome)) {
                    java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream();
                    byte[] buf = new byte[8192]; int n;
                    while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
                    return bo.toByteArray();
                } catch (Exception e) { return null; }
            }
            public void dirigindo(String caminho) { js("window.controleUsado && controleUsado(" + q(caminho) + ")"); }
        });
        camWeb.inicia();
        cacheVoz = new CacheVoz(new java.io.File(getFilesDir(), "voz"));
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (!HOST.equals(u.getHost())) return null;
                String p = u.getPath();
                if (p == null || p.equals("/")) p = "/www/index.html";
                try {
                    InputStream in = getAssets().open(p.substring(1));
                    String tipo = p.endsWith(".js") || p.endsWith(".mjs") ? "text/javascript"
                            : p.endsWith(".wasm") ? "application/wasm"
                            : p.endsWith(".css") ? "text/css"
                            : p.endsWith(".html") ? "text/html" : "application/octet-stream";
                    return new WebResourceResponse(tipo, "utf-8", in);
                } catch (Exception e) {
                    return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, null);
                }
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest req) {
                ui.post(() -> {
                    if (temMic() && temCam()) req.grant(req.getResources());
                    else { pedidoPendente = req; requestPermissions(PERMS, PEDE_MIC); }
                });
            }
            // <input type=file>: escolher fotos da familia na galeria
            @Override
            public boolean onShowFileChooser(WebView w, android.webkit.ValueCallback<android.net.Uri[]> cb, FileChooserParams p) {
                if (escolhaFotos != null) escolhaFotos.onReceiveValue(null);
                escolhaFotos = cb;
                android.content.Intent i = new android.content.Intent(android.content.Intent.ACTION_GET_CONTENT);
                i.addCategory(android.content.Intent.CATEGORY_OPENABLE);
                i.setType("image/*");
                i.putExtra(android.content.Intent.EXTRA_ALLOW_MULTIPLE, true);
                try { startActivityForResult(android.content.Intent.createChooser(i, "Fotos da família"), PEDE_FOTOS); }
                catch (Exception e) { escolhaFotos = null; return false; }
                return true;
            }
        });
        tts = new android.speech.tts.TextToSpeech(this, st -> {
            if (st == android.speech.tts.TextToSpeech.SUCCESS) {
                tts.setLanguage(new java.util.Locale("pt", "BR"));
                ttsOk = true;
            }
        });
        if (!temMic() || !temCam()) requestPermissions(PERMS, PEDE_MIC);
        // pagina servida por "https" interno: assim o navegador libera microfone e WebCodecs
        web.loadUrl("https://" + HOST + "/www/index.html");
    }

    private volatile String tqHost = "192.168.4.1";
    /** GET sincrono no tanque (para o controle da rede); null se nao respondeu. */
    private String tanqueAgora(String url) {
        HttpURLConnection c = null;
        try {
            Network w = wifi;
            URL u = new URL(url);
            c = (HttpURLConnection) (w != null ? w.openConnection(u) : u.openConnection());
            c.setConnectTimeout(1500); c.setReadTimeout(2000);
            if (c.getResponseCode() != 200) return null;
            try (InputStream in = c.getInputStream()) {
                java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream();
                byte[] buf = new byte[2048]; int n;
                while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
                return bo.toString("UTF-8");
            }
        } catch (Exception e) { return null; }
        finally { if (c != null) c.disconnect(); }
    }

    private static final String[] PERMS = {Manifest.permission.RECORD_AUDIO, Manifest.permission.CAMERA};

    private boolean temCam() {
        return checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean temMic() {
        return checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
    }

    @Override
    protected void onActivityResult(int cod, int res, android.content.Intent dados) {
        if (cod != PEDE_FOTOS) { super.onActivityResult(cod, res, dados); return; }
        android.webkit.ValueCallback<android.net.Uri[]> cb = escolhaFotos; escolhaFotos = null;
        if (cb == null) return;
        android.net.Uri[] r = null;
        if (res == RESULT_OK && dados != null) {
            if (dados.getClipData() != null) {
                int n = dados.getClipData().getItemCount(); r = new android.net.Uri[n];
                for (int k = 0; k < n; k++) r[k] = dados.getClipData().getItemAt(k).getUri();
            } else if (dados.getData() != null) r = new android.net.Uri[] { dados.getData() };
        }
        cb.onReceiveValue(r);
    }

    @Override
    public void onRequestPermissionsResult(int cod, String[] perms, int[] res) {
        if (cod != PEDE_MIC) return;
        if (pedidoPendente != null) {
            java.util.ArrayList<String> ok = new java.util.ArrayList<>();
            for (String r : pedidoPendente.getResources()) {
                if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r) && temMic()) ok.add(r);
                else if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r) && temCam()) ok.add(r);
            }
            if (ok.isEmpty()) pedidoPendente.deny(); else pedidoPendente.grant(ok.toArray(new String[0]));
            pedidoPendente = null;
        }
    }

    private void telaCheia() {
        web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    }

    @Override
    public void onWindowFocusChanged(boolean f) {
        super.onWindowFocusChanged(f);
        if (f) telaCheia();
    }

    @Override
    public void onBackPressed() {
        js("N.onVolta()");
    }

    @Override
    protected void onDestroy() {
        if (ws != null) ws.close(1000, "fim");
        try { if (tts != null) tts.shutdown(); } catch (Exception ignored) { }
        paraRitmo();
        if (voz != null) voz.fim();
        if (camWeb != null) camWeb.para();
        try { if (cbWifi != null) cm.unregisterNetworkCallback(cbWifi); } catch (Exception ignored) { }
        try { if (cbCel != null) cm.unregisterNetworkCallback(cbCel); } catch (Exception ignored) { }
        web.destroy();
        super.onDestroy();
    }

    // ------------------------------------------------------------ redes
    private void vigiaRedes() {
        // Wi-Fi (rede do tanque), mesmo sem internet
        NetworkRequest rw = new NetworkRequest.Builder()
                .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
                .removeCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                .build();
        cbWifi = new ConnectivityManager.NetworkCallback() {
            @Override public void onAvailable(Network n) { wifi = n; }
            @Override public void onLost(Network n) { if (n.equals(wifi)) wifi = null; }
        };
        cm.registerNetworkCallback(rw, cbWifi);
        // Pede o 4G ligado, para usar quando o Wi-Fi do tanque nao tem internet
        NetworkRequest rc = new NetworkRequest.Builder()
                .addTransportType(NetworkCapabilities.TRANSPORT_CELLULAR)
                .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                .build();
        cbCel = new ConnectivityManager.NetworkCallback() {
            @Override public void onAvailable(Network n) { celular = n; }
            @Override public void onLost(Network n) { if (n.equals(celular)) celular = null; }
        };
        try { cm.requestNetwork(rc, cbCel); } catch (Exception e) { cbCel = null; }
    }

    private static boolean validada(NetworkCapabilities c) {
        return c != null && c.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                && c.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
    }

    /**
     * Redes para tentar falar com a internet, da melhor para a pior:
     * 1) qualquer rede validada (Wi-Fi de casa ou 4G); 2) o 4G mesmo sem validar; 3) a rede padrao.
     * Se o celular esta no Wi-Fi do tanque e o 4G ainda nao subiu, espera ate 8 s por ele.
     */
    private List<Network> redesInternet() {
        java.util.ArrayList<Network> lista = new java.util.ArrayList<>();
        long fim = System.currentTimeMillis() + 8000;
        while (true) {
            lista.clear();
            for (Network n : cm.getAllNetworks()) if (validada(cm.getNetworkCapabilities(n))) lista.add(n);
            if (!lista.isEmpty() || System.currentTimeMillis() > fim) break;
            try { Thread.sleep(400); } catch (InterruptedException e) { break; }
        }
        // a padrao primeiro se ela for validada (Wi-Fi de casa, por exemplo)
        Network a = cm.getActiveNetwork();
        if (a != null && lista.remove(a)) lista.add(0, a);
        if (celular != null && !lista.contains(celular)) lista.add(celular);
        if (a != null && !lista.contains(a)) lista.add(a);
        lista.add(null);   // ultima tentativa: deixa o Android escolher
        return lista;
    }

    private String descreve(Network n) {
        if (n == null) return "padrao do Android";
        NetworkCapabilities c = cm.getNetworkCapabilities(n);
        if (c == null) return "rede sumiu";
        String t = c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) ? "Wi-Fi"
                : c.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) ? "4G" : "outra";
        return t + (validada(c) ? " com internet" : " sem internet");
    }

    private OkHttpClient cliente(long leituraSeg, final Network n) {
        OkHttpClient.Builder b = new OkHttpClient.Builder()
                .connectTimeout(10, TimeUnit.SECONDS)
                .readTimeout(leituraSeg, TimeUnit.SECONDS)
                .pingInterval(20, TimeUnit.SECONDS);
        if (n != null) {
            b.socketFactory(n.getSocketFactory());
            b.dns(new Dns() {
                @Override public List<InetAddress> lookup(String host) throws java.net.UnknownHostException {
                    return Arrays.asList(n.getAllByName(host));
                }
            });
        }
        return b.build();
    }

    private CameraWeb camWeb;
    private CacheVoz cacheVoz;
    private volatile boolean camLigada = false;
    private volatile Network redeBoa;   // a ultima rede em que o servidor respondeu


    // ------------------------------------------------------------ musica (Spotify) e ritmo
    private static final String SPOTIFY = "com.spotify.music";
    private Visualizer vis;
    private double energiaMedia = 0; private long ultBatida = 0;

    private void teclaMidia(int code) {
        AudioManager am = (AudioManager) getSystemService(AUDIO_SERVICE);
        am.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, code));
        am.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, code));
    }

    /** Ouve o som que o celular esta tocando (sessao 0) e avisa a pagina a cada batida dos graves. */
    private String ligaRitmo() {
        paraRitmo();
        try {
            Visualizer v = new Visualizer(0);
            v.setEnabled(false);
            int[] faixa = Visualizer.getCaptureSizeRange();
            v.setCaptureSize(Math.min(1024, faixa[1]));
            final int taxa = Visualizer.getMaxCaptureRate();
            v.setDataCaptureListener(new Visualizer.OnDataCaptureListener() {
                public void onWaveFormDataCapture(Visualizer vz, byte[] w, int sr) { }
                public void onFftDataCapture(Visualizer vz, byte[] f, int sr) {
                    // graves: primeiros bins (ate ~150 Hz)
                    double e = 0; int n = Math.min(8, f.length / 2);
                    for (int i = 1; i < n; i++) { double re = f[2 * i], im = f[2 * i + 1]; e += re * re + im * im; }
                    long agora = System.currentTimeMillis();
                    if (energiaMedia == 0) energiaMedia = e;
                    boolean bate = e > energiaMedia * 1.45 && e > 40 && agora - ultBatida > 280;
                    energiaMedia = energiaMedia * 0.93 + e * 0.07;
                    if (bate) {
                        ultBatida = agora;
                        double forca = Math.min(1.0, e / (energiaMedia * 3 + 1));
                        js("window.musica&&musica.batida(" + String.format(java.util.Locale.US, "%.2f", forca) + ")");
                    }
                }
            }, taxa, false, true);
            v.setEnabled(true);
            vis = v;
            return "ok";
        } catch (Throwable t) {
            vis = null;
            return "erro: " + t.getMessage();
        }
    }

    private void paraRitmo() {
        Visualizer v = vis; vis = null; energiaMedia = 0;
        if (v != null) { try { v.setEnabled(false); v.release(); } catch (Throwable ignored) { } }
    }

    // ------------------------------------------------------------ chamar a pagina
    private void js(final String codigo) {
        ui.post(() -> { if (web != null) web.evaluateJavascript(codigo, null); });
    }

    private static String q(String s) { return JSONObject.quote(s == null ? "" : s); }

    // ------------------------------------------------------------ o que a pagina pode chamar
    private volatile Voz voz;
    private volatile boolean vozNativa = false;

    private class Ponte {
        /** Falas com a voz do XiaoZhi guardadas no celular: tem, toca (devolve a duracao em ms, 0 = nao deu), pede para guardar a proxima, esquece todas. */
        @JavascriptInterface
        public boolean vozTem(String texto) { return cacheVoz != null && cacheVoz.tem(texto); }
        @JavascriptInterface
        public int vozToca(String texto) {
            Voz v = voz;
            if (cacheVoz == null || !vozNativa || v == null) return 0;
            java.util.List<byte[]> l = cacheVoz.le(texto);
            if (l == null || l.isEmpty()) return 0;
            v.aceita = true;
            for (byte[] q : l) v.recebe(q);
            return l.size() * 60 + 300;
        }
        @JavascriptInterface
        public void vozPede(String texto) { if (cacheVoz != null) cacheVoz.pede(texto); }
        @JavascriptInterface
        public int vozEsquece() { return cacheVoz == null ? 0 : cacheVoz.esquece(); }
        /** Camera no PC: quantas pessoas estao assistindo (a pagina so manda fotos se tiver alguem). */
        @JavascriptInterface
        public int camQuer(boolean ligada) { camLigada = ligada; return camWeb == null ? 0 : camWeb.assistindo.get(); }
        @JavascriptInterface
        public void camQuadro(String b64) {
            if (camWeb == null || b64 == null) return;
            try { camWeb.novoQuadro(Base64.decode(b64, Base64.DEFAULT)); } catch (Exception ignored) { }
        }
        @JavascriptInterface
        public String camEndereco() { return CameraWeb.endereco(); }
        /** Aviso para a pagina dos pais (http://IP:8080): texto e foto opcional (JPEG base64). */
        @JavascriptInterface
        public void aviso(String texto, String fotoB64) {
            if (camWeb == null) return;
            byte[] f = null;
            try { if (fotoB64 != null && !fotoB64.isEmpty()) f = Base64.decode(fotoB64, Base64.DEFAULT); } catch (Exception ignored) { }
            camWeb.aviso(texto == null ? "" : texto, f);
        }
        @JavascriptInterface
        public String ids() {
            String mac = prefs.getString("mac", null), uuid = prefs.getString("uuid", null);
            if (mac == null || uuid == null) return novoId();
            return "{\"mac\":" + q(mac) + ",\"uuid\":" + q(uuid) + "}";
        }

        /** Coloca de volta um ID antigo (por exemplo depois de reinstalar), para nao precisar ativar de novo. */
        @JavascriptInterface
        public String usaId(String mac, String uuid) {
            if (mac == null || !mac.matches("(?i)^([0-9a-f]{2}:){5}[0-9a-f]{2}$")) return "";
            if (uuid == null || uuid.trim().length() < 8) return "";
            prefs.edit().putString("mac", mac.toLowerCase()).putString("uuid", uuid.trim()).apply();
            return ids();
        }

        @JavascriptInterface
        public String guardado(String chave) { return prefs.getString("js_" + chave, ""); }

        @JavascriptInterface
        public void guarda(String chave, String valor) { prefs.edit().putString("js_" + chave, valor == null ? "" : valor).apply(); }

        @JavascriptInterface
        public String novoId() {
            byte[] m = new byte[6];
            new SecureRandom().nextBytes(m);
            m[0] = (byte) ((m[0] & 0xFC) | 0x02);   // endereco "local", nunca igual ao de um aparelho de verdade
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < 6; i++) sb.append(i > 0 ? ":" : "").append(String.format("%02x", m[i] & 0xFF));
            String mac = sb.toString(), uuid = UUID.randomUUID().toString();
            prefs.edit().putString("mac", mac).putString("uuid", uuid).apply();
            return "{\"mac\":" + q(mac) + ",\"uuid\":" + q(uuid) + "}";
        }

        @JavascriptInterface
        public void http(final int id, final String metodo, final String url, final String headers, final String corpo) {
            pool.execute(() -> {
                int st = 0; String txt;
                try {
                    Request.Builder rb = new Request.Builder().url(url);
                    JSONObject h = new JSONObject(headers);
                    for (Iterator<String> it = h.keys(); it.hasNext(); ) { String k = it.next(); rb.header(k, h.getString(k)); }
                    if ("GET".equals(metodo)) rb.get();
                    else rb.method(metodo, RequestBody.create(corpo == null ? "" : corpo, MediaType.parse("application/json")));
                    Request req = rb.build();
                    StringBuilder erros = new StringBuilder();
                    txt = "";
                    for (Network n : redesInternet()) {
                        try (Response r = cliente(30, n).newCall(req).execute()) {
                            st = r.code();
                            txt = r.body() != null ? r.body().string() : "";
                            redeBoa = n;
                            break;
                        } catch (Exception e) {
                            erros.append(descreve(n)).append(": ").append(e).append("\n");
                        }
                    }
                    if (st == 0) txt = erros.toString();
                } catch (Exception e) {
                    txt = e.toString();
                }
                js("N.onHttp(" + id + "," + st + "," + q(txt) + ")");
            });
        }

        /** Manda uma foto (JPEG em base64) e uma pergunta para o servidor de visao do XiaoZhi (multipart, como o firmware oficial). */
        @JavascriptInterface
        public void httpFoto(final int id, final String url, final String headers, final String pergunta, final String jpegB64) {
            pool.execute(() -> {
                int st = 0; String txt;
                try {
                    byte[] jpg = Base64.decode(jpegB64, Base64.NO_WRAP);
                    RequestBody corpo = new okhttp3.MultipartBody.Builder().setType(okhttp3.MultipartBody.FORM)
                            .addFormDataPart("question", pergunta == null ? "" : pergunta)
                            .addFormDataPart("file", "camera.jpg", RequestBody.create(jpg, MediaType.parse("image/jpeg")))
                            .build();
                    Request.Builder rb = new Request.Builder().url(url).post(corpo);
                    JSONObject h = new JSONObject(headers);
                    for (Iterator<String> it = h.keys(); it.hasNext(); ) { String k = it.next(); rb.header(k, h.getString(k)); }
                    Request req = rb.build();
                    StringBuilder erros = new StringBuilder();
                    txt = "";
                    java.util.List<Network> redes = new java.util.ArrayList<>();
                    if (redeBoa != null) redes.add(redeBoa);
                    for (Network n : redesInternet()) if (!redes.contains(n)) redes.add(n);
                    for (Network n : redes) {
                        try (Response r = cliente(40, n).newCall(req).execute()) {
                            st = r.code();
                            txt = r.body() != null ? r.body().string() : "";
                            break;
                        } catch (Exception e) {
                            erros.append(descreve(n)).append(": ").append(e).append("\n");
                        }
                    }
                    if (st == 0) txt = erros.toString();
                } catch (Exception e) {
                    txt = e.toString();
                }
                js("N.onHttp(" + id + "," + st + "," + q(txt) + ")");
            });
        }

        /** Guarda uma foto (JPEG base64) na galeria, no album "Amiguinho". Devolve onde ficou ou "" se falhou. */
        /** Copia de seguranca da memoria: Downloads/Amiguinho/memoria_amiguinho.json (sobrevive a desinstalar). Regrava o mesmo arquivo. */
        @JavascriptInterface
        public String backup(String json) {
            final String arq = "memoria_amiguinho.json";
            try {
                byte[] b = json.getBytes("UTF-8");
                if (Build.VERSION.SDK_INT >= 29) {
                    android.content.ContentResolver cr = getContentResolver();
                    android.net.Uri col = android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                    String rel = android.os.Environment.DIRECTORY_DOWNLOADS + "/Amiguinho/";
                    android.net.Uri u = null;
                    try (android.database.Cursor c = cr.query(col, new String[]{android.provider.MediaStore.MediaColumns._ID},
                            android.provider.MediaStore.MediaColumns.DISPLAY_NAME + "=? AND " + android.provider.MediaStore.MediaColumns.RELATIVE_PATH + "=?",
                            new String[]{arq, rel}, null)) {
                        if (c != null && c.moveToFirst()) u = android.content.ContentUris.withAppendedId(col, c.getLong(0));
                    }
                    if (u == null) {
                        android.content.ContentValues cv = new android.content.ContentValues();
                        cv.put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME, arq);
                        cv.put(android.provider.MediaStore.MediaColumns.MIME_TYPE, "application/json");
                        cv.put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH, rel);
                        u = cr.insert(col, cv);
                    }
                    if (u == null) return "";
                    try (java.io.OutputStream o = cr.openOutputStream(u, "wt")) { o.write(b); }
                    return "Downloads/Amiguinho/" + arq;
                } else {
                    java.io.File dir = new java.io.File(getExternalFilesDir(null), "Amiguinho");
                    dir.mkdirs();
                    java.io.File f = new java.io.File(dir, arq);
                    try (java.io.FileOutputStream o = new java.io.FileOutputStream(f)) { o.write(b); }
                    return f.getAbsolutePath();
                }
            } catch (Exception e) { return ""; }
        }

        @JavascriptInterface
        public String salvaFoto(String jpegB64, String nome) {
            try {
                byte[] jpg = Base64.decode(jpegB64, Base64.NO_WRAP);
                String arq = (nome == null || nome.isEmpty() ? "amiguinho" : nome.replaceAll("[^A-Za-z0-9_-]", "_")) + "_" + System.currentTimeMillis() + ".jpg";
                if (Build.VERSION.SDK_INT >= 29) {
                    android.content.ContentValues cv = new android.content.ContentValues();
                    cv.put(android.provider.MediaStore.Images.Media.DISPLAY_NAME, arq);
                    cv.put(android.provider.MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
                    cv.put(android.provider.MediaStore.Images.Media.RELATIVE_PATH, android.os.Environment.DIRECTORY_PICTURES + "/Amiguinho");
                    android.net.Uri u = getContentResolver().insert(android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI, cv);
                    if (u == null) return "";
                    try (java.io.OutputStream o = getContentResolver().openOutputStream(u)) { o.write(jpg); }
                    return "Galeria > Pictures/Amiguinho";
                } else {
                    java.io.File dir = new java.io.File(getExternalFilesDir(android.os.Environment.DIRECTORY_PICTURES), "Amiguinho");
                    dir.mkdirs();
                    java.io.File f = new java.io.File(dir, arq);
                    try (java.io.FileOutputStream o = new java.io.FileOutputStream(f)) { o.write(jpg); }
                    return f.getAbsolutePath();
                }
            } catch (Exception e) { return ""; }
        }

        /** Voz do celular (para o modo bebe: nomes dos bichos, cores...). tom 1 = normal, 1.5 = fininha. */
        @JavascriptInterface
        public boolean fala(String texto, float tom, float vel) {
            if (!ttsOk) return false;
            tts.setPitch(tom > 0 ? tom : 1.4f); tts.setSpeechRate(vel > 0 ? vel : 0.9f);
            tts.speak(texto, android.speech.tts.TextToSpeech.QUEUE_FLUSH, null, "bebe");
            return true;
        }

        /** Brilho da tela: 0..1, ou -1 para o automatico do celular. */
        @JavascriptInterface
        public void brilho(final float v) {
            ui.post(() -> {
                WindowManager.LayoutParams lp = getWindow().getAttributes();
                lp.screenBrightness = v < 0 ? WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE : Math.max(0.01f, Math.min(1f, v));
                getWindow().setAttributes(lp);
            });
        }

        /** Deixa a tela apagar sozinha (fim da sessao do bebe) ou volta a manter acesa. */
        @JavascriptInterface
        public void telaAcesa(final boolean acesa) {
            ui.post(() -> {
                if (acesa) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
        }

        /** Procura o tanque na rede Wi-Fi: manda "TANQUE?" em broadcast (porta 4210) e devolve a resposta (JSON com o IP). */
        @JavascriptInterface
        public void acha(final int id) {
            pool.execute(() -> {
                String res = "";
                java.net.DatagramSocket ds = null;
                try {
                    ds = new java.net.DatagramSocket();
                    Network w = wifi;
                    if (w != null) w.bindSocket(ds);
                    ds.setBroadcast(true);
                    ds.setSoTimeout(700);
                    byte[] msg = "TANQUE?".getBytes("US-ASCII");
                    String[] alvos = { "255.255.255.255", "192.168.4.255", "192.168.4.1" };
                    for (int volta = 0; volta < 3 && res.isEmpty(); volta++) {
                        for (String a : alvos) {
                            try { ds.send(new java.net.DatagramPacket(msg, msg.length, java.net.InetAddress.getByName(a), 4210)); } catch (Exception ignored) { }
                        }
                        try {
                            byte[] buf = new byte[512];
                            java.net.DatagramPacket pk = new java.net.DatagramPacket(buf, buf.length);
                            ds.receive(pk);
                            res = new String(pk.getData(), 0, pk.getLength(), "UTF-8");
                        } catch (java.net.SocketTimeoutException ignored) { }
                    }
                } catch (Exception e) {
                    res = "";
                } finally {
                    if (ds != null) ds.close();
                }
                js("N.onAcha(" + id + "," + q(res) + ")");
            });
        }

        /** Endereco do tanque, para o controle da rede (porta 8080) repassar os comandos. */
        @JavascriptInterface
        public void camTanque(String host) { if (host != null && !host.isEmpty()) tqHost = host; }
        /** Tela deitada enquanto o controle do tanque esta aberto no app. */
        @JavascriptInterface
        public void telaDeitada(boolean sim) {
            ui.post(() -> setRequestedOrientation(sim ? android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                                                      : android.content.pm.ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED));
        }
        /** Comando para o ESP32, sempre pelo Wi-Fi (mesmo que o Android ache que ele "nao tem internet"). */
        @JavascriptInterface
        public void tank(final int id, final String url) {
            pool.execute(() -> {
                int st = 0; String txt = "";
                HttpURLConnection c = null;
                try {
                    URL u = new URL(url);
                    Network w = wifi;
                    c = (HttpURLConnection) (w != null ? w.openConnection(u) : u.openConnection());
                    c.setConnectTimeout(2000);
                    c.setReadTimeout(2500);
                    st = c.getResponseCode();
                    InputStream in = st >= 400 ? c.getErrorStream() : c.getInputStream();
                    if (in != null) {
                        java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream();
                        byte[] buf = new byte[2048]; int n;
                        while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
                        txt = bo.toString("UTF-8");
                    }
                } catch (Exception e) {
                    txt = e.toString();
                } finally {
                    if (c != null) c.disconnect();
                }
                js("N.onTank(" + id + "," + st + "," + q(txt) + ")");
            });
        }

        @JavascriptInterface
        public void wsOpen(final String url, final String headers) {
            pool.execute(() -> {
                try {
                    if (ws != null) { ws.cancel(); ws = null; }
                    Request.Builder rb = new Request.Builder().url(url);
                    JSONObject h = new JSONObject(headers);
                    for (Iterator<String> it = h.keys(); it.hasNext(); ) { String k = it.next(); rb.header(k, h.getString(k)); }
                    Network rn = redeBoa != null ? redeBoa : redesInternet().get(0);
                    ws = cliente(0, rn).newWebSocket(rb.build(), new WebSocketListener() {
                        @Override public void onOpen(WebSocket w, Response r) { if (w == ws) js("N.onWs('open','')"); }
                        @Override public void onMessage(WebSocket w, String t) {
                            if (w != ws) return;
                            Voz v = voz;   // nova fala: volta a aceitar audio (parado/interrompido para de aceitar)
                            if (v != null && t.contains("\"tts\"") && t.contains("\"start\"")) v.aceita = true;
                            if (t.contains("\"tts\"")) cacheVoz.texto(t);
                            js("N.onWs('text'," + q(t) + ")");
                        }
                        @Override public void onMessage(WebSocket w, ByteString b) {
                            if (w != ws) return;
                            Voz v = voz;
                            cacheVoz.audio(b.toByteArray());
                            if (vozNativa && v != null) v.recebe(b.toByteArray());
                            else js("N.onWs('bin','" + Base64.encodeToString(b.toByteArray(), Base64.NO_WRAP) + "')");
                        }
                        @Override public void onClosing(WebSocket w, int code, String reason) { w.close(1000, null); }
                        @Override public void onClosed(WebSocket w, int code, String reason) {
                            if (w == ws) { ws = null; js("N.onWs('close'," + q(code + " " + reason) + ")"); }
                        }
                        @Override public void onFailure(WebSocket w, Throwable t, Response r) {
                            if (w == ws) {
                                ws = null;
                                String m = (r != null ? "HTTP " + r.code() + " " : "") + t;
                                js("N.onWs('error'," + q(m) + ")");
                            }
                        }
                    });
                } catch (Exception e) {
                    js("N.onWs('error'," + q(e.toString()) + ")");
                }
            });
        }

        /** Voz nativa: liga/desliga e ajusta a taxa. Devolve "ok" se o Android tocar a voz sozinho. */
        @JavascriptInterface
        public String vozConfig(int sr, boolean usar) {
            if (!usar) { vozNativa = false; return ""; }
            try {
                if (voz == null) voz = new Voz();
                voz.config(sr); voz.erro = null;
                vozNativa = true;
                return "ok";
            } catch (Throwable e) { vozNativa = false; return ""; }
        }

        @JavascriptInterface
        public void vozAceita(boolean a) { Voz v = voz; if (v != null) { v.aceita = a; if (!a) v.para(); } }

        @JavascriptInterface
        public void vozPara() { Voz v = voz; if (v != null) { v.aceita = false; v.para(); } }

        @JavascriptInterface
        public String vozEstado() {
            Voz v = voz;
            if (v == null) return "{\"tocando\":false,\"nivel\":0}";
            try {
                JSONObject o = new JSONObject();
                o.put("tocando", v.tocando()); o.put("nivel", (double) v.nivel);
                if (v.erro != null) o.put("erro", v.erro);
                return o.toString();
            } catch (Exception e) { return "{}"; }
        }

        @JavascriptInterface
        public void wsText(String t) { WebSocket w = ws; if (w != null) w.send(t); }

        @JavascriptInterface
        public void wsBin(String b64) { WebSocket w = ws; if (w != null) w.send(ByteString.of(Base64.decode(b64, Base64.NO_WRAP))); }

        @JavascriptInterface
        public void wsClose() { WebSocket w = ws; ws = null; if (w != null) w.close(1000, "tchau"); }

        /** Spotify sem login nem chave: abre a busca e toca; o resto vai por teclas de midia. */
        @JavascriptInterface
        public String spotify(final String acao, final String texto) {
            switch (acao == null ? "" : acao) {
                case "tem":
                    try { getPackageManager().getPackageInfo(SPOTIFY, 0); return "sim"; } catch (Exception e) { return "nao"; }
                case "toca":
                    ui.post(() -> {
                        try {
                            Intent i = new Intent(MediaStore.INTENT_ACTION_MEDIA_PLAY_FROM_SEARCH);
                            i.setPackage(SPOTIFY);
                            i.putExtra(SearchManager.QUERY, texto == null ? "" : texto);
                            i.putExtra(MediaStore.EXTRA_MEDIA_FOCUS, "vnd.android.cursor.item/*");
                            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            startActivity(i);
                        } catch (Exception e) {
                            try {
                                Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("spotify:search:" + Uri.encode(texto == null ? "" : texto)));
                                i.setPackage(SPOTIFY); i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                                startActivity(i);
                            } catch (Exception e2) { js("window.musica&&musica.erro('sem spotify')"); return; }
                        }
                        // volta para o rosto do robo enquanto a musica toca
                        ui.postDelayed(() -> volta(), 2500);
                        ui.postDelayed(() -> { teclaSeParado(); volta(); }, 5000);
                    });
                    return "ok";
                case "pausa": teclaMidia(KeyEvent.KEYCODE_MEDIA_PAUSE); return "ok";
                case "continua": teclaMidia(KeyEvent.KEYCODE_MEDIA_PLAY); return "ok";
                case "proxima": teclaMidia(KeyEvent.KEYCODE_MEDIA_NEXT); return "ok";
                case "anterior": teclaMidia(KeyEvent.KEYCODE_MEDIA_PREVIOUS); return "ok";
                case "tocando": return ((AudioManager) getSystemService(AUDIO_SERVICE)).isMusicActive() ? "sim" : "nao";
                case "ritmo": return ligaRitmo();
                case "semritmo": paraRitmo(); return "ok";
                case "volta": ui.post(() -> volta()); return "ok";
                case "mais": case "menos": {
                    AudioManager am = (AudioManager) getSystemService(AUDIO_SERVICE);
                    int dir = "mais".equals(acao) ? AudioManager.ADJUST_RAISE : AudioManager.ADJUST_LOWER;
                    for (int k = 0; k < 2; k++) am.adjustStreamVolume(AudioManager.STREAM_MUSIC, dir, 0);
                    return "ok";
                }
            }
            return "?";
        }

        private void teclaSeParado() {
            AudioManager am = (AudioManager) getSystemService(AUDIO_SERVICE);
            if (!am.isMusicActive()) teclaMidia(KeyEvent.KEYCODE_MEDIA_PLAY);
        }

        private void volta() {
            try {
                Intent i = new Intent(MainActivity.this, MainActivity.class);
                i.addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(i);
            } catch (Exception ignored) { }
        }

        @JavascriptInterface
        public void volume(int pct) {
            AudioManager am = (AudioManager) getSystemService(AUDIO_SERVICE);
            int max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
            am.setStreamVolume(AudioManager.STREAM_MUSIC, Math.round(max * pct / 100f), 0);
            if (Build.VERSION.SDK_INT >= 31) {
                int maxV = am.getStreamMaxVolume(AudioManager.STREAM_VOICE_CALL);
                try { am.setStreamVolume(AudioManager.STREAM_VOICE_CALL, Math.max(1, Math.round(maxV * pct / 100f)), 0); } catch (Exception ignored) { }
            }
        }

        /** Com o microfone ligado o Android as vezes manda o som para o fone de ouvido do celular: forca o alto-falante. */
        @JavascriptInterface
        public void altoFalante() {
            ui.postDelayed(() -> {
                AudioManager am = (AudioManager) getSystemService(AUDIO_SERVICE);
                try {
                    if (Build.VERSION.SDK_INT >= 31) {
                        for (AudioDeviceInfo d : am.getAvailableCommunicationDevices())
                            if (d.getType() == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER) { am.setCommunicationDevice(d); break; }
                    } else {
                        am.setSpeakerphoneOn(true);
                    }
                } catch (Exception ignored) { }
            }, 600);
        }

        @JavascriptInterface
        public void copia(final String texto) {
            ui.post(() -> {
                android.content.ClipboardManager cb = (android.content.ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
                cb.setPrimaryClip(android.content.ClipData.newPlainText("Registro do Tanque XiaoZhi", texto));
                if (Build.VERSION.SDK_INT < 33)
                    android.widget.Toast.makeText(MainActivity.this, "Registro copiado", android.widget.Toast.LENGTH_SHORT).show();
            });
        }

        @JavascriptInterface
        public String rede() {
            StringBuilder sb = new StringBuilder();
            for (Network n : cm.getAllNetworks()) sb.append(sb.length() > 0 ? ", " : "").append(descreve(n));
            return "{\"wifiTanque\":" + (wifi != null) + ",\"celular\":" + (celular != null) + ",\"redes\":" + q(sb.toString()) + "}";
        }

    }
}
