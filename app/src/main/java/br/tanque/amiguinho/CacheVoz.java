package br.tanque.amiguinho;

import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Guarda o audio (Opus, do jeito que vem do XiaoZhi) das falas que o app pediu para o XiaoZhi dizer.
 * Na proxima vez a mesma fala toca na hora, com a mesma voz, sem precisar do servidor.
 * Fluxo: pede(texto) -> o XiaoZhi responde (tts start ... audio ... tts stop) -> grava com a chave do texto.
 */
class CacheVoz {
    private final File pasta;
    private volatile String pedido = null;
    private volatile long pedidoEm = 0;
    private List<byte[]> gravando = null;

    CacheVoz(File pasta) { this.pasta = pasta; pasta.mkdirs(); }

    static String chave(String texto) {
        try {
            String t = texto.trim().toLowerCase(Locale.ROOT).replaceAll("\\s+", " ");
            byte[] h = MessageDigest.getInstance("SHA-1").digest(t.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte b : h) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (Exception e) { return String.valueOf(texto.hashCode()); }
    }

    boolean tem(String texto) { return new File(pasta, chave(texto) + ".opus").exists(); }

    synchronized void pede(String texto) { pedido = texto; pedidoEm = System.currentTimeMillis(); gravando = null; }

    /** mensagens de texto do XiaoZhi com "tts" */
    synchronized void texto(String t) {
        if (pedido == null) return;
        if (System.currentTimeMillis() - pedidoEm > 20000) { pedido = null; gravando = null; return; }
        if (t.contains("\"start\"") && gravando == null) gravando = new ArrayList<>();
        else if (t.contains("\"stop\"") && gravando != null) {
            if (gravando.size() > 3) salva(pedido, gravando);
            pedido = null; gravando = null;
        }
    }

    synchronized void audio(byte[] b) {
        if (gravando != null && gravando.size() < 2000) gravando.add(b);
    }

    private void salva(String texto, List<byte[]> l) {
        File f = new File(pasta, chave(texto) + ".opus");
        try (DataOutputStream o = new DataOutputStream(new FileOutputStream(f))) {
            o.writeInt(l.size());
            for (byte[] q : l) { o.writeShort(q.length); o.write(q); }
        } catch (Exception e) { f.delete(); }
    }

    List<byte[]> le(String texto) {
        File f = new File(pasta, chave(texto) + ".opus");
        if (!f.exists()) return null;
        try (DataInputStream in = new DataInputStream(new FileInputStream(f))) {
            int n = in.readInt();
            List<byte[]> l = new ArrayList<>(n);
            for (int i = 0; i < n; i++) { int len = in.readUnsignedShort(); byte[] q = new byte[len]; in.readFully(q); l.add(q); }
            return l;
        } catch (Exception e) { return null; }
    }

    int esquece() {
        int n = 0;
        File[] fs = pasta.listFiles();
        if (fs != null) for (File f : fs) if (f.delete()) n++;
        return n;
    }
}
