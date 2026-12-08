package br.tanque.amiguinho;

import android.Manifest;
import android.app.Activity;
import android.bluetooth.BluetoothA2dp;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.provider.Settings;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.Normalizer;
import java.util.Locale;

/**
 * Caixa de som Bluetooth: lista os aparelhos ja pareados e conecta pelo nome ("som da sala").
 * Conectar sozinho usa o metodo escondido BluetoothA2dp.connect: funciona ate o Android 12 na maioria
 * dos celulares. Onde o Android nao deixa, abre a tela do Bluetooth para tocar no nome.
 * Parear um aparelho novo precisa ser feito uma vez nas configuracoes do Android.
 */
final class Bluetooth {
    private final Activity a;
    private BluetoothA2dp a2dp;

    Bluetooth(Activity a) {
        this.a = a;
        BluetoothAdapter ad = adaptador();
        if (ad != null && pode()) try {
            ad.getProfileProxy(a, new BluetoothProfile.ServiceListener() {
                public void onServiceConnected(int p, BluetoothProfile prox) { if (p == BluetoothProfile.A2DP) a2dp = (BluetoothA2dp) prox; }
                public void onServiceDisconnected(int p) { if (p == BluetoothProfile.A2DP) a2dp = null; }
            }, BluetoothProfile.A2DP);
        } catch (Exception ignorado) { }
    }

    private BluetoothAdapter adaptador() {
        BluetoothManager m = (BluetoothManager) a.getSystemService(Activity.BLUETOOTH_SERVICE);
        return m == null ? null : m.getAdapter();
    }

    /** Android 12+ pede a permissao "dispositivos proximos" */
    boolean pode() { return Build.VERSION.SDK_INT < 31 || a.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED; }
    void pedePermissao() { if (Build.VERSION.SDK_INT >= 31) a.requestPermissions(new String[]{Manifest.permission.BLUETOOTH_CONNECT}, 77); }

    private static String simples(String s) {
        return Normalizer.normalize(s == null ? "" : s, Normalizer.Form.NFD).replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT).trim();
    }

    /** {"ligado":bool, "pode":bool, "pareados":[{nome, conectado}]} */
    @SuppressWarnings("MissingPermission")
    String lista() {
        JSONObject r = new JSONObject();
        try {
            BluetoothAdapter ad = adaptador();
            r.put("existe", ad != null); r.put("pode", pode());
            r.put("ligado", ad != null && pode() && ad.isEnabled());
            JSONArray l = new JSONArray();
            if (ad != null && pode() && ad.isEnabled()) for (BluetoothDevice d : ad.getBondedDevices()) {
                JSONObject o = new JSONObject();
                o.put("nome", d.getName()); o.put("conectado", a2dp != null && a2dp.getConnectionState(d) == BluetoothProfile.STATE_CONNECTED);
                l.put(o);
            }
            r.put("pareados", l);
        } catch (Exception ignorado) { }
        return r.toString();
    }

    /** conecta no pareado com esse nome. Devolve: conectado | abri | sem permissao | desligado | nao achei */
    @SuppressWarnings("MissingPermission")
    String conecta(String nome) {
        BluetoothAdapter ad = adaptador();
        if (ad == null) return "sem bluetooth";
        if (!pode()) { pedePermissao(); return "sem permissao"; }
        if (!ad.isEnabled()) { abreTela(); return "desligado"; }
        String n = simples(nome);
        BluetoothDevice achado = null;
        for (BluetoothDevice d : ad.getBondedDevices()) {
            String dn = simples(d.getName());
            if (dn.equals(n)) { achado = d; break; }
            if (achado == null && !n.isEmpty() && (dn.contains(n) || n.contains(dn))) achado = d;
        }
        if (achado == null) return "nao achei";
        if (a2dp != null) {
            if (a2dp.getConnectionState(achado) == BluetoothProfile.STATE_CONNECTED) return "conectado";
            try {
                Object ok = BluetoothA2dp.class.getMethod("connect", BluetoothDevice.class).invoke(a2dp, achado);
                if (Boolean.TRUE.equals(ok)) return "conectado";
            } catch (Throwable ignorado) { }
        }
        abreTela();
        return "abri";
    }

    void abreTela() {
        try { a.startActivity(new Intent(Settings.ACTION_BLUETOOTH_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception ignorado) { }
    }
}
