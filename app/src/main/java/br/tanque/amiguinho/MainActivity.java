package br.tanque.amiguinho;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.WindowManager;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.util.Log;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.InputStream;
import java.util.ArrayList;

/**
 * O app e uma pagina (assets/www) num WebView. Esta classe so cuida da casca:
 * servir os arquivos, liberar microfone e camera, tela cheia e acesa, botao voltar.
 * O que a pagina pede ao Android esta em Ponte.
 */
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String[] PERMISSOES = {Manifest.permission.RECORD_AUDIO, Manifest.permission.CAMERA};
    private static final int PEDE_PERMISSAO = 1, PEDE_ARQUIVO = 2;

    private final Handler ui = new Handler(Looper.getMainLooper());
    private WebView web;
    private Ponte ponte;
    private PermissionRequest pedidoDaPagina;
    private ValueCallback<Uri[]> escolha;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        Log.i("AmiguinhoDiag", "DIAGNOSTICO_INICIADO_ANDROID versao=" + versao());
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        web = new WebView(this);
        setContentView(web);
        telaCheia();
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        ponte = new Ponte(this);
        web.addJavascriptInterface(ponte, "Android");
        web.addJavascriptInterface(new Object() {
            @JavascriptInterface public void registrar(String json) {
                if (json != null) Log.i("AmiguinhoDiag", json.length() > 3000 ? json.substring(0, 3000) : json);
            }
        }, "AmiguinhoDiagUSB");
        web.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView v, String url) {
                Log.i("AmiguinhoDiag", "PAGINA_CARREGADA " + url);
            }
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (!HOST.equals(u.getHost())) return null;
                String p = u.getPath();
                if (p == null || p.equals("/")) p = "/www/index.html";
                try {
                    InputStream in = getAssets().open(p.substring(1));
                    return new WebResourceResponse(tipo(p), "utf-8", in);
                } catch (Exception e) {
                    return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, null);
                }
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(ConsoleMessage m) {
                String msg = m.message();
                if (msg != null && msg.startsWith("AMIGUINHO_DIAG ")) Log.i("AmiguinhoDiag", msg.substring(15));
                else if (m.messageLevel() == ConsoleMessage.MessageLevel.ERROR) Log.e("AmiguinhoWeb", m.sourceId() + ":" + m.lineNumber() + " " + msg);
                return true;
            }

            @Override
            public void onPermissionRequest(PermissionRequest req) {
                ui.post(() -> {
                    if (tem(Manifest.permission.RECORD_AUDIO) && tem(Manifest.permission.CAMERA)) req.grant(req.getResources());
                    else { pedidoDaPagina = req; requestPermissions(PERMISSOES, PEDE_PERMISSAO); }
                });
            }

            @Override
            public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (escolha != null) escolha.onReceiveValue(null);
                escolha = cb;
                try { startActivityForResult(p.createIntent(), PEDE_ARQUIVO); return true; }
                catch (Exception e) { escolha = null; return false; }
            }
        });
        if (!tem(Manifest.permission.RECORD_AUDIO) || !tem(Manifest.permission.CAMERA)) requestPermissions(PERMISSOES, PEDE_PERMISSAO);
        // "https" interno: o WebView so libera microfone, camera e WebCodecs em pagina segura
        Log.i("AmiguinhoDiag", "CARREGANDO_PAGINA");
        web.loadUrl("https://" + HOST + "/www/index.html");
    }

    private static String tipo(String p) {
        if (p.endsWith(".js") || p.endsWith(".mjs")) return "text/javascript";
        if (p.endsWith(".wasm")) return "application/wasm";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".svg")) return "image/svg+xml";
        return "application/octet-stream";
    }

    private boolean tem(String p) { return checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED; }

    String versao() {
        try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return ""; }
    }

    /** Roda um pedaco de JavaScript na pagina (de qualquer thread). */
    void js(final String codigo) {
        ui.post(() -> { if (web != null) web.evaluateJavascript(codigo, null); });
    }

    @Override
    public void onRequestPermissionsResult(int cod, String[] p, int[] r) {
        if (cod != PEDE_PERMISSAO || pedidoDaPagina == null) return;
        ArrayList<String> ok = new ArrayList<>();
        for (String x : pedidoDaPagina.getResources()) {
            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(x) && tem(Manifest.permission.RECORD_AUDIO)) ok.add(x);
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(x) && tem(Manifest.permission.CAMERA)) ok.add(x);
        }
        if (ok.isEmpty()) pedidoDaPagina.deny(); else pedidoDaPagina.grant(ok.toArray(new String[0]));
        pedidoDaPagina = null;
    }

    @Override
    protected void onActivityResult(int cod, int res, Intent dados) {
        if (cod != PEDE_ARQUIVO) { super.onActivityResult(cod, res, dados); return; }
        ValueCallback<Uri[]> cb = escolha; escolha = null;
        if (cb != null) cb.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, dados));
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
    public void onBackPressed() { ponte.evento("voltar", ""); }

    @Override
    protected void onDestroy() {
        ponte.fim();
        web.destroy();
        super.onDestroy();
    }
}
