package br.tanque.amiguinho;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.TimeUnit;

import okhttp3.Dns;
import okhttp3.OkHttpClient;

/**
 * As duas redes do app ao mesmo tempo:
 *  - o Wi-Fi do tanque (sem internet) para falar com a placa;
 *  - a internet (Wi-Fi de casa ou 4G) para o XiaoZhi, a Tuya e o resto.
 */
final class Redes {
    private final ConnectivityManager cm;
    private volatile Network wifi, celular, boa;

    Redes(Context c) {
        cm = (ConnectivityManager) c.getSystemService(Context.CONNECTIVITY_SERVICE);
        NetworkRequest pedeWifi = new NetworkRequest.Builder()
                .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
                .removeCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET).build();
        cm.registerNetworkCallback(pedeWifi, new ConnectivityManager.NetworkCallback() {
            @Override public void onAvailable(Network n) { wifi = n; }
            @Override public void onLost(Network n) { if (n.equals(wifi)) wifi = null; }
        });
        NetworkRequest pedeCelular = new NetworkRequest.Builder()
                .addTransportType(NetworkCapabilities.TRANSPORT_CELLULAR)
                .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET).build();
        try {
            cm.requestNetwork(pedeCelular, new ConnectivityManager.NetworkCallback() {
                @Override public void onAvailable(Network n) { celular = n; }
                @Override public void onLost(Network n) { if (n.equals(celular)) celular = null; }
            });
        } catch (Exception ignorado) { }
    }

    private static boolean temInternet(NetworkCapabilities c) {
        return c != null && c.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                && c.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
    }

    /** Redes para a internet, da melhor para a pior. null no fim = deixa o Android escolher. */
    List<Network> internet() {
        ArrayList<Network> l = new ArrayList<>();
        if (boa != null) l.add(boa);
        long ate = System.currentTimeMillis() + 6000;
        while (true) {
            for (Network n : cm.getAllNetworks()) if (!l.contains(n) && temInternet(cm.getNetworkCapabilities(n))) l.add(n);
            if (!l.isEmpty() || System.currentTimeMillis() > ate) break;
            try { Thread.sleep(300); } catch (InterruptedException e) { break; }
        }
        if (celular != null && !l.contains(celular)) l.add(celular);
        l.add(null);
        return l;
    }

    void deuCerto(Network n) { boa = n; }

    OkHttpClient cliente(Network n, long leituraSeg) {
        OkHttpClient.Builder b = new OkHttpClient.Builder()
                .connectTimeout(10, TimeUnit.SECONDS)
                .readTimeout(leituraSeg, TimeUnit.SECONDS)
                .pingInterval(20, TimeUnit.SECONDS);
        if (n != null) {
            b.socketFactory(n.getSocketFactory());
            b.dns(host -> Arrays.asList(n.getAllByName(host)));
        }
        return b.build();
    }

    /** GET na placa do tanque, sempre pelo Wi-Fi do tanque. */
    String[] tanque(String url, int espera) {
        HttpURLConnection c = null;
        try {
            URL u = new URL(url);
            Network w = wifi;
            c = (HttpURLConnection) (w != null ? w.openConnection(u) : u.openConnection());
            c.setConnectTimeout(espera);
            c.setReadTimeout(espera + 500);
            int st = c.getResponseCode();
            InputStream in = st >= 400 ? c.getErrorStream() : c.getInputStream();
            return new String[]{String.valueOf(st), in == null ? "" : le(in)};
        } catch (Exception e) {
            return new String[]{"0", e.toString()};
        } finally {
            if (c != null) c.disconnect();
        }
    }

    /** Grava firmware novo na placa (POST multipart em /atualiza, pela rede do tanque). {status, corpo} */
    String[] tanqueGrava(String url, byte[] bin) {
        HttpURLConnection c = null;
        try {
            URL u = new URL(url);
            Network w = wifi;
            c = (HttpURLConnection) (w != null ? w.openConnection(u) : u.openConnection());
            String limite = "----amiguinho" + System.currentTimeMillis();
            c.setDoOutput(true); c.setRequestMethod("POST");
            c.setConnectTimeout(4000); c.setReadTimeout(60000);
            c.setRequestProperty("Content-Type", "multipart/form-data; boundary=" + limite);
            byte[] ini = ("--" + limite + "\r\nContent-Disposition: form-data; name=\"f\"; filename=\"firmware.bin\"\r\nContent-Type: application/octet-stream\r\n\r\n").getBytes("US-ASCII");
            byte[] fim = ("\r\n--" + limite + "--\r\n").getBytes("US-ASCII");
            c.setFixedLengthStreamingMode(ini.length + bin.length + fim.length);
            try (java.io.OutputStream o = c.getOutputStream()) { o.write(ini); o.write(bin); o.write(fim); }
            int st = c.getResponseCode();
            InputStream in = st >= 400 ? c.getErrorStream() : c.getInputStream();
            return new String[]{String.valueOf(st), in == null ? "" : le(in)};
        } catch (Exception e) {
            return new String[]{"0", e.toString()};
        } finally {
            if (c != null) c.disconnect();
        }
    }

    /** Procura a placa na rede: "TANQUE?" na porta 4210; devolve a resposta (JSON com o IP) ou "". */
    String acha() {
        try (DatagramSocket ds = new DatagramSocket()) {
            Network w = wifi;
            if (w != null) w.bindSocket(ds);
            ds.setBroadcast(true);
            ds.setSoTimeout(700);
            byte[] msg = "TANQUE?".getBytes("US-ASCII");
            for (int volta = 0; volta < 3; volta++) {
                for (String a : new String[]{"255.255.255.255", "192.168.4.255", "192.168.4.1"}) {
                    try { ds.send(new DatagramPacket(msg, msg.length, InetAddress.getByName(a), 4210)); } catch (Exception ignorado) { }
                }
                try {
                    byte[] buf = new byte[512];
                    DatagramPacket p = new DatagramPacket(buf, buf.length);
                    ds.receive(p);
                    return new String(p.getData(), 0, p.getLength(), "UTF-8");
                } catch (SocketTimeoutException ignorado) { }
            }
        } catch (Exception ignorado) { }
        return "";
    }

    String resumo() {
        StringBuilder sb = new StringBuilder();
        for (Network n : cm.getAllNetworks()) {
            NetworkCapabilities c = cm.getNetworkCapabilities(n);
            if (c == null) continue;
            if (sb.length() > 0) sb.append(", ");
            sb.append(c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) ? "Wi-Fi" : c.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) ? "4G" : "outra")
              .append(temInternet(c) ? " com internet" : " sem internet");
        }
        return "{\"wifiTanque\":" + (wifi != null) + ",\"celular\":" + (celular != null) + ",\"redes\":\"" + sb + "\"}";
    }

    static String le(InputStream in) throws java.io.IOException {
        ByteArrayOutputStream bo = new ByteArrayOutputStream();
        byte[] buf = new byte[4096];
        int n;
        while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
        return bo.toString("UTF-8");
    }
}
