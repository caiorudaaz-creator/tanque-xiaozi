package br.tanque.amiguinho;

import android.app.Activity;
import android.app.SearchManager;
import android.content.ComponentName;
import android.content.Intent;
import android.media.session.MediaController;
import android.media.session.MediaSessionManager;
import android.os.Bundle;
import android.provider.Settings;
import android.media.AudioManager;
import android.media.audiofx.Visualizer;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.view.KeyEvent;

import java.util.Locale;

/**
 * Spotify sem login. Com o "acesso as notificacoes" liberado e o Spotify aberto em segundo plano, manda tocar
 * por tras (sessao de midia do Spotify), sem sair do rosto do robo. Senao abre a busca (MEDIA_PLAY_FROM_SEARCH)
 * e volta para o rosto assim que a musica comeca. O resto vai por teclas de midia.
 * Tambem ouve o som do celular e avisa cada batida dos graves (para o tanque dancar no ritmo).
 */
final class Musica {
    interface Batida { void bateu(double forca); }

    private static final String SPOTIFY = "com.spotify.music";
    private final Activity a;
    private final AudioManager am;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private Visualizer vis;
    private double media = 0;
    private long ultima = 0;

    Musica(Activity a) {
        this.a = a;
        am = (AudioManager) a.getSystemService(Activity.AUDIO_SERVICE);
    }

    boolean temSpotify() {
        try { a.getPackageManager().getPackageInfo(SPOTIFY, 0); return true; } catch (Exception e) { return false; }
    }

    boolean tocando() { return am.isMusicActive(); }

    /** o usuario ja liberou o acesso as notificacoes (para tocar por tras)? */
    boolean podePorTras() {
        String l = Settings.Secure.getString(a.getContentResolver(), "enabled_notification_listeners");
        return l != null && l.contains(a.getPackageName());
    }

    void pedePorTras() {
        try { a.startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception ignorado) { }
    }

    private MediaController controleSpotify() {
        if (!podePorTras()) return null;
        try {
            MediaSessionManager m = (MediaSessionManager) a.getSystemService(Activity.MEDIA_SESSION_SERVICE);
            for (MediaController c : m.getActiveSessions(new ComponentName(a, Avisos.class)))
                if (SPOTIFY.equals(c.getPackageName())) return c;
        } catch (Exception ignorado) { }
        return null;
    }

    void toca(String busca) {
        ui.post(() -> {
            MediaController c = controleSpotify();
            if (c != null) {
                try {
                    c.getTransportControls().playFromSearch(busca, new Bundle());
                    final long ate = System.currentTimeMillis() + 4000;
                    // confere: se o Spotify nao comecou por tras, abre do jeito normal
                    ui.postDelayed(new Runnable() { public void run() {
                        if (am.isMusicActive()) return;
                        if (System.currentTimeMillis() < ate) ui.postDelayed(this, 300); else abreSpotify(busca);
                    } }, 500);
                    return;
                } catch (Exception ignorado) { }
            }
            abreSpotify(busca);
        });
    }

    private void abreSpotify(String busca) {
        try {
            Intent i = new Intent(MediaStore.INTENT_ACTION_MEDIA_PLAY_FROM_SEARCH);
            i.setPackage(SPOTIFY);
            i.putExtra(SearchManager.QUERY, busca);
            i.putExtra(MediaStore.EXTRA_MEDIA_FOCUS, "vnd.android.cursor.item/*");
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_ANIMATION);
            a.startActivity(i);
        } catch (Exception e) {
            try {
                Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("spotify:search:" + Uri.encode(busca)));
                i.setPackage(SPOTIFY);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_ANIMATION);
                a.startActivity(i);
            } catch (Exception ignorado) { return; }
        }
        // o Spotify abre por cima: volta para o rosto assim que a musica comecar (ou em 5 s, apertando play)
        final long ate = System.currentTimeMillis() + 5000;
        ui.postDelayed(new Runnable() { public void run() {
            if (am.isMusicActive()) { voltaProApp(); return; }
            if (System.currentTimeMillis() < ate) { ui.postDelayed(this, 200); return; }
            tecla(KeyEvent.KEYCODE_MEDIA_PLAY); voltaProApp();
        } }, 400);
    }

    void tecla(int codigo) {
        am.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, codigo));
        am.dispatchMediaKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, codigo));
    }

    void controla(String acao) {
        switch (acao) {
            case "pausa": tecla(KeyEvent.KEYCODE_MEDIA_PAUSE); break;
            case "continua": tecla(KeyEvent.KEYCODE_MEDIA_PLAY); break;
            case "proxima": tecla(KeyEvent.KEYCODE_MEDIA_NEXT); break;
            case "anterior": tecla(KeyEvent.KEYCODE_MEDIA_PREVIOUS); break;
            case "mais": case "menos":
                for (int k = 0; k < 2; k++)
                    am.adjustStreamVolume(AudioManager.STREAM_MUSIC, "mais".equals(acao) ? AudioManager.ADJUST_RAISE : AudioManager.ADJUST_LOWER, 0);
                break;
            default: break;
        }
    }

    void volume(int pct) {
        int max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
        am.setStreamVolume(AudioManager.STREAM_MUSIC, Math.round(max * Math.max(0, Math.min(100, pct)) / 100f), 0);
    }

    int volume() {
        return Math.round(100f * am.getStreamVolume(AudioManager.STREAM_MUSIC) / Math.max(1, am.getStreamMaxVolume(AudioManager.STREAM_MUSIC)));
    }

    /** Com o microfone ligado o Android as vezes manda o som para o fone de ouvido do celular: forca o alto-falante. */
    void altoFalante() {
        ui.postDelayed(() -> {
            try {
                if (Build.VERSION.SDK_INT >= 31) {
                    for (android.media.AudioDeviceInfo d : am.getAvailableCommunicationDevices())
                        if (d.getType() == android.media.AudioDeviceInfo.TYPE_BUILTIN_SPEAKER) { am.setCommunicationDevice(d); break; }
                } else {
                    am.setSpeakerphoneOn(true);
                }
            } catch (Exception ignorado) { }
        }, 600);
    }

    void voltaProApp() {
        try {
            Intent i = new Intent(a, MainActivity.class);
            i.addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_ANIMATION);
            a.startActivity(i);
            a.overridePendingTransition(0, 0);
        } catch (Exception ignorado) { }
    }

    boolean ouveRitmo(Batida b) {
        paraRitmo();
        try {
            Visualizer v = new Visualizer(0);
            v.setEnabled(false);
            v.setCaptureSize(Math.min(1024, Visualizer.getCaptureSizeRange()[1]));
            v.setDataCaptureListener(new Visualizer.OnDataCaptureListener() {
                public void onWaveFormDataCapture(Visualizer x, byte[] w, int t) { }
                public void onFftDataCapture(Visualizer x, byte[] f, int t) {
                    double e = 0;
                    for (int i = 1; i < Math.min(8, f.length / 2); i++) { double re = f[2 * i], im = f[2 * i + 1]; e += re * re + im * im; }
                    long agora = System.currentTimeMillis();
                    if (media == 0) media = e;
                    boolean bate = e > media * 1.45 && e > 40 && agora - ultima > 280;
                    media = media * 0.93 + e * 0.07;
                    if (bate) { ultima = agora; b.bateu(Math.min(1.0, e / (media * 3 + 1))); }
                }
            }, Visualizer.getMaxCaptureRate(), false, true);
            v.setEnabled(true);
            vis = v;
            return true;
        } catch (Throwable t) {
            vis = null;
            return false;
        }
    }

    void paraRitmo() {
        Visualizer v = vis;
        vis = null;
        media = 0;
        if (v != null) { try { v.setEnabled(false); v.release(); } catch (Throwable ignorado) { } }
    }

    static String fmt(double d) { return String.format(Locale.US, "%.2f", d); }
}
